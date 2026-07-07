"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { nowTime, todayDate } from "@/lib/utils";
import { ExternalLink, Loader2 } from "lucide-react";

interface GoogleDocsSectionProps {
  connected: boolean;
  transcript: string;
  source: string;
  language: string;
  onStepChange: (step: "save") => void;
}

export function GoogleDocsSection({
  connected,
  transcript,
  source,
  language,
  onStepChange,
}: GoogleDocsSectionProps) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayDate());
  const [time, setTime] = useState(nowTime());
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [sheetLogged, setSheetLogged] = useState(false);
  const [sheetWarning, setSheetWarning] = useState<string | null>(null);

  if (!connected) return null;

  const handleSave = async () => {
    if (!title.trim()) {
      toast({ title: "Title required", variant: "destructive" });
      return;
    }
    if (!transcript.trim()) {
      toast({ title: "No transcript", description: "Generate a transcript first", variant: "destructive" });
      return;
    }

    setLoading(true);
    onStepChange("save");
    try {
      const result = await api.createDoc({
        title: title.trim(),
        transcript,
        date,
        time,
        source_video: source,
        language,
        notes: notes || undefined,
        log_to_sheet: true,
      });
      setDocUrl(result.doc_url);
      setSheetLogged(result.sheet_logged);
      setSheetWarning(result.sheet_warning ?? null);
      toast({
        title: "Google Doc created",
        description: result.sheet_logged ? "Logged to registry sheet" : result.sheet_warning || "Doc saved",
      });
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

  return (
    <Card id="google-docs-section">
      <CardHeader>
        <CardTitle>Save to Google Docs</CardTitle>
        <CardDescription>Create a formatted Google Doc and log metadata to the registry sheet.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="doc-title">Document title *</Label>
            <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lecture transcript — Module 1" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="doc-date">Date</Label>
            <Input id="doc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="doc-time">Time</Label>
            <Input id="doc-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="doc-notes">Notes (optional)</Label>
            <Textarea id="doc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </div>

        <Button onClick={handleSave} disabled={loading || !transcript}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Create Google Doc & Log to Sheet
        </Button>

        {docUrl && (
          <div className="rounded-lg border border-emerald-800/50 bg-emerald-950/20 p-4 space-y-2">
            <a
              href={docUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-emerald-400 hover:underline"
            >
              Open Google Doc <ExternalLink className="h-4 w-4" />
            </a>
            {sheetLogged && (
              <p className="text-sm text-emerald-300">Row appended to Google Sheet registry.</p>
            )}
            {sheetWarning && <p className="text-sm text-amber-400">{sheetWarning}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
