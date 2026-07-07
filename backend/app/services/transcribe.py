import os
import re
from typing import Callable, Optional

from app.config import get_settings
from app.models.schemas import TranscriptSegment
from app.services.video import VideoError, download_audio_from_url, prepare_local_audio


def _format_timestamp(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    if h > 0:
        return f"[{h:02d}:{m:02d}:{s:02d}]"
    return f"[{m:02d}:{s:02d}]"


def _cleanup_punctuation(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([,.!?;:])", r"\1", text)
    if text and text[0].islower():
        text = text[0].upper() + text[1:]
    return text


def _add_paragraph_breaks(segments: list[dict], gap_threshold: float = 1.5) -> str:
    lines: list[str] = []
    prev_end = 0.0
    for seg in segments:
        if prev_end > 0 and seg["start"] - prev_end > gap_threshold and lines:
            lines.append("")
        ts = _format_timestamp(seg["start"])
        lines.append(f"{ts} {seg['text']}")
        prev_end = seg["end"]
    return "\n".join(lines)


def _format_progress_time(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def _resolve_cpu_threads() -> int:
    settings = get_settings()
    if settings.whisper_cpu_threads > 0:
        return settings.whisper_cpu_threads
    cores = os.cpu_count() or 4
    return max(2, cores - 1)


def _transcribe_faster_whisper(
    audio_path: str,
    language: Optional[str],
    on_progress: Optional[Callable[[str, float], None]] = None,
    duration_hint: float = 0.0,
) -> dict:
    from faster_whisper import WhisperModel

    settings = get_settings()
    cpu_threads = _resolve_cpu_threads()
    if on_progress:
        on_progress(f"Loading Whisper model ({settings.whisper_model}, {cpu_threads} CPU threads)…", 0.08)

    model = WhisperModel(
        settings.whisper_model,
        device="cpu",
        compute_type="int8",
        cpu_threads=cpu_threads,
        num_workers=max(1, settings.whisper_num_workers),
    )

    segments_iter, info = model.transcribe(
        audio_path,
        language=None if not language or language == "auto" else language,
        vad_filter=True,
        word_timestamps=True,
    )

    total_duration = float(duration_hint or info.duration or 0)
    if total_duration <= 0:
        total_duration = float(info.duration or 0)

    max_end_seen = 0.0
    if on_progress:
        if total_duration > 0:
            on_progress(
                f"Transcribing 0:00 / {_format_progress_time(total_duration)}",
                0.10,
            )
        else:
            on_progress("Transcribing audio…", 0.10)
    segments: list[dict] = []
    confidences: list[float] = []
    for seg in segments_iter:
        text = _cleanup_punctuation(seg.text.strip())
        if not text:
            continue
        avg_prob = None
        if seg.words:
            probs = [w.probability for w in seg.words if w.probability is not None]
            if probs:
                avg_prob = sum(probs) / len(probs)
                confidences.append(avg_prob)
        segments.append(
            {
                "start": seg.start,
                "end": seg.end,
                "text": text,
                "confidence": avg_prob,
            }
        )
        if on_progress and total_duration > 0:
            max_end_seen = max(max_end_seen, float(seg.end))
            ratio = min(1.0, max_end_seen / total_duration)
            pct = 0.10 + ratio * 0.88
            on_progress(
                f"Transcribing {_format_progress_time(max_end_seen)} / {_format_progress_time(total_duration)}",
                pct,
            )

    transcript = _add_paragraph_breaks(segments)
    avg_confidence = sum(confidences) / len(confidences) if confidences else None

    return {
        "transcript": transcript,
        "segments": segments,
        "language": info.language or "unknown",
        "duration": info.duration or 0.0,
        "confidence": avg_confidence,
    }


def _transcribe_openai(audio_path: str, language: Optional[str]) -> dict:
    from openai import OpenAI

    settings = get_settings()
    client = OpenAI(api_key=settings.openai_api_key)

    with open(audio_path, "rb") as f:
        response = client.audio.transcriptions.create(
            model="whisper-1",
            file=f,
            language=None if not language or language == "auto" else language,
            response_format="verbose_json",
            timestamp_granularities=["segment"],
        )

    segments: list[dict] = []
    for seg in response.segments or []:
        text = _cleanup_punctuation(seg.text.strip())
        if text:
            segments.append({"start": seg.start, "end": seg.end, "text": text, "confidence": None})

    return {
        "transcript": _add_paragraph_breaks(segments) if segments else response.text,
        "segments": segments,
        "language": response.language or "unknown",
        "duration": response.duration or 0.0,
        "confidence": None,
    }


def transcribe_source(
    source: str,
    source_type: str,
    language: Optional[str] = None,
    upload_path: Optional[str] = None,
    on_progress: Optional[Callable[[str, float], None]] = None,
    *,
    prepared_audio_path: Optional[str] = None,
    prepared_duration: Optional[float] = None,
) -> dict:
    if prepared_audio_path:
        audio_path = prepared_audio_path
        duration_hint = prepared_duration or 0.0
        if on_progress:
            on_progress("Using prepared audio", 0.05)
    elif upload_path:
        if on_progress:
            on_progress("Preparing local audio", 0.03)
        audio_path, duration_hint = prepare_local_audio(upload_path)
    elif source_type == "online":
        if on_progress:
            on_progress("Downloading/preparing audio", 0.03)
        audio_path, duration_hint = download_audio_from_url(source)
    else:
        if on_progress:
            on_progress("Preparing local audio", 0.03)
        audio_path, duration_hint = prepare_local_audio(source)

    if on_progress:
        on_progress("Starting transcription engine", 0.06)

    settings = get_settings()
    engine = settings.whisper_engine.lower()

    if engine == "openai" or (engine == "auto" and settings.openai_api_key.strip()):
        try:
            result = _transcribe_openai(audio_path, language)
        except Exception as e:
            if engine == "openai":
                raise VideoError(f"OpenAI transcription failed: {e}") from e
            if on_progress:
                on_progress("Retrying with local Whisper model", 0.08)
            result = _transcribe_faster_whisper(
                audio_path, language, on_progress, duration_hint=duration_hint
            )
    else:
        try:
            result = _transcribe_faster_whisper(
                audio_path, language, on_progress, duration_hint=duration_hint
            )
        except Exception as e:
            if settings.openai_api_key.strip():
                if on_progress:
                    on_progress("Retrying with OpenAI Whisper", 0.08)
                result = _transcribe_openai(audio_path, language)
            else:
                raise VideoError(
                    "Transcription failed. Set OPENAI_API_KEY for fast cloud transcription."
                ) from e

    if on_progress:
        on_progress("Finalizing transcript", 0.99)

    if duration_hint and not result.get("duration"):
        result["duration"] = duration_hint

    result["segments"] = [
        TranscriptSegment(**s).model_dump() for s in result["segments"]
    ]
    return result
