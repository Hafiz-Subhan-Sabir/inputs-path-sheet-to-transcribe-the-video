import logging
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Callable, Literal, Optional

from fastapi import APIRouter, HTTPException

from app.config import get_settings
from app.constants import BATCH_STATUS_DONE, BATCH_STATUS_FAILED, BATCH_STATUS_PENDING, BATCH_STATUS_PROCESSING
from app.models.schemas import (
    BatchConfigResponse,
    BatchQueueResponse,
    BatchRowResponse,
    BatchRunResponse,
    JobStatusResponse,
)
from app.services.auth import get_credentials
from app.services.detect_source import detect_source, validate_local_path, validate_online_url
from app.services.program_description import DescriptionError, description_provider_label, generate_program_description
from app.services.input_sheet import QueueRow, is_input_sheet_configured, normalize_queue_status, read_queue, resolve_input_sheet_url, update_row_status
from app.services.jobs import job_manager
from app.services.output_doc import append_program_section, find_or_create_output_doc, get_output_doc_url
from app.services.transcribe import transcribe_source
from app.services.video import VideoError
from app.services.workers import submit_task

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/batch", tags=["batch"])

_batch_lock_job_id: Optional[str] = None
_transcribe_lock = threading.Lock()


def _clear_stale_batch_lock() -> None:
    """Drop lock when the job finished, failed, or was lost (e.g. server restart)."""
    global _batch_lock_job_id
    if not _batch_lock_job_id:
        return
    existing = job_manager.get(_batch_lock_job_id)
    if not existing or existing.status not in ("pending", "running"):
        _batch_lock_job_id = None


def _is_job_cancelled(job_id: str) -> bool:
    job = job_manager.get(job_id)
    return job is None or job.status == "failed"


def _row_to_response(row: QueueRow) -> BatchRowResponse:
    return BatchRowResponse(
        row_index=row.row_index,
        program_title=row.program_title,
        video_path=row.video_path,
        status=row.status,
        error=row.error or None,
    )


@router.get("/config", response_model=BatchConfigResponse)
def batch_config():
    settings = get_settings()
    sheet_url = resolve_input_sheet_url()
    masked = "••••••••••" if sheet_url else ""
    workers = max(1, min(8, settings.batch_workers))
    return BatchConfigResponse(
        input_sheet_configured=is_input_sheet_configured(),
        input_sheet_url_masked=masked,
        output_doc_url=get_output_doc_url(),
        google_connected=get_credentials() is not None,
        batch_workers=workers,
        description_provider=description_provider_label(),
    )


@router.get("/queue", response_model=BatchQueueResponse)
def batch_queue():
    if not get_credentials():
        raise HTTPException(status_code=401, detail="Google account not connected")
    if not is_input_sheet_configured():
        raise HTTPException(status_code=400, detail="Input sheet URL is not configured")

    try:
        rows = read_queue(include_non_pending=True)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    pending = sum(1 for r in rows if normalize_queue_status(r.status) == BATCH_STATUS_PENDING)
    processing = sum(1 for r in rows if normalize_queue_status(r.status) == BATCH_STATUS_PROCESSING)
    done = sum(1 for r in rows if normalize_queue_status(r.status) == BATCH_STATUS_DONE)
    failed = sum(1 for r in rows if normalize_queue_status(r.status) == BATCH_STATUS_FAILED)
    return BatchQueueResponse(
        rows=[_row_to_response(r) for r in rows],
        pending_count=pending,
        processing_count=processing,
        done_count=done,
        failed_count=failed,
        total_count=len(rows),
        input_sheet_url=resolve_input_sheet_url(),
        output_doc_url=get_output_doc_url(),
    )


@router.post("/run", response_model=BatchRunResponse)
def start_batch():
    global _batch_lock_job_id

    _clear_stale_batch_lock()

    if not get_credentials():
        raise HTTPException(status_code=401, detail="Google account not connected")
    if not is_input_sheet_configured():
        raise HTTPException(status_code=400, detail="Input sheet URL is not configured")

    if _batch_lock_job_id:
        existing = job_manager.get(_batch_lock_job_id)
        if existing and existing.status in ("pending", "running"):
            raise HTTPException(
                status_code=409,
                detail="A batch job is already running",
            )

    try:
        pending_rows = [r for r in read_queue(include_non_pending=False) if r.status == BATCH_STATUS_PENDING]
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    if not pending_rows:
        raise HTTPException(status_code=400, detail="No pending rows in the input sheet")

    settings = get_settings()
    workers = max(1, min(8, settings.batch_workers))

    job_id = job_manager.create()
    _batch_lock_job_id = job_id
    submit_task(_run_batch_job, job_id)
    return BatchRunResponse(job_id=job_id, pending_count=len(pending_rows), batch_workers=workers)


@router.post("/reset")
def reset_batch():
    """Clear a stuck batch lock and mark any in-flight backend job as failed."""
    global _batch_lock_job_id

    cleared_lock = False
    if _batch_lock_job_id:
        job = job_manager.get(_batch_lock_job_id)
        if job and job.status in ("pending", "running"):
            job_manager.update(
                _batch_lock_job_id,
                status="failed",
                error="Batch stopped by user reset.",
            )
        _batch_lock_job_id = None
        cleared_lock = True

    sheet_reset = 0
    try:
        if is_input_sheet_configured() and get_credentials():
            for row in read_queue(include_non_pending=True):
                if row.status == BATCH_STATUS_PROCESSING:
                    update_row_status(row.row_index, BATCH_STATUS_PENDING, "")
                    sheet_reset += 1
    except Exception as e:
        logger.warning("Could not reset processing rows in sheet: %s", e)

    return {
        "success": True,
        "cleared_lock": cleared_lock,
        "sheet_rows_reset": sheet_reset,
    }


@router.get("/status/{job_id}", response_model=JobStatusResponse)
def batch_status(job_id: str):
    job = job_manager.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return JobStatusResponse(**job_manager.to_response(job_id))


def _process_row(
    row: QueueRow,
    on_progress: Callable[[str, float], None],
    *,
    job_id: str,
    index: int,
    total: int,
    provider_label: str,
) -> Literal["ok", "cancelled"]:
    if _is_job_cancelled(job_id):
        return "cancelled"

    if not row.program_title.strip():
        raise ValueError("Program Title is empty")
    if not row.video_path.strip():
        raise ValueError("Video Path is empty")

    update_row_status(row.row_index, BATCH_STATUS_PROCESSING, "Transcribing…")

    detected = detect_source(row.video_path)
    if not detected["valid"] or not detected["type"]:
        raise ValueError(detected.get("message") or "Could not detect video source")

    source = detected["normalized"]
    source_type = detected["type"]

    if source_type == "local":
        valid, msg = validate_local_path(source)
        if not valid:
            raise ValueError(msg)
    else:
        valid, msg = validate_online_url(source)
        if not valid:
            raise ValueError(msg)

    base_progress = index / max(1, total)
    span = 1.0 / max(1, total)

    def tx_progress(step: str, pct: float) -> None:
        on_progress(
            f"[{index + 1}/{total}] {row.program_title}: {step}",
            base_progress + pct * span * 0.55,
        )

    on_progress(f"[{index + 1}/{total}] Transcribing: {row.program_title}", base_progress)

    with _transcribe_lock:
        if _is_job_cancelled(job_id):
            update_row_status(row.row_index, BATCH_STATUS_PENDING, "")
            return "cancelled"
        tx = transcribe_source(source, source_type, on_progress=tx_progress)

    transcript = tx["transcript"]

    if _is_job_cancelled(job_id):
        update_row_status(row.row_index, BATCH_STATUS_PENDING, "")
        return "cancelled"

    update_row_status(row.row_index, BATCH_STATUS_PROCESSING, f"Generating description ({provider_label})…")
    on_progress(
        f"[{index + 1}/{total}] Generating description ({provider_label}): {row.program_title}",
        base_progress + span * 0.6,
    )
    description = generate_program_description(row.program_title, transcript)

    if _is_job_cancelled(job_id):
        update_row_status(row.row_index, BATCH_STATUS_PENDING, "")
        return "cancelled"

    update_row_status(row.row_index, BATCH_STATUS_PROCESSING, "Saving to Google Doc…")
    on_progress(
        f"[{index + 1}/{total}] Appending to Google Doc: {row.program_title}",
        base_progress + span * 0.85,
    )
    append_program_section(row.program_title, description)
    update_row_status(row.row_index, BATCH_STATUS_DONE, "")
    return "ok"


def _run_batch_job(job_id: str) -> None:
    global _batch_lock_job_id

    settings = get_settings()
    workers = max(1, min(8, settings.batch_workers))
    provider_label = description_provider_label()
    progress_lock = threading.Lock()
    finished_count = 0

    def on_progress(step: str, progress: float) -> None:
        job_manager.update(job_id, status="running", step=step, progress=min(0.99, progress))

    def bump_progress(message: str) -> None:
        nonlocal finished_count
        with progress_lock:
            finished_count += 1
            done = finished_count
        on_progress(
            f"{message} ({done} finished)",
            min(0.99, done / max(1, total)),
        )

    try:
        job_manager.update(
            job_id,
            status="running",
            step=f"Loading queue ({workers} parallel workers)",
            progress=0.01,
        )
        find_or_create_output_doc()
        rows = [r for r in read_queue(include_non_pending=False) if r.status == BATCH_STATUS_PENDING]
        total = len(rows)
        if total == 0:
            job_manager.update(
                job_id,
                status="completed",
                step="No pending rows",
                progress=1.0,
                result={"processed": 0, "failed": 0, "output_doc_url": get_output_doc_url()},
            )
            return

        processed = 0
        failed = 0
        cancelled = 0
        errors: list[dict] = []

        with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="batch") as pool:
            futures = {
                pool.submit(
                    _process_row,
                    row,
                    on_progress,
                    job_id=job_id,
                    index=i,
                    total=total,
                    provider_label=provider_label,
                ): row
                for i, row in enumerate(rows)
            }

            for future in as_completed(futures):
                row = futures[future]
                if _is_job_cancelled(job_id):
                    cancelled += 1
                    continue

                try:
                    outcome = future.result()
                    if outcome == "ok":
                        processed += 1
                        bump_progress(f"Completed {row.program_title}")
                    elif outcome == "cancelled":
                        cancelled += 1
                    else:
                        failed += 1
                except (VideoError, DescriptionError, ValueError) as e:
                    failed += 1
                    err_msg = str(e)[:500]
                    update_row_status(row.row_index, BATCH_STATUS_FAILED, err_msg)
                    errors.append({"row_index": row.row_index, "program_title": row.program_title, "error": err_msg})
                    bump_progress(f"Failed {row.program_title}")
                    logger.exception("Batch row %s failed", row.row_index)
                except Exception as e:
                    failed += 1
                    err_msg = str(e)[:500]
                    update_row_status(row.row_index, BATCH_STATUS_FAILED, err_msg)
                    errors.append({"row_index": row.row_index, "program_title": row.program_title, "error": err_msg})
                    bump_progress(f"Failed {row.program_title}")
                    logger.exception("Batch row %s failed unexpectedly", row.row_index)

        if _is_job_cancelled(job_id):
            job_manager.update(
                job_id,
                status="failed",
                error="Batch stopped by user reset.",
                step="Batch stopped",
            )
            return

        job_manager.update(
            job_id,
            status="completed",
            step="Batch complete",
            progress=1.0,
            result={
                "processed": processed,
                "failed": failed,
                "cancelled": cancelled,
                "total": total,
                "workers": workers,
                "errors": errors,
                "output_doc_url": get_output_doc_url(),
            },
        )
    except Exception as e:
        job_manager.update(job_id, status="failed", error=str(e))
    finally:
        if _batch_lock_job_id == job_id:
            _batch_lock_job_id = None
