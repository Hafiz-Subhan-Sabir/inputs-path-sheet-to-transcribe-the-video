export type SourceType = "local" | "online";

export interface DetectSourceResponse {
  type: SourceType | null;
  normalized: string;
  valid: boolean;
  message?: string | null;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  confidence?: number | null;
}

export interface TranscribeResponse {
  transcript: string;
  segments: TranscriptSegment[];
  language: string;
  duration: number;
  confidence?: number | null;
  job_id?: string | null;
}

export interface TranslateResponse {
  translated_text: string;
  provider?: "google_api" | "google_free";
}

export interface AuthStatusResponse {
  connected: boolean;
  email?: string | null;
  sheet_ready?: boolean;
  sheet_url?: string | null;
}

export interface DocsCreateResponse {
  doc_id: string;
  doc_url: string;
  sheet_logged: boolean;
  sheet_warning?: string | null;
}

export interface AdminConfigStatusResponse {
  configured: boolean;
  locked: boolean;
  sheet_url_masked?: string;
  sheet_url?: string | null;
  docs_folder_id?: string | null;
}

export interface JobStatusResponse {
  job_id: string;
  status: "pending" | "running" | "completed" | "failed";
  step: string;
  progress: number;
  result?: TranscribeResponse | AutoPipelineResponse | null;
  error?: string | null;
}

export interface PrefetchStatusResponse {
  cache_id: string;
  url: string;
  status: "idle" | "pending" | "downloading" | "ready" | "failed";
  duration: number;
  progress: number;
  error?: string | null;
  ready: boolean;
}

export interface UploadResponse {
  upload_id: string;
  filename: string;
  path: string;
}

export type PipelineStep = "input" | "transcript" | "translate" | "save" | "done";

export interface AutoPipelineResponse {
  title: string;
  transcript: string;
  translations: Record<string, string>;
  detected_language: string;
  doc_url: string;
  sheet_url: string;
  sheet_logged: boolean;
  duration: number;
}
