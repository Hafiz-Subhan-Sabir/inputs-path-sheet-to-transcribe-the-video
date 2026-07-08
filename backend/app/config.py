from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_ENV_FILE = _BACKEND_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    admin_password: str = "changeme"
    secret_key: str = "dev-secret-key-change-in-production"
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/auth/google/callback"
    openai_api_key: str = ""
    google_translate_api_key: str = ""
    google_translate_mode: str = "auto"
    whisper_model: str = "medium"
    whisper_engine: str = "auto"  # auto | openai | local — auto uses OpenAI if key set
    whisper_cpu_threads: int = 0  # 0 = auto (all logical CPUs minus one)
    whisper_num_workers: int = 0  # 0 = auto (parallel decode workers, up to 4)
    translate_workers: int = 8  # parallel language translations in pipeline finish
    google_docs_batch_requests: int = 40  # requests per Google Docs batchUpdate (max ~50)
    google_docs_chunk_chars: int = 80_000  # characters per insertText chunk
    google_upload_workers: int = 4  # parallel threads for doc prep + sheet/doc finalize
    upload_chunk_size: int = 8 * 1024 * 1024  # 8MB chunks for parallel uploads
    ffmpeg_location: str = ""
    frontend_url: str = "http://localhost:3000"
    data_dir: str = "./data"
    admin_session_minutes: int = 15
    max_unlock_attempts: int = 5
    worker_threads: int = 4
    prefetch_enabled: bool = True
    input_sheet_url: str = ""
    description_provider: str = "auto"  # auto | openai | gemini — auto prefers OpenAI if key set
    openai_model: str = "gpt-4o-mini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    description_transcript_max_chars: int = 120_000
    batch_workers: int = 3  # parallel row workers (transcribe/doc writes are serialized per lock)
    output_doc_title: str = "The Syndicate Programs Description"
    input_sheet_tab: str = ""  # empty = first sheet tab


@lru_cache
def get_settings() -> Settings:
    return Settings()
