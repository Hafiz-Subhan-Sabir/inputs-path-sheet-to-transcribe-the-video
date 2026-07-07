/** Parse H:MM:SS or M:SS label into seconds. */
export function parseTimeLabel(label: string): number | null {
  const parts = label.trim().split(":").map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

/** Normalize backend progress (0–1 or accidental 0–100). */
export function normalizeProgress(value: number): number {
  const n = value > 1 ? value / 100 : value;
  return Math.max(0, Math.min(1, n));
}

/**
 * Derive transcription % from the step label when available
 * (e.g. "Transcribing 4:15 / 1:58:49" → ~3.5%, not a stale 55%).
 */
export function transcribeProgressFromStep(step: string, backendProgress: number): number {
  const match = step.match(/Transcribing (\d+:\d{2}(?::\d{2})?) \/ (\d+:\d{2}(?::\d{2})?)/);
  if (!match) return normalizeProgress(backendProgress);

  const current = parseTimeLabel(match[1]);
  const total = parseTimeLabel(match[2]);
  if (current == null || total == null || total <= 0) return normalizeProgress(backendProgress);

  const ratio = Math.min(1, current / total);
  return Math.max(0.02, Math.min(0.98, 0.1 + ratio * 0.88));
}
