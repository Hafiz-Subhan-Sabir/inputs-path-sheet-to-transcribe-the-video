"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminSection } from "@/components/admin-section";
import { BatchWorkspace } from "@/components/batch-workspace";
import { CYBER_COLORS, CyberFrame } from "@/components/cyber-frame";
import { GoogleAuthBanner } from "@/components/google-auth-banner";
import { ThemeToggle } from "@/components/theme-toggle";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { Sparkles } from "lucide-react";

type BatchStep = "setup" | "queue" | "processing" | "done";

const STEPS: { id: BatchStep; label: string }[] = [
  { id: "setup", label: "Setup" },
  { id: "queue", label: "Queue" },
  { id: "processing", label: "Processing" },
  { id: "done", label: "Done" },
];

export default function Dashboard() {
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [sheetConfigured, setSheetConfigured] = useState(false);
  const [inputSheetUrl, setInputSheetUrl] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<BatchStep>("setup");

  const refreshAuth = useCallback(async () => {
    try {
      const [status, batchCfg] = await Promise.all([api.authStatus(), api.batchConfig()]);
      setConnected(status.connected);
      setEmail(status.email ?? null);
      setSheetConfigured(batchCfg.input_sheet_configured);
      setInputSheetUrl(status.sheet_url ?? null);
      if (!batchCfg.input_sheet_configured || !status.connected) {
        setCurrentStep("setup");
      }
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth") === "success") {
      toast({
        title: "Google connected",
        description: "Configure your input queue sheet, then process pending rows.",
      });
      window.history.replaceState({}, "", "/");
      refreshAuth();
    } else if (params.get("auth") === "error") {
      toast({
        title: "Google login failed",
        description: decodeURIComponent(params.get("message") || "Try connecting again."),
        variant: "destructive",
      });
      window.history.replaceState({}, "", "/");
    }
  }, [refreshAuth]);

  const stepIndex = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 grid-overlay" aria-hidden />
      <div
        className="pointer-events-none fixed inset-0 opacity-0 dark:opacity-100"
        aria-hidden
        style={{
          background:
            "radial-gradient(600px circle at 15% 20%, rgba(34,211,238,0.08), transparent 50%), radial-gradient(500px circle at 85% 80%, rgba(192,132,252,0.07), transparent 50%)",
        }}
      />

      <div className="relative mx-auto flex min-h-screen w-[90vw] max-w-[90vw] flex-col px-4 py-6 sm:px-6 lg:py-10">
        <header className="animate-fade-in-up mb-8 flex flex-wrap items-start justify-between gap-6 border-b border-border/60 pb-8">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-gradient-to-r from-cyan-500/10 via-violet-500/10 to-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-600 shadow-glow-sm backdrop-blur-sm dark:border-cyan-400/30 dark:from-cyan-500/15 dark:via-fuchsia-500/10 dark:to-amber-500/10 dark:text-cyan-300">
              <Sparkles className="h-3 w-3 animate-pulse-glow" />
              The Syndicate
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
              <span className="luxury-gradient-text">Programs Description</span>
              <span className="text-foreground"> Generator</span>
            </h1>
            <p className="text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              Batch workflow: read programs from a Google Sheet queue, transcribe each video in parallel workers,
              generate descriptions with AI, and append them to one shared Google Doc — with live status sync.
            </p>
          </div>
          <ThemeToggle />
        </header>

        <div className="animate-fade-in-up animation-delay-100 mb-8 flex flex-wrap gap-2">
          {STEPS.map((step, i) => (
            <CyberFrame
              key={step.id}
              color={CYBER_COLORS[i]}
              size="sm"
              className={`cyber-chip ${i > stepIndex ? "opacity-45" : ""} ${
                step.id === "processing" && currentStep === "processing" ? "animate-pulse-glow" : ""
              }`}
            >
              {i + 1}. {step.label}
            </CyberFrame>
          ))}
        </div>

        <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-8">
          <aside className="animate-fade-in-up animation-delay-200 space-y-6 lg:sticky lg:top-8 lg:self-start">
            <GoogleAuthBanner
              connected={connected}
              email={email}
              sheetReady={sheetConfigured}
              sheetUrl={inputSheetUrl}
              onStatusChange={refreshAuth}
            />
            <AdminSection onSaved={refreshAuth} />
          </aside>

          <main className="animate-fade-in-up animation-delay-300 min-w-0">
            <BatchWorkspace
              connected={connected}
              sheetConfigured={sheetConfigured}
              inputSheetUrl={inputSheetUrl}
              onStepChange={setCurrentStep}
            />
          </main>
        </div>
      </div>
    </div>
  );
}
