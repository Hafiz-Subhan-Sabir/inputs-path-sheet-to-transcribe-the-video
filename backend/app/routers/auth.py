from fastapi import APIRouter, HTTPException
from fastapi.responses import RedirectResponse

from app.config import get_settings
from app.models.schemas import AuthStatusResponse
from app.services.auth import (
    exchange_code,
    get_authorization_url,
    get_oauth_verifier,
    get_user_email,
    remove_oauth_state,
    store_oauth_state,
)
from app.services.google_integrations import ensure_registry_spreadsheet
from app.services.storage import storage

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/google")
def google_auth_start():
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(status_code=503, detail="Google OAuth not configured")
    url, state, code_verifier = get_authorization_url()
    store_oauth_state(state, code_verifier)
    return RedirectResponse(url)


@router.get("/google/callback")
def google_auth_callback(code: str, state: str):
    settings = get_settings()
    code_verifier = get_oauth_verifier(state)
    if not code_verifier:
        return RedirectResponse(
            f"{settings.frontend_url}?auth=error&message=Session+expired.+Click+Connect+Google+Account+again."
        )

    try:
        tokens = exchange_code(code, state, code_verifier)
        storage.save_google_tokens(tokens)
        remove_oauth_state(state)
        try:
            ensure_registry_spreadsheet()
        except Exception:
            pass
    except Exception as e:
        msg = str(e).replace(" ", "+")
        return RedirectResponse(f"{settings.frontend_url}?auth=error&message={msg}")

    return RedirectResponse(f"{settings.frontend_url}?auth=success")


@router.get("/status", response_model=AuthStatusResponse)
def auth_status():
    email = get_user_email()
    sheet_url = None
    sheet_ready = False
    if email:
        try:
            sheet_url = ensure_registry_spreadsheet()
            sheet_ready = bool(sheet_url)
        except Exception:
            cfg = storage.get_admin_config()
            sheet_url = cfg.get("sheet_url")
            sheet_ready = bool(sheet_url)
    return AuthStatusResponse(
        connected=email is not None,
        email=email,
        sheet_ready=sheet_ready,
        sheet_url=sheet_url,
    )


@router.post("/disconnect")
def disconnect_google():
    storage.clear_google_tokens()
    return {"success": True}
