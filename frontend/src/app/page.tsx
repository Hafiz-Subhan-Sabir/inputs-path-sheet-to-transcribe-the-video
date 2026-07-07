"use client";

import { useCallback, useEffect, useState } from "react";
import { GoogleAuthBanner } from "@/components/google-auth-banner";
import { StepIndicator } from "@/components/step-indicator";
import { StudioWorkspace } from "@/components/studio-workspace";
import { ThemeToggle } from "@/components/theme-toggle";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import type { PipelineStep } from "@/lib/types";
import { Sparkles } from "lucide-react";

export default function Dashboard() {
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [sheetReady, setSheetReady] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<PipelineStep>("input");

  const refreshAuth = useCallback(async () => {
    try {
      const status = await api.authStatus();
      setConnected(status.connected);
      setEmail(status.email ?? null);
      setSheetReady(status.sheet_ready ?? false);
      setSheetUrl(status.sheet_url ?? null);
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
        description: "Your registry spreadsheet is ready. Paste a video URL to start.",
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

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 grid-overlay opacity-40" />
      <div className="pointer-events-none fixed -left-32 top-20 h-72 w-72 animate-float-orb rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="pointer-events-none fixed -right-24 bottom-20 h-80 w-80 animate-float-orb rounded-full bg-violet-500/10 blur-3xl animation-delay-300" />
      <div className="pointer-events-none fixed left-1/3 top-1/2 h-64 w-64 animate-float-orb rounded-full bg-emerald-500/8 blur-3xl animation-delay-500" />
      <div className="pointer-events-none fixed right-1/4 top-1/3 h-48 w-48 animate-float-orb rounded-full bg-rose-500/8 blur-3xl animation-delay-200" />

      <div className="relative mx-auto flex min-h-screen w-[90vw] max-w-[90vw] flex-col px-4 py-6 sm:px-6 lg:py-10">
        <header className="animate-fade-in-up mb-8 flex flex-wrap items-start justify-between gap-6 border-b border-border/60 pb-8">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/25 bg-cyan-500/5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-600 shadow-glow-sm backdrop-blur-sm dark:text-cyan-400">
              <Sparkles className="h-3 w-3 animate-pulse-glow" />
              AI Transcript Studio
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
              <span className="luxury-gradient-text">Video Transcript</span>
              <span className="text-foreground"> Studio</span>
            </h1>
            <p className="text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              Paste a link or upload a file. We transcribe with live progress, you pick languages to translate,
              then everything saves to Google Docs and your registry sheet.
            </p>
          </div>
          <ThemeToggle />
        </header>

        <div className="animate-fade-in-up animation-delay-100 mb-8">
          <StepIndicator current={currentStep} />
        </div>

        <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-8">
          <aside className="animate-fade-in-up animation-delay-200 space-y-6 lg:sticky lg:top-8 lg:self-start">
            <GoogleAuthBanner
              connected={connected}
              email={email}
              sheetReady={sheetReady}
              sheetUrl={sheetUrl}
              onStatusChange={refreshAuth}
            />
          </aside>

          <main className="animate-fade-in-up animation-delay-300 min-w-0">
            <StudioWorkspace
              connected={connected}
              sheetUrl={sheetUrl}
              onStepChange={setCurrentStep}
              onSheetUrl={setSheetUrl}
            />
          </main>
        </div>
      </div>
    </div>
  );
}
