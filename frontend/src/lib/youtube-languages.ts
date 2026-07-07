/** Mirrors backend YOUTUBE_POPULAR_LANGUAGES for translation pickers. */
export const YOUTUBE_POPULAR_LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "hi", name: "Hindi" },
  { code: "pt", name: "Portuguese" },
  { code: "ar", name: "Arabic" },
  { code: "id", name: "Indonesian" },
  { code: "fr", name: "French" },
  { code: "ja", name: "Japanese" },
  { code: "de", name: "German" },
  { code: "ko", name: "Korean" },
  { code: "ru", name: "Russian" },
  { code: "tr", name: "Turkish" },
  { code: "vi", name: "Vietnamese" },
  { code: "it", name: "Italian" },
  { code: "bn", name: "Bengali" },
  { code: "ur", name: "Urdu" },
  { code: "tl", name: "Filipino" },
  { code: "zh-CN", name: "Chinese (Simplified)" },
];

export function normalizeLangCode(code: string): string {
  return code.toLowerCase().split("-")[0];
}

export function defaultTargetLanguages(sourceLanguage: string): string[] {
  const source = normalizeLangCode(sourceLanguage);
  return YOUTUBE_POPULAR_LANGUAGES.map((l) => l.code).filter(
    (code) => normalizeLangCode(code) !== source
  );
}
