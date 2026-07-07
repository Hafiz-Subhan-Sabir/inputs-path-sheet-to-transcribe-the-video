"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LanguageCombobox } from "@/components/language-combobox";
import { LoadingSpinner } from "@/components/google-auth-banner";
import { ProgressBar } from "@/components/progress-bar";
import { toast } from "@/hooks/use-toast";
import { api, waitForJob } from "@/lib/api";
import { detectSourceClient } from "@/lib/detect-source";
import { LANGUAGES, TARGET_LANGUAGES } from "@/lib/languages";
import type { PipelineStep, PrefetchStatusResponse, SourceType, TranscribeResponse } from "@/lib/types";
import { countWords, formatDuration } from "@/lib/utils";
import { CheckCircle2, Copy, FileUp, Loader2, Zap } from "lucide-react";

interface VideoInputSectionProps {
  onStepChange: (step: PipelineStep) => void;
  onTranscriptReady: (data: {
    transcript: string;
    translatedText: string;
    language: string;
    duration: number;
    source: string;
    sourceType: SourceType;
  }) => void;
}

function prefetchLabel(status: PrefetchStatusResponse | null): string | null {
  if (!status) return null;
  if (status.ready) return "Audio ready — transcription will start immediately";
  if (status.status === "downloading") return "Preparing audio in background…";
  if (status.status === "failed") return status.error || "Background prepare failed (will retry on Generate)";
  return "Queued for background prepare…";
}

export function VideoInputSection({ onStepChange, onTranscriptReady }: VideoInputSectionProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [source, setSource] = useState("");
  const [sourceType, setSourceType] = useState<SourceType | null>(null);
  const [detectionMessage, setDetectionMessage] = useState<string | null>(null);
  const [typeOverride, setTypeOverride] = useState<SourceType | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const [targetLanguage, setTargetLanguage] = useState("none");
  const [transcript, setTranscript] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [viewMode, setViewMode] = useState<"original" | "translated">("original");
  const [duration, setDuration] = useState(0);
  const [detectedLanguage, setDetectedLanguage] = useState("");
  const [statusStep, setStatusStep] = useState("");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [preview, setPreview] = useState<{ title: string; thumbnail: string; duration: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [prefetch, setPrefetch] = useState<PrefetchStatusResponse | null>(null);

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
          if (status.ready || status.status === "failed") {
            stopPrefetchPoll();
          }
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
        if (!status.ready && status.status !== "failed") {
          pollPrefetch(status.cache_id);
        }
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

  const runDetection = useCallback(
    (value: string) => {
      const result = detectSourceClient(value);
      if (result.valid && result.type) {
        setSourceType(typeOverride ?? result.type);
        setDetectionMessage(null);
        if ((typeOverride ?? result.type) === "online") {
          if (debounceRef.current) clearTimeout(debounceRef.current);
          debounceRef.current = setTimeout(() => fetchPreview(result.normalized), 600);
        } else {
          setPreview(null);
          setPrefetch(null);
          stopPrefetchPoll();
        }
      } else {
        setSourceType(typeOverride);
        setDetectionMessage(result.message ?? null);
        setPreview(null);
        setPrefetch(null);
        stopPrefetchPoll();
      }
      return result;
    },
    [typeOverride, fetchPreview, stopPrefetchPoll]
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      stopPrefetchPoll();
    };
  }, [stopPrefetchPoll]);

  const handleSourceChange = (value: string) => {
    setSource(value);
    setPrefetch(null);
    if (value.trim()) runDetection(value);
    else {
      setSourceType(null);
      setDetectionMessage(null);
      setPreview(null);
      stopPrefetchPoll();
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await api.uploadFile(file);
      setUploadId(uploaded.upload_id);
      setSource(uploaded.filename);
      setSourceType("local");
      setDetectionMessage(null);
      setPrefetch(null);
      stopPrefetchPoll();
      toast({ title: "File uploaded", description: uploaded.filename });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const effectiveType = typeOverride ?? sourceType;

  const applyTranscriptResult = (
    r: { transcript: string; language: string; duration: number },
    normalizedSource: string,
    finalType: SourceType
  ) => {
    setTranscript(r.transcript);
    setDuration(r.duration);
    setDetectedLanguage(r.language);
    onTranscriptReady({
      transcript: r.transcript,
      translatedText: "",
      language: r.language,
      duration: r.duration,
      source: normalizedSource,
      sourceType: finalType,
    });
    toast({ title: "Transcript ready", description: `Detected language: ${r.language}` });
  };

  const handleGenerate = async () => {
    if (!source.trim() || !effectiveType) {
      toast({ title: "Invalid input", description: "Enter a valid video path or URL", variant: "destructive" });
      return;
    }

    setLoading(true);
    setProgress(0.05);
    onStepChange("transcript");
    setStatusStep("Validating input");

    try {
      const detection = await api.detectSource(source);
      if (!detection.valid || !detection.type) {
        throw new Error(detection.message || "Invalid source");
      }

      const finalType = typeOverride ?? detection.type;
      const language = sourceLanguage === "auto" ? undefined : sourceLanguage;
      const payload = {
        source: detection.normalized,
        type: finalType,
        language,
        upload_id: uploadId ?? undefined,
        prefetch_cache_id:
          finalType === "online" && prefetch?.cache_id ? prefetch.cache_id : undefined,
      };

      const useSync = !preview?.duration || preview.duration <= 1800;

      if (useSync) {
        if (prefetch?.ready) {
          setStatusStep("Transcribing (audio already prepared)…");
          setProgress(0.4);
        } else if (prefetch?.status === "downloading") {
          setStatusStep("Finishing background download, then transcribing…");
          setProgress(0.2);
        } else {
          setStatusStep("Downloading and transcribing…");
          setProgress(0.15);
        }

        const r = await api.transcribeSync(payload);
        setProgress(1);
        if (!r.transcript?.trim()) {
          throw new Error("Transcription finished without text");
        }
        applyTranscriptResult(r, detection.normalized, finalType);
      } else {
        setStatusStep("Starting transcription job…");
        const start = await api.transcribe(payload);
        if (!start.job_id) {
          throw new Error("Backend did not return a job ID");
        }

        const finalStatus = await waitForJob(start.job_id, (status) => {
          setStatusStep(status.step || "Transcribing");
          setProgress(Math.max(0.1, status.progress || 0));
        });

        if (!finalStatus.result?.transcript?.trim()) {
          throw new Error("Transcription finished without a result");
        }

        applyTranscriptResult(finalStatus.result as TranscribeResponse, detection.normalized, finalType);
      }
    } catch (err) {
      toast({
        title: "Transcription failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
      onStepChange("input");
    } finally {
      setLoading(false);
      setStatusStep("");
      setProgress(0);
    }
  };

  const handleTranslate = async () => {
    if (!transcript || targetLanguage === "none") return;
    setTranslating(true);
    onStepChange("translate");
    try {
      const result = await api.translate({
        text: transcript,
        target_language: targetLanguage,
        source_language: detectedLanguage || undefined,
      });
      setTranslatedText(result.translated_text);
      setViewMode("translated");
      onTranscriptReady({
        transcript,
        translatedText: result.translated_text,
        language: targetLanguage,
        duration,
        source,
        sourceType: effectiveType!,
      });
      toast({ title: "Translation complete" });
    } catch (err) {
      toast({
        title: "Translation failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setTranslating(false);
    }
  };

  const displayText = viewMode === "translated" && translatedText ? translatedText : transcript;
  const prefetchHint = prefetchLabel(prefetch);
  const estMinutes = preview?.duration ? Math.max(1, Math.ceil(preview.duration / 60 / 3)) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Video Input & Transcription</CardTitle>
        <CardDescription>
          Paste a YouTube or video URL — we load a preview and prepare audio in the background so
          Generate is faster.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="source">Video source (local path or online URL)</Label>
          <div className="flex gap-2">
            <Input
              id="source"
              placeholder="C:\Videos\lecture.mp4 or https://youtube.com/watch?v=..."
              value={source}
              onChange={(e) => handleSourceChange(e.target.value)}
              onBlur={() => source.trim() && runDetection(source)}
            />
            <input ref={fileRef} type="file" className="hidden" accept="video/*,audio/*" onChange={handleFilePick} />
            <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp className="h-4 w-4" />
              Pick file
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveType === "local" && <Badge variant="local">Local file</Badge>}
            {effectiveType === "online" && <Badge variant="online">Online URL</Badge>}
            {prefetch?.ready && (
              <Badge variant="default" className="gap-1 bg-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                Audio ready
              </Badge>
            )}
            {prefetch?.status === "downloading" && (
              <Badge variant="secondary" className="gap-1">
                <Zap className="h-3 w-3" />
                Preparing in background
              </Badge>
            )}
            {detectionMessage && <Badge variant="warning">{detectionMessage}</Badge>}
          </div>

          {(previewLoading || preview) && (
            <div className="flex gap-4 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
              {preview?.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.thumbnail} alt="Video thumbnail" className="h-20 w-36 rounded object-cover" />
              )}
              <div className="flex-1 text-sm">
                {previewLoading && <p className="text-zinc-400">Loading video preview…</p>}
                {preview?.title && <p className="font-medium text-zinc-200">{preview.title}</p>}
                {preview?.duration ? (
                  <p className="text-zinc-500">
                    Duration: {formatDuration(preview.duration)}
                    {estMinutes ? ` · Est. ~${estMinutes} min to transcribe` : null}
                  </p>
                ) : null}
                {prefetchHint && (
                  <p
                    className={
                      prefetch?.ready ? "mt-1 text-emerald-400" : "mt-1 text-zinc-400"
                    }
                  >
                    {prefetchHint}
                  </p>
                )}
                {prefetch && prefetch.status === "downloading" && (
                  <ProgressBar value={prefetch.progress || 0.15} className="mt-2 max-w-xs" />
                )}
              </div>
            </div>
          )}

          {detectionMessage && (
            <div className="flex items-center gap-3 text-sm text-zinc-400">
              <span>Override type:</span>
              <Button
                size="sm"
                variant={typeOverride === "local" ? "default" : "outline"}
                onClick={() => {
                  setTypeOverride("local");
                  setSourceType("local");
                }}
              >
                Local file
              </Button>
              <Button
                size="sm"
                variant={typeOverride === "online" ? "default" : "outline"}
                onClick={() => {
                  setTypeOverride("online");
                  setSourceType("online");
                }}
              >
                Online URL
              </Button>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Source language</Label>
            <LanguageCombobox
              id="source-language"
              options={LANGUAGES}
              value={sourceLanguage}
              onChange={setSourceLanguage}
              placeholder="Search 200+ languages…"
            />
          </div>
          <div className="space-y-2">
            <Label>Target language (optional)</Label>
            <LanguageCombobox
              id="target-language"
              options={TARGET_LANGUAGES}
              value={targetLanguage}
              onChange={setTargetLanguage}
              placeholder="Search translation languages…"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button onClick={handleGenerate} disabled={loading || !effectiveType}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {prefetch?.ready ? "Generate Transcript (fast)" : "Generate Transcript"}
          </Button>
          <Button
            variant="secondary"
            onClick={handleTranslate}
            disabled={!transcript || translating || targetLanguage === "none"}
          >
            {translating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Translate Transcript
          </Button>
          {transcript && (
            <Button
              variant="outline"
              onClick={() => document.getElementById("google-docs-section")?.scrollIntoView({ behavior: "smooth" })}
            >
              Save to Google Docs
            </Button>
          )}
        </div>

        {loading && (
          <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
            <LoadingSpinner label={statusStep} />
            <ProgressBar value={progress} />
          </div>
        )}

        {transcript && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={viewMode === "original" ? "default" : "outline"}
                  onClick={() => setViewMode("original")}
                >
                  Original
                </Button>
                {translatedText && (
                  <Button
                    size="sm"
                    variant={viewMode === "translated" ? "default" : "outline"}
                    onClick={() => setViewMode("translated")}
                  >
                    Translated
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <span>{countWords(displayText)} words</span>
                {duration > 0 && <span>{formatDuration(duration)}</span>}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    navigator.clipboard.writeText(displayText);
                    toast({ title: "Copied to clipboard" });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </Button>
              </div>
            </div>
            <Textarea
              value={displayText}
              onChange={(e) =>
                viewMode === "translated" ? setTranslatedText(e.target.value) : setTranscript(e.target.value)
              }
              className="min-h-[280px] font-mono text-sm"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
