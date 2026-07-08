"""Shared constants for The Syndicate Programs Description Generator."""

OUTPUT_DOC_TITLE = "The Syndicate Programs Description"

INPUT_SHEET_HEADERS = [
    "Program Title",
    "Video Path",
    "Status",
    "Error",
]

BATCH_STATUS_PENDING = "pending"
BATCH_STATUS_PROCESSING = "processing"
BATCH_STATUS_DONE = "done"
BATCH_STATUS_FAILED = "failed"

REGISTRY_SHEET_NAME = "videos transcripts"

REGISTRY_HEADERS = [
    "Title",
    "Google Docs Link",
    "Date",
    "Time",
    "Source Video",
    "Language",
    "Created At",
]

# (code, display name) — languages available for user selection
YOUTUBE_POPULAR_LANGUAGES: list[tuple[str, str]] = [
    ("en", "English"),
    ("es", "Spanish"),
    ("hi", "Hindi"),
    ("pt", "Portuguese"),
    ("ar", "Arabic"),
    ("id", "Indonesian"),
    ("fr", "French"),
    ("ja", "Japanese"),
    ("de", "German"),
    ("ko", "Korean"),
    ("ru", "Russian"),
    ("tr", "Turkish"),
    ("vi", "Vietnamese"),
    ("it", "Italian"),
    ("bn", "Bengali"),
    ("ur", "Urdu"),
    ("tl", "Filipino"),
    ("zh-CN", "Chinese (Simplified)"),
    ("zh-TW", "Chinese (Traditional)"),
    ("pl", "Polish"),
    ("nl", "Dutch"),
    ("th", "Thai"),
    ("fa", "Persian"),
    ("ms", "Malay"),
    ("ta", "Tamil"),
    ("te", "Telugu"),
    ("uk", "Ukrainian"),
    ("el", "Greek"),
    ("he", "Hebrew"),
    ("sv", "Swedish"),
    ("ro", "Romanian"),
    ("cs", "Czech"),
    ("hu", "Hungarian"),
    ("pa", "Punjabi"),
    ("mr", "Marathi"),
    ("gu", "Gujarati"),
    ("kn", "Kannada"),
    ("ml", "Malayalam"),
    ("sw", "Swahili"),
    ("af", "Afrikaans"),
    ("no", "Norwegian"),
    ("da", "Danish"),
    ("fi", "Finnish"),
]
