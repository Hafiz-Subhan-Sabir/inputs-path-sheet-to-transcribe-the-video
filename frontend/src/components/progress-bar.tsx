"use client";

import { cn } from "@/lib/utils";
import type { PipelineStep } from "@/lib/types";

const PHASE_LABELS: Record<string, string> = {
  input: "Ready",
  transcript: "Transcribing",
  translate: "Translating",
  save: "Saving",
  done: "Complete",
};

interface ProgressBarProps {
  value: number;
  phase?: PipelineStep;
  stepLabel?: string;
  className?: string;
  indeterminate?: boolean;
}

export function ProgressBar({
  value,
  phase = "transcript",
  stepLabel,
  className,
  indeterminate = false,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const phaseLabel = PHASE_LABELS[phase] ?? "Processing";

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-500/90 dark:text-cyan-400/90">
            {phaseLabel}
          </p>
          {stepLabel && (
            <p className="text-sm font-medium text-foreground/90 transition-all duration-300">{stepLabel}</p>
          )}
        </div>
        <div className="text-right">
          <span
            className={cn(
              "font-mono text-3xl font-light tabular-nums tracking-tight text-foreground transition-all duration-500",
              indeterminate && "animate-pulse-glow"
            )}
          >
            {indeterminate ? "···" : `${pct}`}
          </span>
          {!indeterminate && <span className="ml-0.5 text-sm text-muted-foreground">%</span>}
        </div>
      </div>

      <div className="relative h-3 overflow-hidden rounded-full bg-surface-muted ring-1 ring-border/60">
        {indeterminate ? (
          <div
            className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-violet-500 shadow-glow-sm"
            style={{ animation: "slide-indeterminate 1.8s ease-in-out infinite" }}
          />
        ) : (
          <div
            className="relative h-full rounded-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-violet-500 shadow-glow-sm transition-[width] duration-700 ease-out"
            style={{ width: `${pct}%` }}
          >
            <div className="absolute inset-0 overflow-hidden rounded-full">
              <div className="animate-shimmer absolute inset-0 w-full bg-gradient-to-r from-transparent via-white/35 to-transparent" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
