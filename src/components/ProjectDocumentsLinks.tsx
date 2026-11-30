import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useState } from "react";
import { CalendarRange, ExternalLink, FolderOpen, Link2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EMPTY_PROJECT_OVERVIEW_META,
  PROJECT_OVERVIEW_NOTE_TITLE,
  PROJECT_OVERVIEW_NOTE_TYPE,
  serializeProjectOverviewMeta,
  toClickableUrl,
  type ProjectOverviewMeta,
} from "@/lib/projectOverview";

interface ProjectDocumentsLinksProps {
  projectId: string;
  overviewMeta: ProjectOverviewMeta | null;
  overviewNoteId: string | null;
  fallbackDriveLink?: string;
  userEmail: string | null;
  onSaved: () => void;
}

export function ProjectDocumentsLinks({
  projectId,
  overviewMeta,
  overviewNoteId,
  fallbackDriveLink = "",
  userEmail,
  onSaved,
}: ProjectDocumentsLinksProps) {
  const [driveLink, setDriveLink] = useState(overviewMeta?.drive_link || fallbackDriveLink || "");
  const [calendarLink, setCalendarLink] = useState(overviewMeta?.social_media_calendar_link || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDriveLink(overviewMeta?.drive_link || fallbackDriveLink || "");
    setCalendarLink(overviewMeta?.social_media_calendar_link || "");
  }, [overviewMeta, fallbackDriveLink, projectId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const nextMeta: ProjectOverviewMeta = {
        ...EMPTY_PROJECT_OVERVIEW_META,
        ...(overviewMeta || {}),
        drive_link: driveLink.trim(),
        social_media_calendar_link: calendarLink.trim(),
      };

      const payload = {
        project_id: projectId,
        note_type: PROJECT_OVERVIEW_NOTE_TYPE,
        title: PROJECT_OVERVIEW_NOTE_TITLE,
        content: serializeProjectOverviewMeta(nextMeta),
        updated_at: nowIso,
      };

      if (overviewNoteId) {
        let { error } = await supabase.from("project_notes").update(payload).eq("id", overviewNoteId);
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase
            .from("project_notes")
            .update({ ...payload, note_type: "general" })
            .eq("id", overviewNoteId);
          error = retry.error;
        }
        if (error) throw error;
      } else {
        let { error } = await supabase.from("project_notes").insert({
          ...payload,
          created_by: userEmail,
          created_by_email: userEmail,
        });
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase.from("project_notes").insert({
            ...payload,
            note_type: "general",
            created_by: userEmail,
            created_by_email: userEmail,
          });
          error = retry.error;
        }
        if (error) throw error;
      }

      onSaved();
      toast.success("Links saved");
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to save links"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Link2 className="h-5 w-5 text-primary" />
            Documents &amp; Links
          </CardTitle>
          <Button size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Save Links
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium flex items-center gap-1.5">
            <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
            Drive Link
          </Label>
          <div className="flex gap-2">
            <Input
              value={driveLink}
              onChange={(e) => setDriveLink(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="h-9 text-sm"
            />
            {driveLink.trim() && (
              <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                <a href={toClickableUrl(driveLink)} target="_blank" rel="noopener noreferrer" title="Open Drive">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium flex items-center gap-1.5">
            <CalendarRange className="h-3.5 w-3.5 text-muted-foreground" />
            Calendar Link
          </Label>
          <div className="flex gap-2">
            <Input
              value={calendarLink}
              onChange={(e) => setCalendarLink(e.target.value)}
              placeholder="https://..."
              className="h-9 text-sm"
            />
            {calendarLink.trim() && (
              <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                <a href={toClickableUrl(calendarLink)} target="_blank" rel="noopener noreferrer" title="Open Calendar">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

