from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import admin, auth, detect, google, pipeline, preview, transcribe, translate
from app.services.transcribe import schedule_whisper_preload
from app.services.workers import submit_task


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Preload Whisper in background so first transcription starts faster.
    submit_task(schedule_whisper_preload)
    yield


app = FastAPI(
    title="Video Transcript Studio",
    description="Transcribe, translate, and save video transcripts to Google Docs",
    version="1.0.0",
    lifespan=lifespan,
)

settings = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(detect.router)
app.include_router(transcribe.router)
app.include_router(translate.router)
app.include_router(auth.router)
app.include_router(google.router)
app.include_router(admin.router)
app.include_router(preview.router)
app.include_router(pipeline.router)


@app.get("/health")
def health():
    return {"status": "ok"}
