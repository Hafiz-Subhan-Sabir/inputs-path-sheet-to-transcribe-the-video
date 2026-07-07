# Video Transcript Studio

Full-stack application for generating highly accurate video transcripts, optionally translating them, saving to Google Docs, and logging metadata to a password-protected Google Sheet registry.

## Monorepo structure

```
video-transcript-studio/
├── frontend/          # Next.js 14 (App Router) + TypeScript + Tailwind + shadcn/ui
├── backend/           # FastAPI Python 3.11+
├── README.md
└── .env.example
```

## Prerequisites

- **Node.js 18+** and npm
- **Python 3.11+**
- **ffmpeg** — required for audio extraction ([download](https://ffmpeg.org/download.html))
- **yt-dlp** — installed via pip; used for online video URLs

### Windows (ffmpeg)

```powershell
winget install Gyan.FFmpeg
```

### faster-whisper model

The first transcription run downloads the Whisper model automatically (`WHISPER_MODEL=medium` by default). For best accuracy, set `WHISPER_MODEL=large-v3` in `.env`.

## Quick start

### 1. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy ..\.env.example .env
# Edit .env with your credentials
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Google Cloud setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project and enable:
   - Google Docs API
   - Google Drive API
   - Google Sheets API
   - Cloud Translation API (optional, for production translation)
3. Create **OAuth 2.0 Client ID** (Web application)
   - Authorized redirect URI: `http://localhost:8000/api/auth/google/callback`
4. Copy Client ID and Secret to backend `.env`
5. Create a Google Sheet with header row:
   `Title | Google Docs Link | Date | Time | Source Video | Language | Created At`
6. Connect Google account in the app, then unlock admin settings to save the Sheet URL

## Environment variables

See `.env.example` for all variables. Key settings:

| Variable | Description |
|----------|-------------|
| `ADMIN_PASSWORD` | Password to unlock admin Sheet URL config |
| `SECRET_KEY` | Encryption key for tokens and Sheet URL at rest |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth credentials |
| `WHISPER_MODEL` | `medium` or `large-v3` |
| `OPENAI_API_KEY` | Optional Whisper API fallback |
| `GOOGLE_TRANSLATE_API_KEY` | Production translation (googletrans used as dev fallback) |
| `NEXT_PUBLIC_API_URL` | Frontend → backend URL |

## API endpoints

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/detect-source` | Auto-detect local vs online |
| POST | `/api/transcribe` | Start async transcription job |
| POST | `/api/transcribe/sync` | Synchronous transcription |
| GET | `/api/jobs/{id}/status` | Poll job progress |
| POST | `/api/upload` | Upload video file (browser) |
| POST | `/api/translate` | Translate transcript |
| GET | `/api/auth/google` | Start OAuth |
| GET | `/api/auth/status` | Connection status |
| POST | `/api/docs/create` | Create Google Doc + optional sheet log |
| POST | `/api/admin/unlock` | Verify admin password |
| POST | `/api/admin/config` | Save encrypted Sheet URL |
| POST | `/api/pipeline/run` | Full pipeline |

## Tests

```powershell
cd backend
.venv\Scripts\activate
pytest tests/ -v
```

## Seed script (Google OAuth + Sheet)

After connecting Google via the UI once:

```powershell
cd backend
python scripts/seed_google.py
```

## Security notes

- Admin password is verified server-side only (`POST /api/admin/unlock`)
- Sheet URL stored encrypted; never returned unless admin session active (15 min JWT cookie)
- Unlock rate-limited: 5 attempts per 15 minutes
- Google refresh tokens encrypted at rest

## Workflow

1. Paste a YouTube URL or local path into the smart input
2. Generate transcript (faster-whisper with VAD + timestamps)
3. Optionally translate to target language
4. Connect Google account → save to Docs with metadata
5. Admin configures registry Sheet URL once (password-locked)

---

Built for YouTube scripts, teaching material, and multilingual transcripts.
