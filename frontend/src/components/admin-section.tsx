"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CyberFrame } from "@/components/cyber-frame";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { Lock, Loader2, Shield } from "lucide-react";

interface AdminSectionProps {
  onSaved?: () => void;
}

export function AdminSection({ onSaved }: AdminSectionProps) {
  const [configured, setConfigured] = useState(false);
  const [locked, setLocked] = useState(true);
  const [password, setPassword] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const [docsFolderId, setDocsFolderId] = useState("");
  const [loading, setLoading] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const loadStatus = async () => {
    try {
      const status = await api.adminConfigStatus();
      setConfigured(status.configured);
      setLocked(status.locked);
      if (!status.locked && status.sheet_url) {
        setSheetUrl(status.sheet_url);
        setDocsFolderId(status.docs_folder_id || "");
      }
    } catch {
      /* ignore on first load */
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleUnlock = async () => {
    setUnlocking(true);
    try {
      const result = await api.adminUnlock(password);
      if (!result.success) {
        toast({ title: "Unlock failed", description: result.message || "Invalid password", variant: "destructive" });
        return;
      }
      toast({ title: "Admin unlocked", description: "Session expires in 15 minutes." });
      setPassword("");
      await loadStatus();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Unlock failed",
        variant: "destructive",
      });
    } finally {
      setUnlocking(false);
    }
  };

  const handleSave = async () => {
    if (!sheetUrl.trim()) {
      toast({ title: "Sheet URL required", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await api.saveAdminConfig({
        sheet_url: sheetUrl.trim(),
        docs_folder_id: docsFolderId.trim() || undefined,
      });
      toast({ title: "Input sheet saved", description: "Settings locked automatically." });
      setSheetUrl("");
      setDocsFolderId("");
      await loadStatus();
      onSaved?.();
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLock = async () => {
    try {
      await api.adminLock();
      setLocked(true);
      setSheetUrl("");
      toast({ title: "Admin locked" });
      await loadStatus();
    } catch (err) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Failed", variant: "destructive" });
    }
  };

  return (
    <CyberFrame color="copper" interactive>
      <div className="space-y-4 p-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#b84dff]" />
            <h3 className="text-lg font-semibold text-[#b84dff]">Admin — Input Queue Sheet</h3>
          </div>
          <p className="text-sm text-muted-foreground">
            One-time Google Sheet URL with program queue. Can also be set via{" "}
            <code className="text-xs">INPUT_SHEET_URL</code> in backend <code className="text-xs">.env</code>.
          </p>
        </div>
        {locked ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="admin-password">
                <Lock className="mr-1 inline h-3.5 w-3.5" />
                Unlock admin settings
              </Label>
              <Input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
              />
            </div>
            {configured && (
              <div className="space-y-2">
                <Label>Input queue sheet URL</Label>
                <Input readOnly value="••••••••••" className="font-mono" />
              </div>
            )}
            <Button onClick={handleUnlock} disabled={unlocking || !password}>
              {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              Unlock
            </Button>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="sheet-url">Input queue Google Sheet URL *</Label>
              <Input
                id="sheet-url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
              />
              <p className="text-xs text-zinc-500">
                Columns: Program Title | Video Path | Status | Error
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="folder-id">Google Docs folder ID (optional)</Label>
              <Input
                id="folder-id"
                value={docsFolderId}
                onChange={(e) => setDocsFolderId(e.target.value)}
                placeholder="Drive folder for output doc"
              />
            </div>
            <div className="flex gap-3">
              <Button onClick={handleSave} disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save input sheet
              </Button>
              <Button variant="outline" onClick={handleLock}>
                Lock again
              </Button>
            </div>
          </>
        )}
      </div>
    </CyberFrame>
  );
}
