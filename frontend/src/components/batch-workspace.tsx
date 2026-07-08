"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/progress-bar";
import { CyberFrame, type CyberColor } from "@/components/cyber-frame";
import { toast } from "@/hooks/use-toast";
import { api, waitForJob } from "@/lib/api";
import { computeQueueStats, normalizeQueueStatus, rowBorderColor } from "@/lib/queue-stats";
import type { BatchConfigResponse, BatchJobResult, BatchQueueResponse, BatchRow, JobStatusResponse } from "@/lib/types";
import { normalizeProgress } from "@/lib/progress";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Zap,
} from "lucide-react";

interface BatchWorkspaceProps {
  connected: boolean;
  sheetConfigured: boolean;
  inputSheetUrl?: string | null;
  onStepChange: (step: "setup" | "queue" | "processing" | "done") => void;
}

type BadgeVariant = "default" | "secondary" | "warning" | "local" | "success" | "pending" | "activity";

function statusVariant(status: string): BadgeVariant {
  switch (normalizeQueueStatus(status)) {
    case "done":
      return "success";
    case "processing":
      return "secondary";
    case "failed":
      return "warning";
    case "pending":
      return "pending";
    default:
      return "local";
  }
}

function isActivityMessage(status: string, message?: string | null): boolean {
  if (normalizeQueueStatus(status) !== "processing" || !message) return false;
  return (
    message.includes("Transcribing") ||
    message.includes("Generating") ||
    message.includes("Saving") ||
    message.endsWith("…")
  );
}

function StatTile({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: CyberColor;
}) {
  return (
    <CyberFrame color={color} size="sm" className="cyber-stat h-full">
      <p className="stat-label text-[10px] font-semibold uppercase tracking-[0.16em]">{label}</p>
      <p className="stat-value mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </CyberFrame>
  );
}

export function BatchWorkspace({
  connected,
  sheetConfigured,
  inputSheetUrl,
  onStepChange,
}: BatchWorkspaceProps) {
  const [queue, setQueue] = useState<BatchQueueResponse | null>(null);
  const [config, setConfig] = useState<BatchConfigResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [running, setRunning] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusStep, setStatusStep] = useState("");
  const [progress, setProgress] = useState(0);
  const [batchResult, setBatchResult] = useState<BatchJobResult | null>(null);
  const userStoppedRef = useRef(false);
  const activeJobRef = useRef<string | null>(null);

  const loadQueueSilent = useCallback(async () => {
    if (!connected || !sheetConfigured) return null;
    try {
      const data = await api.batchQueue();
      setQueue(data);
      if (!running) {
        onStepChange(data.pending_count > 0 ? "queue" : data.total_count > 0 ? "done" : "queue");
      }
      return data;
    } catch {
      return null;
    }
  }, [connected, sheetConfigured, onStepChange, running]);

  const refreshQueue = useCallback(async () => {
    if (!connected || !sheetConfigured) return;
    setLoadingQueue(true);
    try {
      const [data, cfg] = await Promise.all([api.batchQueue(), api.batchConfig()]);
      setQueue(data);
      setConfig(cfg);
      if (!running) {
        onStepChange(data.pending_count > 0 ? "queue" : data.total_count > 0 ? "done" : "queue");
      }
    } catch (err) {
      toast({
        title: "Could not load queue",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoadingQueue(false);
    }
  }, [connected, sheetConfigured, onStepChange, running]);

  useEffect(() => {
    refreshQueue();
  }, [refreshQueue]);

  // Live sync — stats, status badges, and row border colors update without reload/reset
  useEffect(() => {
    if (!connected || !sheetConfigured) return;
    const id = window.setInterval(() => {
      void loadQueueSilent();
    }, 3000);
    return () => window.clearInterval(id);
  }, [connected, sheetConfigured, loadQueueSilent]);

  const stats = queue ? computeQueueStats(queue) : null;

  const handleRunBatch = async () => {
    if (!connected || !sheetConfigured) return;
    userStoppedRef.current = false;
    setRunning(true);
    setBatchResult(null);
    setProgress(0);
    setStatusStep("Starting batch…");
    onStepChange("processing");

    try {
      const start = await api.batchRun();
      activeJobRef.current = start.job_id;
      const workers = start.batch_workers ?? config?.batch_workers ?? 3;
      toast({
        title: "Batch started",
        description: `${start.pending_count} program(s) · ${workers} parallel workers`,
      });

      const finalStatus = await waitForJob(
        start.job_id,
        (status: JobStatusResponse) => {
          setStatusStep(status.step || "Processing…");
          setProgress(normalizeProgress(status.progress));
        },
        1500,
        6 * 60 * 60 * 1000
      );

      if (userStoppedRef.current) {
        onStepChange("queue");
        return;
      }

      setBatchResult((finalStatus.result as BatchJobResult | null | undefined) ?? null);
      onStepChange("done");
      await refreshQueue();

      const processed = finalStatus.result ? (finalStatus.result as BatchJobResult).processed : 0;
      const failed = finalStatus.result ? (finalStatus.result as BatchJobResult).failed : 0;
      toast({
        title: "Batch complete",
        description: `${processed} succeeded, ${failed} failed.`,
        variant: failed > 0 ? "destructive" : "default",
      });
    } catch (err) {
      if (userStoppedRef.current) {
        toast({ title: "Batch stopped", description: "Reset cleared the running batch." });
        onStepChange("queue");
        await refreshQueue();
        return;
      }
      toast({
        title: "Batch failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
      onStepChange("queue");
      await refreshQueue();
    } finally {
      activeJobRef.current = null;
      setRunning(false);
    }
  };

  const handleResetBatch = async () => {
    setResetting(true);
    userStoppedRef.current = true;
    try {
      const result = await api.batchReset();
      setRunning(false);
      setBatchResult(null);
      setProgress(0);
      setStatusStep("");
      await refreshQueue();
      toast({
        title: "Batch reset",
        description: result.sheet_rows_reset
          ? `Stopped batch. ${result.sheet_rows_reset} row(s) moved processing → pending.`
          : result.cleared_lock
            ? "Cleared batch lock. You can process again."
            : "Nothing to reset — batch was not running.",
      });
      onStepChange("queue");
    } catch (err) {
      toast({
        title: "Reset failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setResetting(false);
    }
  };

  const outputDocUrl = queue?.output_doc_url ?? batchResult?.output_doc_url;
  const canRun = connected && sheetConfigured && (queue?.pending_count ?? 0) > 0 && !running && !resetting;
  const workers = config?.batch_workers ?? 3;
  const provider = config?.description_provider ?? "AI";

  return (
    <div className="space-y-6">
      <CyberFrame color="orange" interactive>
        <div className="space-y-5 p-6">
          <div className="space-y-1.5">
            <h3 className="flex items-center gap-2 text-lg font-semibold sm:text-xl">
              <FileSpreadsheet className="h-5 w-5 text-[#00c8ff] drop-shadow-[0_0_6px_rgba(0,200,255,0.35)]" />
              <span className="bg-gradient-to-r from-[#00c8ff] via-[#ff2bd6] to-[#00ff88] bg-clip-text text-transparent">
                Input Queue
              </span>
            </h3>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Live sync from your Google Sheet. Each row is transcribed, sent to {provider}, and appended to the
              shared output doc — up to {workers} programs in parallel.
            </p>
          </div>
          {!connected && (
            <p className="text-sm text-muted-foreground">Connect Google to load the input sheet and output doc.</p>
          )}
          {connected && !sheetConfigured && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-200">
              Configure the input sheet URL in Admin settings or set <code className="text-xs">INPUT_SHEET_URL</code> in
              backend <code className="text-xs">.env</code>.
            </p>
          )}

          {stats && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <StatTile label="Pending" value={stats.pending} color="gold" />
              <StatTile label="Processing" value={stats.processing} color="orange" />
              <StatTile label="Done" value={stats.done} color="green" />
              <StatTile label="Failed" value={stats.failed} color="red" />
              <StatTile label="Total" value={stats.total} color="purple" />
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="border-cyan-500/30 bg-cyan-500/5 hover:border-cyan-400/50 hover:bg-cyan-500/10"
              onClick={refreshQueue}
              disabled={!connected || !sheetConfigured || loadingQueue || running}
            >
              {loadingQueue ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Refresh
            </Button>
            {inputSheetUrl && (
              <Button variant="outline" className="border-fuchsia-500/25 hover:border-fuchsia-400/45" asChild>
                <a href={inputSheetUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  Input sheet
                </a>
              </Button>
            )}
            {outputDocUrl && (
              <Button variant="outline" className="border-emerald-500/25 hover:border-emerald-400/45" asChild>
                <a href={outputDocUrl} target="_blank" rel="noopener noreferrer">
                  <FileText className="h-4 w-4" />
                  Output doc
                </a>
              </Button>
            )}
            <Button
              onClick={handleRunBatch}
              disabled={!canRun}
              className="cyber-btn bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-emerald-500 hover:from-cyan-400 hover:via-fuchsia-400 hover:to-emerald-400"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Process pending
            </Button>
            <Button
              variant="outline"
              onClick={handleResetBatch}
              disabled={!connected || !sheetConfigured || resetting}
              className="border-rose-500/30 text-rose-600 hover:border-rose-400/50 hover:bg-rose-500/10 dark:text-rose-300"
            >
              {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Reset batch
            </Button>
          </div>

          {config && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <CyberFrame color="orange" size="sm" className="cyber-chip">
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="h-3 w-3" />
                  {workers} workers
                </span>
              </CyberFrame>
              <CyberFrame color="pink" size="sm" className="cyber-chip">
                <span className="inline-flex items-center gap-1.5">
                  <Zap className="h-3 w-3" />
                  {provider} descriptions
                </span>
              </CyberFrame>
              <CyberFrame color="copper" size="sm" className="cyber-chip">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00fff5]" />
                  Live sync · every 3s
                </span>
              </CyberFrame>
            </div>
          )}

          {running && (
            <CyberFrame color="cyan" size="sm">
              <div className="space-y-2 p-4 animate-border-glow">
                <p className="text-sm font-medium text-[#00fff5]">{statusStep}</p>
                <ProgressBar value={progress} />
                <p className="text-xs text-muted-foreground">
                  Sheet status &amp; activity update every ~2s while batch runs.
                </p>
              </div>
            </CyberFrame>
          )}

          {batchResult && !running && (
            <CyberFrame color="green" size="sm">
              <div className="flex items-start gap-2 p-4 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#00ff88] drop-shadow-[0_0_5px_rgba(0,255,136,0.3)]" />
                <div>
                  <p className="font-medium text-[#00ff88]">Last batch finished</p>
                  <p className="text-muted-foreground">
                    {batchResult.processed} processed · {batchResult.failed} failed
                    {batchResult.workers ? ` · ${batchResult.workers} workers` : ""}
                  </p>
                </div>
              </div>
            </CyberFrame>
          )}
        </div>
      </CyberFrame>

      {queue && queue.rows.length > 0 && (
        <CyberFrame color="copper" interactive>
          <div className="space-y-4 p-6">
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <span className="bg-gradient-to-r from-[#ff2bd6] to-[#00c8ff] bg-clip-text text-transparent">
                Queue rows
              </span>
              {running && <Loader2 className="h-4 w-4 animate-spin text-[#ff2bd6]" />}
            </h3>

            <div className="space-y-3">
              {queue.rows.map((row: BatchRow, index: number) => {
                const rowStatus = normalizeQueueStatus(row.status);
                const activity = isActivityMessage(row.status, row.error);
                const rowColor = rowBorderColor(row.status, index);
                return (
                  <CyberFrame
                    key={row.row_index}
                    color={rowColor}
                    size="sm"
                    className={`cyber-row-card transition-all duration-500 ${rowStatus === "processing" ? "cyber-row-card--processing" : ""}`}
                  >
                    <div className="grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-center">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-muted-foreground">#{row.row_index}</span>
                        <Badge variant={statusVariant(row.status)}>{rowStatus}</Badge>
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium">{row.program_title || "—"}</p>
                        <p className="truncate font-mono text-xs text-muted-foreground">{row.video_path || "—"}</p>
                      </div>
                      <div className="min-w-0 sm:max-w-[280px] sm:text-right">
                        {row.error ? (
                          activity ? (
                            <Badge variant="activity" className="max-w-full truncate">
                              {row.error}
                            </Badge>
                          ) : (
                            <span className="inline-flex items-start gap-1 text-xs text-rose-500 dark:text-rose-300 sm:justify-end">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{row.error}</span>
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </div>
                  </CyberFrame>
                );
              })}
            </div>
          </div>
        </CyberFrame>
      )}
    </div>
  );
}
