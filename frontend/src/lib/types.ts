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

export interface BatchRow {
  row_index: number;
  program_title: string;
  video_path: string;
  status: string;
  error?: string | null;
}

export interface BatchQueueResponse {
  rows: BatchRow[];
  pending_count: number;
  processing_count?: number;
  done_count?: number;
  failed_count?: number;
  total_count: number;
  input_sheet_url?: string | null;
  output_doc_url?: string | null;
}

export interface BatchConfigResponse {
  input_sheet_configured: boolean;
  input_sheet_url_masked: string;
  output_doc_url?: string | null;
  google_connected: boolean;
  batch_workers?: number;
  description_provider?: string;
}

export interface BatchRunResponse {
  job_id: string;
  pending_count: number;
  batch_workers?: number;
}

export interface BatchJobResult {
  processed: number;
  failed: number;
  cancelled?: number;
  total: number;
  workers?: number;
  errors: Array<{ row_index: number; program_title: string; error: string }>;
  output_doc_url?: string | null;
}

export interface JobStatusResponse {
  job_id: string;
  status: "pending" | "running" | "completed" | "failed";
  step: string;
  progress: number;
  result?: TranscribeResponse | AutoPipelineResponse | BatchJobResult | null;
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
  sheet_warning?: string | null;
  duration: number;
}
