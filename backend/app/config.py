from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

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
    whisper_num_workers: int = 1  # parallel decode workers inside faster-whisper
    translate_workers: int = 4  # parallel language translations in pipeline finish
    upload_chunk_size: int = 8 * 1024 * 1024  # 8MB chunks for parallel uploads
    ffmpeg_location: str = ""
    frontend_url: str = "http://localhost:3000"
    data_dir: str = "./data"
    admin_session_minutes: int = 15
    max_unlock_attempts: int = 5
    worker_threads: int = 4
    prefetch_enabled: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()
