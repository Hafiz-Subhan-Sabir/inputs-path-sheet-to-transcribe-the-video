"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProgressBar } from "@/components/progress-bar";
import { toast } from "@/hooks/use-toast";
import { api, waitForJob } from "@/lib/api";
import { detectSourceClient } from "@/lib/detect-source";
import type { AutoPipelineResponse, PipelineStep, PrefetchStatusResponse, SourceType, TranscribeResponse } from "@/lib/types";
import {
  normalizeLangCode,
  YOUTUBE_POPULAR_LANGUAGES,
} from "@/lib/youtube-languages";
import { normalizeProgress, transcribeProgressFromStep } from "@/lib/progress";
import { formatDuration } from "@/lib/utils";
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  Globe,
  Languages,
  Loader2,
  Sparkles,
  Zap,
} from "lucide-react";

interface StudioWorkspaceProps {
  connected: boolean;
  sheetUrl?: string | null;
  onStepChange: (step: PipelineStep) => void;
  onSheetUrl: (url: string) => void;
}

interface TranscriptReview {
  transcript: string;
  detected_language: string;
  duration: number;
  source: string;
  title?: string;
  upload_filename?: string;
}

const LARGE_FILE_BYTES = 50 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

export function StudioWorkspace({ connected, sheetUrl, onStepChange, onSheetUrl }: StudioWorkspaceProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processingRef = useRef(false);
  const autoTriggeredRef = useRef<string | null>(null);

  const [source, setSource] = useState("");
  const [sourceType, setSourceType] = useState<SourceType | null>(null);
  const [detectionMessage, setDetectionMessage] = useState<string | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<{ title: string; thumbnail: string; duration: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [prefetch, setPrefetch] = useState<PrefetchStatusResponse | null>(null);
  const [processing, setProcessing] = useState(false);
  const [statusStep, setStatusStep] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressPhase, setProgressPhase] = useState<PipelineStep>("transcript");
  const [progressIndeterminate, setProgressIndeterminate] = useState(false);
  const [transcriptReview, setTranscriptReview] = useState<TranscriptReview | null>(null);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [wantTranslation, setWantTranslation] = useState(false);
  const [result, setResult] = useState<AutoPipelineResponse | null>(null);
  const [viewLang, setViewLang] = useState<"original" | string>("original");
  const [pathCandidates, setPathCandidates] = useState<string[]>([]);
  const [pendingPathHint, setPendingPathHint] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const availableTargets = useMemo(() => {
    if (!transcriptReview) return YOUTUBE_POPULAR_LANGUAGES;
    const source = normalizeLangCode(transcriptReview.detected_language);
    return YOUTUBE_POPULAR_LANGUAGES.filter((l) => normalizeLangCode(l.code) !== source);
  }, [transcriptReview]);

  const allSelected =
    availableTargets.length > 0 && selectedLanguages.length === availableTargets.length;

  const stopPrefetchPoll = useCallback(() => {
    if (prefetchPollRef.current) {
      clearInterval(prefetchPollRef.current);
      prefetchPollRef.current = null;
    }
  }, []);

  const pollPrefetch = useCallback(
    (cacheId: string) => {
      stopPrefetchPoll();
      prefetchPollRef.current = setInterval(async () => {
        try {
          const status = await api.prefetchStatus(cacheId);
          setPrefetch(status);
          if (status.ready || status.status === "failed") stopPrefetchPoll();
        } catch {
          stopPrefetchPoll();
        }
      }, 2000);
    },
    [stopPrefetchPoll]
  );

  const startBackgroundPrepare = useCallback(
    async (url: string) => {
      try {
        const status = await api.startPrefetch(url);
        setPrefetch(status);
        if (!status.ready && status.status !== "failed") pollPrefetch(status.cache_id);
      } catch {
        setPrefetch(null);
      }
    },
    [pollPrefetch]
  );

  const fetchPreview = useCallback(
    async (url: string) => {
      setPreviewLoading(true);
      try {
        const data = await api.videoPreview(url);
        setPreview({ title: data.title, thumbnail: data.thumbnail, duration: data.duration });
        void startBackgroundPrepare(url);
      } catch {
        setPreview(null);
        setPrefetch(null);
      } finally {
        setPreviewLoading(false);
      }
    },
    [startBackgroundPrepare]
  );

  const warmupRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleWarmup = useCallback(() => {
    if (warmupRef.current) clearTimeout(warmupRef.current);
    warmupRef.current = setTimeout(() => {
      void api.warmupTranscribe().catch(() => {});
    }, 400);
  }, []);

  const runDetection = useCallback(
    (value: string) => {
      const result = detectSourceClient(value);
      if (result.valid && result.type) {
        setSourceType(result.type);
        setDetectionMessage(null);
        scheduleWarmup();
        if (result.type === "online") {
          if (debounceRef.current) clearTimeout(debounceRef.current);
          debounceRef.current = setTimeout(() => fetchPreview(result.normalized), 600);
        } else {
          setPreview(null);
          setPrefetch(null);
          stopPrefetchPoll();
        }
      } else {
        setSourceType(null);
        setDetectionMessage(result.message ?? null);
        setPreview(null);
        setPrefetch(null);
        stopPrefetchPoll();
      }
      return result;
    },
    [fetchPreview, stopPrefetchPoll, scheduleWarmup]
  );

  const runTranscription = useCallback(
    async (normalizedSource: string, type: SourceType, title?: string) => {
      if (!connected || processingRef.current) return;
      processingRef.current = true;
      setProcessing(true);
      setResult(null);
      setTranscriptReview(null);
      setProgressIndeterminate(false);
      onStepChange("transcript");
      setProgressPhase("transcript");
      setStatusStep("Preparing…");
      setProgress(0);

      try {
        const detection = await api.detectSource(normalizedSource);
        if (!detection.valid || !detection.type) {
          throw new Error(detection.message || "Invalid video source");
        }

        const transcribeRes = await api.transcribe({
          source: detection.normalized,
          type: detection.type,
          upload_id: uploadId ?? undefined,
          prefetch_cache_id: type === "online" && prefetch?.cache_id ? prefetch.cache_id : undefined,
        });

        if (!transcribeRes.job_id) {
          throw new Error("Failed to start transcription job");
        }

        const job = await waitForJob(transcribeRes.job_id, (status) => {
          setStatusStep(status.step || "Transcribing audio…");
          setProgress(transcribeProgressFromStep(status.step || "", status.progress));
          setProgressPhase("transcript");
          setProgressIndeterminate(false);
        });

        if (!job.result?.transcript) {
          throw new Error("Transcription completed without a result");
        }

        const transcribeResult = job.result as TranscribeResponse;
        const review: TranscriptReview = {
          transcript: transcribeResult.transcript,
          detected_language: transcribeResult.language,
          duration: transcribeResult.duration,
          source: detection.normalized,
          title: title || preview?.title,
          upload_filename: uploadedFilename ?? undefined,
        };

        setTranscriptReview(review);
        setSelectedLanguages([]);
        setWantTranslation(false);
        setProgress(1);
        onStepChange("transcript");

        toast({
          title: "Transcription complete",
          description: "Review the transcript, pick languages, then start translation.",
        });
      } catch (err) {
        toast({
          title: "Transcription failed",
          description: err instanceof Error ? err.message : "Unknown error",
          variant: "destructive",
        });
        onStepChange("input");
        autoTriggeredRef.current = null;
      } finally {
        setProcessing(false);
        setStatusStep("");
        setProgressIndeterminate(false);
        processingRef.current = false;
      }
    },
    [connected, onStepChange, preview?.title, uploadId, uploadedFilename, prefetch?.cache_id]
  );

  const runSavePipeline = useCallback(
    async (translate: boolean) => {
      if (!connected || !transcriptReview || processingRef.current) return;
      if (translate && selectedLanguages.length === 0) {
        toast({
          title: "Pick languages",
          description: "Select at least one language, or turn off translation to save the original only.",
          variant: "destructive",
        });
        return;
      }

      processingRef.current = true;
      setProcessing(true);
      setProgressIndeterminate(false);
      setProgress(0);
      onStepChange(translate ? "translate" : "save");
      setProgressPhase(translate ? "translate" : "save");
      setStatusStep(
        translate
          ? `Translating into ${selectedLanguages.length} language(s)…`
          : "Saving to Google Docs & registry sheet…"
      );

      try {
        const pipelineResult = await api.pipelineFinish(
          {
            source: transcriptReview.source,
            title: transcriptReview.title,
            transcript: transcriptReview.transcript,
            detected_language: transcriptReview.detected_language,
            duration: transcriptReview.duration,
            upload_filename: transcriptReview.upload_filename,
            target_languages: translate ? selectedLanguages : [],
          },
          (status) => {
            setStatusStep(status.step || "Processing…");
            setProgress(normalizeProgress(status.progress));
            if (status.step?.toLowerCase().includes("translat")) {
              setProgressPhase("translate");
            } else if (status.step?.toLowerCase().includes("google") || status.step?.toLowerCase().includes("saving")) {
              setProgressPhase("save");
            }
          }
        );

        onStepChange("save");
        setProgressPhase("save");
        setProgress(0.98);
        setStatusStep("Saved to Google Docs & registry sheet");

        setResult(pipelineResult);
        setTranscriptReview(null);
        if (pipelineResult.sheet_url) onSheetUrl(pipelineResult.sheet_url);
        setViewLang("original");
        setProgress(1);
        onStepChange("done");

        toast({
          title: "All done!",
          description: translate
            ? `"${pipelineResult.title}" saved with ${Object.keys(pipelineResult.translations).length} translation(s).`
            : `"${pipelineResult.title}" saved to Google Docs and your registry sheet.`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        const isDocError = message.toLowerCase().includes("google doc");
        toast({
          title: isDocError ? "Save to Google failed" : translate ? "Translation failed" : "Save failed",
          description: message,
          variant: "destructive",
          duration: 8000,
        });
        if (transcriptReview) {
          onStepChange("transcript");
        } else {
          onStepChange("input");
        }
      } finally {
        setProcessing(false);
        setStatusStep("");
        setProgressIndeterminate(false);
        processingRef.current = false;
      }
    },
    [connected, onStepChange, onSheetUrl, selectedLanguages, transcriptReview]
  );

  const tryAutoStart = useCallback(
    (normalizedSource: string, type: SourceType, triggerKey: string, title?: string) => {
      if (!connected || processingRef.current || autoTriggeredRef.current === triggerKey) return;
      autoTriggeredRef.current = triggerKey;
      void runTranscription(normalizedSource, type, title);
    },
    [connected, runTranscription]
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (warmupRef.current) clearTimeout(warmupRef.current);
      stopPrefetchPoll();
    };
  }, [stopPrefetchPoll]);

  useEffect(() => {
    if (!connected || !source.trim() || !sourceType || processing || transcriptReview || result) return;

    const detection = detectSourceClient(source);
    if (!detection.valid || !detection.type) return;

    if (detection.type === "online") {
      if (!preview || previewLoading) return;
      const key = `online:${detection.normalized}:${preview.title}`;
      tryAutoStart(detection.normalized, "online", key, preview.title);
    } else if (uploadId) {
      const key = `upload:${uploadId}`;
      tryAutoStart(detection.normalized, "local", key);
    } else if (detection.type === "local") {
      const key = `local:${detection.normalized}`;
      tryAutoStart(detection.normalized, "local", key);
    }
  }, [
    connected,
    source,
    sourceType,
    preview,
    previewLoading,
    uploadId,
    processing,
    transcriptReview,
    result,
    tryAutoStart,
  ]);

  const applyLocalPath = useCallback(
    (path: string) => {
      setUploadId(null);
      setUploadedFilename(null);
      setPathCandidates([]);
      setPendingPathHint(null);
      setPreview(null);
      setPrefetch(null);
      setResult(null);
      setTranscriptReview(null);
      autoTriggeredRef.current = null;
      stopPrefetchPoll();
      setSource(path);
      runDetection(path);
    },
    [runDetection, stopPrefetchPoll]
  );

  const handleSourceChange = (value: string) => {
    setSource(value);
    setResult(null);
    setTranscriptReview(null);
    autoTriggeredRef.current = null;
    setPrefetch(null);
    setPathCandidates([]);
    setPendingPathHint(null);
    if (uploadedFilename && value.trim() !== uploadedFilename) {
      setUploadId(null);
      setUploadedFilename(null);
    }
    if (value.trim()) runDetection(value);
    else {
      setSourceType(null);
      setDetectionMessage(null);
      setPreview(null);
      setUploadId(null);
      setUploadedFilename(null);
      stopPrefetchPoll();
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;

    setUploading(true);
    setUploadProgress(0);
    setPathCandidates([]);
    setPendingPathHint(null);

    try {
      let found: { filename: string; matches: string[] } | null = null;
      try {
        found = await api.findLocalFile(file.name);
      } catch (findErr) {
        const msg = findErr instanceof Error ? findErr.message : "";
        const missingEndpoint =
          msg.toLowerCase().includes("not found") || msg.includes("404");
        if (!missingEndpoint) throw findErr;
        // Backend may be outdated — fall through to upload / path hint.
      }

      if (found?.matches.length === 1) {
        applyLocalPath(found.matches[0]);
        toast({
          title: "File found on your PC",
          description: "Skipping upload — transcription starts automatically.",
        });
        return;
      }

      if (found && found.matches.length > 1) {
        setPathCandidates(found.matches);
        setSource(file.name);
        toast({
          title: "Multiple files found",
          description: "Pick the correct file below — no upload needed.",
        });
        return;
      }

      if (file.size >= LARGE_FILE_BYTES) {
        setPendingPathHint(file.name);
        setSource(file.name);
        toast({
          title: "Paste full path for instant start",
          description: `This file is ${formatFileSize(file.size)}. Paste the full path above (e.g. C:\\Users\\PC\\Downloads\\...\\${file.name}) instead of uploading.`,
          duration: 10000,
        });
        return;
      }

      const uploaded = await api.uploadFile(file, (p) => setUploadProgress(p));
      setUploadId(uploaded.upload_id);
      setUploadedFilename(uploaded.filename);
      setSource(uploaded.filename);
      setSourceType("local");
      setPreview(null);
      setPrefetch(null);
      setResult(null);
      setTranscriptReview(null);
      autoTriggeredRef.current = null;
      stopPrefetchPoll();
      toast({
        title: "File uploaded",
        description: `${uploaded.filename} — transcription starts automatically.`,
      });
    } catch (err) {
      setUploadId(null);
      setUploadedFilename(null);
      toast({
        title: "Could not use file",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
        duration: 8000,
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const toggleLanguage = (code: string) => {
    setSelectedLanguages((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedLanguages([]);
    } else {
      setSelectedLanguages(availableTargets.map((l) => l.code));
    }
  };

  const displayText =
    viewLang === "original"
      ? result?.transcript ?? ""
      : result?.translations[viewLang] ?? result?.transcript ?? "";

  const translationNames = result ? Object.keys(result.translations) : [];

  return (
    <div className="space-y-6">
      {!connected && (
        <Card className="card-interactive animate-scale-in border-amber-500/20 bg-amber-500/5">
          <CardContent className="p-6">
            <p className="font-medium text-amber-200">Connect Google to get started</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Use the panel on the left to link your account first.
            </p>
          </CardContent>
        </Card>
      )}

      <Card className="card-interactive animate-scale-in overflow-hidden">
        <CardHeader className="border-b border-border/50 bg-gradient-to-r from-cyan-500/5 via-emerald-500/5 to-violet-500/5 pb-6">
          <CardTitle className="flex items-center gap-3 text-xl">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 via-emerald-500/15 to-violet-500/20 ring-1 ring-cyan-500/30">
              <Sparkles className="h-4 w-4 text-cyan-400" />
            </span>
            Add a video
          </CardTitle>
          <CardDescription className="text-base leading-relaxed">
            YouTube URL, paste a local path, or pick a file. Large local files use your disk directly — no slow
            upload. Transcription starts automatically; you choose languages before translating.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 p-6 sm:p-8">
          <div className="space-y-3">
            <Label htmlFor="source" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Video source
            </Label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                id="source"
                placeholder="https://youtube.com/watch?v=... or pick a file"
                value={source}
                onChange={(e) => handleSourceChange(e.target.value)}
                disabled={processing}
              />
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                accept="video/*,audio/*,.mp4,.mkv,.mov,.webm,.avi,.m4a,.mp3,.wav"
                onChange={handleFilePick}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => fileRef.current?.click()}
                disabled={processing || uploading}
                className="shrink-0 sm:w-auto"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                {uploading ? (uploadProgress > 0 ? `Uploading ${Math.round(uploadProgress * 100)}%` : "Finding file…") : "Pick file"}
              </Button>
            </div>

            {uploading && uploadProgress > 0 && (
              <div className="space-y-2">
                <div className="h-2 overflow-hidden rounded-full bg-surface-muted ring-1 ring-border/60">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-violet-500 transition-all duration-300"
                    style={{ width: `${Math.round(uploadProgress * 100)}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">Parallel upload (6 threads) — for small files only</p>
              </div>
            )}

            {pendingPathHint && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                <p className="font-medium">Large file — paste full path to skip upload</p>
                <p className="mt-1 text-amber-200/80">
                  Copy the path from File Explorer (e.g.{" "}
                  <code className="rounded bg-black/30 px-1">C:\Users\PC\Downloads\...\{pendingPathHint}</code>) into the
                  box above. Transcription will start automatically.
                </p>
              </div>
            )}

            {pathCandidates.length > 0 && (
              <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4">
                <p className="text-sm font-medium text-cyan-300">Found on your PC — select one (no upload):</p>
                <div className="flex flex-col gap-2">
                  {pathCandidates.map((path) => (
                    <Button
                      key={path}
                      type="button"
                      variant="outline"
                      className="h-auto justify-start whitespace-normal text-left text-xs"
                      onClick={() => {
                        applyLocalPath(path);
                        toast({ title: "File selected", description: "Starting transcription…" });
                      }}
                    >
                      {path}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {sourceType === "local" && uploadId && (
                <Badge variant="local" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Uploaded: {uploadedFilename}
                </Badge>
              )}
              {sourceType === "local" && !uploadId && <Badge variant="local">Local file path</Badge>}
              {sourceType === "online" && <Badge variant="online">Online URL</Badge>}
              {prefetch?.ready && (
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Audio ready
                </Badge>
              )}
              {prefetch?.status === "downloading" && (
                <Badge variant="secondary" className="gap-1">
                  <Zap className="h-3 w-3" />
                  Preparing audio
                </Badge>
              )}
              {connected && sourceType && !processing && !result && !transcriptReview && (
                <Badge variant="default" className="gap-1">
                  <Globe className="h-3 w-3" />
                  Auto-transcribe when ready
                </Badge>
              )}
            </div>
            {detectionMessage && (
              <p className="text-sm text-amber-700 dark:text-amber-300">{detectionMessage}</p>
            )}

            {(previewLoading || preview) && (
              <div className="flex gap-4 rounded-xl border border-border/60 bg-surface-muted/40 p-4 backdrop-blur-sm">
                {preview?.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview.thumbnail} alt="" className="h-20 w-36 rounded-lg object-cover shadow-sm" />
                )}
                <div className="flex-1 text-sm">
                  {previewLoading && <p className="text-muted-foreground">Loading preview…</p>}
                  {preview?.title && <p className="font-medium">{preview.title}</p>}
                  {preview?.duration ? (
                    <p className="text-muted-foreground">Duration: {formatDuration(preview.duration)}</p>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          {processing && (
            <div className="animate-scale-in space-y-4 rounded-2xl border border-cyan-500/20 bg-gradient-to-br from-cyan-500/5 via-emerald-500/5 to-violet-500/5 p-6 ring-1 ring-cyan-500/10">
              <ProgressBar
                value={progress}
                phase={progressPhase}
                stepLabel={statusStep || "Processing…"}
                indeterminate={progressIndeterminate}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                {progressPhase === "transcript"
                  ? "Progress follows video time (e.g. 4:15 / 1:58:49). Long CPU runs can take hours — keep backend running."
                  : progressPhase === "translate"
                    ? "Languages translate in parallel threads; progress updates per completed language."
                    : "Saving to Google Docs and your registry sheet."}
              </p>
            </div>
          )}

        </CardContent>
      </Card>

      {transcriptReview && !result && (
        <Card className="card-interactive animate-fade-in-up border-emerald-500/25 ring-1 ring-emerald-500/15">
          <CardHeader className="border-b border-border/50 bg-gradient-to-r from-emerald-500/10 via-cyan-500/5 to-violet-500/10">
            <CardTitle className="flex items-center gap-2 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
              Transcript ready — review before translating
            </CardTitle>
            <CardDescription>
              Detected {transcriptReview.detected_language} · {formatDuration(transcriptReview.duration)} · Save
              as-is or translate into selected languages first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 p-6 sm:p-8">
            <Textarea
              readOnly
              value={transcriptReview.transcript}
              className="min-h-[280px] rounded-xl border-border/60 bg-surface-muted font-mono text-sm backdrop-blur-sm lg:min-h-[360px]"
            />

            <div className="space-y-4 rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-500/5 via-rose-500/5 to-amber-500/5 p-5">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  className="accent-violet-500"
                  checked={wantTranslation}
                  onChange={(e) => {
                    setWantTranslation(e.target.checked);
                    if (!e.target.checked) setSelectedLanguages([]);
                  }}
                />
                Also translate into other languages before saving
              </label>

              {wantTranslation && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Languages className="h-4 w-4 text-violet-400" />
                      <p className="font-medium">Translate into</p>
                      <Badge variant="secondary">{selectedLanguages.length} selected</Badge>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={toggleSelectAll}>
                      {allSelected ? "Deselect all" : "Select all languages"}
                    </Button>
                  </div>

                  <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
                    {availableTargets.map((lang) => {
                      const checked = selectedLanguages.includes(lang.code);
                      return (
                        <label
                          key={lang.code}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                            checked
                              ? "border-cyan-500/40 bg-cyan-500/10 text-foreground"
                              : "border-border/60 bg-surface-muted/30 text-muted-foreground hover:border-violet-500/30"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="accent-cyan-500"
                            checked={checked}
                            onChange={() => toggleLanguage(lang.code)}
                          />
                          {lang.name}
                        </label>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  onClick={() => void runSavePipeline(false)}
                  disabled={processing}
                  variant="secondary"
                  className="sm:flex-1"
                >
                  <FileText className="h-4 w-4" />
                  Save to Google Docs + Sheet
                </Button>
                {wantTranslation && (
                  <Button
                    onClick={() => void runSavePipeline(true)}
                    disabled={processing || selectedLanguages.length === 0}
                    className="bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 hover:from-violet-400 hover:via-fuchsia-400 hover:to-rose-400 sm:flex-1"
                  >
                    <Languages className="h-4 w-4" />
                    Translate & save
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {wantTranslation
                  ? "One Google Doc: original language first, then each translation on its own page with a language heading."
                  : "Saves the detected-language transcript only — no translation step."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card className="card-interactive animate-fade-in-up border-cyan-500/20 ring-1 ring-cyan-500/10">
          <CardHeader className="border-b border-border/50 bg-gradient-to-r from-cyan-500/5 via-emerald-500/5 to-violet-500/5">
            <CardTitle className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="h-5 w-5" />
              {result.title}
            </CardTitle>
            <CardDescription>
              Detected {result.detected_language} · {translationNames.length} translations ·{" "}
              {formatDuration(result.duration)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 p-6 sm:p-8">
            <div className="flex flex-wrap gap-3">
              <Button asChild>
                <a href={result.doc_url} target="_blank" rel="noopener noreferrer">
                  <FileText className="h-4 w-4" />
                  Open Google Doc
                  <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                </a>
              </Button>
              {(result.sheet_url || sheetUrl) && (
                <Button variant="secondary" asChild>
                  <a href={result.sheet_url || sheetUrl!} target="_blank" rel="noopener noreferrer">
                    <FileSpreadsheet className="h-4 w-4" />
                    Open registry sheet
                    <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                  </a>
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={viewLang === "original" ? "default" : "outline"}
                onClick={() => setViewLang("original")}
              >
                Original ({result.detected_language})
              </Button>
              {translationNames.map((name) => (
                <Button
                  key={name}
                  size="sm"
                  variant={viewLang === name ? "default" : "outline"}
                  onClick={() => setViewLang(name)}
                >
                  {name}
                </Button>
              ))}
            </div>

            <Textarea
              readOnly
              value={displayText}
              className="min-h-[280px] rounded-xl border-border/60 bg-surface-muted font-mono text-sm backdrop-blur-sm lg:min-h-[360px]"
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}