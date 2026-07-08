"use client";

import { Button } from "@/components/ui/button";
import { CyberFrame } from "@/components/cyber-frame";
import { api } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { CheckCircle2, Loader2, LogOut, Mail, Shield } from "lucide-react";

interface GoogleAuthBannerProps {
  connected: boolean;
  email?: string | null;
  sheetReady?: boolean;
  sheetUrl?: string | null;
  onStatusChange: () => void;
}

export function GoogleAuthBanner({
  connected,
  email,
  sheetReady,
  sheetUrl,
  onStatusChange,
}: GoogleAuthBannerProps) {
  const handleConnect = () => {
    window.location.href = api.googleAuthUrl();
  };

  const handleDisconnect = async () => {
    try {
      await api.disconnectGoogle();
      toast({ title: "Disconnected", description: "Google account disconnected." });
      onStatusChange();
    } catch (e) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Failed to disconnect",
        variant: "destructive",
      });
    }
  };

  if (!connected) {
    return (
      <CyberFrame color="pink" interactive className="animate-scale-in">
        <div className="p-6">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#ffd000]/25 to-[#ff7a00]/20 ring-1 ring-[#ffd000]/50 shadow-[0_0_8px_rgba(255,208,0,0.18)]">
            <Shield className="h-5 w-5 text-[#ffd000]" />
          </div>
          <p className="font-medium text-foreground">Connect Google</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            One-time setup per Google account. Disconnect first to switch to a different Gmail — the app stores one
            account at a time.
          </p>
          <Button
            onClick={handleConnect}
            size="lg"
            className="mt-5 w-full bg-gradient-to-r from-amber-500 to-orange-500 transition-transform hover:scale-[1.02] hover:from-amber-400 hover:to-orange-400"
          >
            Connect Google Account
          </Button>
        </div>
      </CyberFrame>
    );
  }

  return (
    <CyberFrame color="blue" interactive className="animate-scale-in">
      <div className="p-6">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#00ff88]/25 to-[#00c8ff]/20 ring-1 ring-[#00ff88]/50 shadow-[0_0_8px_rgba(0,255,136,0.18)]">
          <Mail className="h-5 w-5 text-[#00ff88]" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Connected</p>
        <p className="mt-1 truncate text-sm font-medium text-foreground">{email}</p>
        {sheetReady && (
          <div className="mt-3 flex animate-fade-in items-center gap-2 text-xs text-[#00ff88]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Input sheet configured</span>
            {sheetUrl && (
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="truncate underline underline-offset-2 transition-colors hover:text-cyan-300"
              >
                Open
              </a>
            )}
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={handleDisconnect}
          className="mt-4 w-full transition-all hover:border-rose-500/40 hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" />
          Disconnect & switch account
        </Button>
      </div>
    </CyberFrame>
  );
}

export function LoadingSpinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-cyan-500" />
      {label}
    </div>
  );
}
