# The Syndicate Programs Description Generator

Batch tool that reads a Google Sheet queue of programs, transcribes each video (local path or YouTube URL), generates catalog descriptions with **OpenAI** or **Gemini**, and appends them to a single shared Google Doc titled **The Syndicate Programs Description**.

Forked from Video Transcript Studio — adapted for sequential batch processing.

## Monorepo structure

```
syn-video-transcript-gemini/
├── frontend/          # Next.js 14 + TypeScript + Tailwind
├── backend/           # FastAPI Python 3.11+
├── README.md
└── .env.example
```

## Prerequisites

- **Node.js 18+** and npm
- **Python 3.11+**
- **ffmpeg** — audio extraction ([download](https://ffmpeg.org/download.html))
- **yt-dlp** — installed via pip for online video URLs
- **Google Cloud** project with Docs, Drive, and Sheets APIs enabled
- **OpenAI API key** and/or **Gemini API key** for description generation

### Windows (ffmpeg)

```powershell
winget install Gyan.FFmpeg
```

## Quick start

### 1. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy ..\.env.example .env
# Edit .env: GOOGLE_*, GEMINI_API_KEY, INPUT_SHEET_URL (optional)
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

## Input Google Sheet format

Row 1 = headers:

| Program Title | Video Path | Status | Error |
|---------------|------------|--------|-------|
| Show Name Ep 1 | C:\Videos\ep1.mp4 | pending | |
| Show Name Ep 2 | https://youtube.com/watch?v=xxx | pending | |

- **Status** values: `pending` | `processing` | `done` | `failed` (updated by the app)
- Configure sheet URL once via Admin UI or `INPUT_SHEET_URL` in `.env`

## Output Google Doc

- **Title:** `The Syndicate Programs Description` (configurable via `OUTPUT_DOC_TITLE`)
- One shared document for all programs
- Each program: **HEADING_1** = program title, structured Gemini description below
- Page break between programs

## Description prompt

Edit `backend/app/prompts/program_description.txt` for your Syndicate writing instructions.

With **OpenAI**, that file is used as the **system prompt**; each batch row sends the program title + transcript as the user message.

With **Gemini**, the same file plus the title/transcript are sent in one request.

| Variable | Description |
|----------|-------------|
| `INPUT_SHEET_URL` | Google Sheet queue URL (or use Admin UI) |
| `DESCRIPTION_PROVIDER` | `openai`, `gemini`, or `auto` (default: prefers OpenAI if `OPENAI_API_KEY` is set) |
| `OPENAI_API_KEY` | OpenAI key for descriptions |
| `OPENAI_MODEL` | e.g. `gpt-4o-mini`, `gpt-4o` |
| `GEMINI_API_KEY` | Optional Gemini key |
| `GEMINI_MODEL` | e.g. `gemini-2.0-flash` |
| `OUTPUT_DOC_TITLE` | Shared output doc title |
| `ADMIN_PASSWORD` | Admin unlock for sheet URL config |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth credentials |
| `WHISPER_MODEL` | `medium` or `large-v3` |
| `WHISPER_ENGINE` | `auto` uses OpenAI Whisper for online URLs when key set |

## API endpoints

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/batch/config` | Batch + sheet configuration status |
| GET | `/api/batch/queue` | Read input sheet rows |
| POST | `/api/batch/run` | Process all pending rows (background job) |
| GET | `/api/batch/status/{id}` | Poll batch job progress |
| GET | `/api/auth/google` | Start OAuth |
| POST | `/api/admin/unlock` | Unlock admin settings |
| POST | `/api/admin/config` | Save input sheet URL |

## Workflow

1. Create input Google Sheet with queue rows (`pending` status)
2. Set `INPUT_SHEET_URL` or save via Admin (password-protected)
3. Connect Google account (Docs + Sheets access)
4. Set `OPENAI_API_KEY` and `DESCRIPTION_PROVIDER=openai` in backend `.env`
5. Click **Process pending rows** — each row is handled one at a time
6. Open the output Google Doc for all generated descriptions

## Tests

```powershell
cd backend
.venv\Scripts\activate
pytest tests/ -v
```

---

Built for The Syndicate program catalog workflows.
