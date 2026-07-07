"""Popular YouTube viewing languages for automatic translation."""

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

# (code, display name) — top languages by YouTube global audience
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
]
