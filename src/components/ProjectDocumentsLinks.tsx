import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useState } from "react";
import { CalendarRange, ExternalLink, Eye, EyeOff, FolderOpen, Globe, Instagram, KeyRound, Link2, Loader2, Plus, Save, Trash2 } from "lucide-react";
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
  type ProjectCustomLink,
  type ProjectOverviewMeta,
} from "@/lib/projectOverview";

function buildInitialCustomLinks(meta: ProjectOverviewMeta | null): ProjectCustomLink[] {
  if (Array.isArray(meta?.custom_links) && meta.custom_links.length > 0) {
    return meta.custom_links.map((item) => ({
      label: item?.label || "",
      value: item?.value || "",
    }));
  }
  const legacy: ProjectCustomLink[] = [];
  if (meta?.social_link_1_label || meta?.social_link_1_url) {
    legacy.push({ label: meta.social_link_1_label || "", value: meta.social_link_1_url || "" });
  }
  if (meta?.social_link_2_label || meta?.social_link_2_url) {
    legacy.push({ label: meta.social_link_2_label || "", value: meta.social_link_2_url || "" });
  }
  return legacy;
}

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
  const [websiteLink, setWebsiteLink] = useState(overviewMeta?.website_link || "");
  const [instagramId, setInstagramId] = useState(overviewMeta?.instagram_id || "");
  const [instagramPassword, setInstagramPassword] = useState(overviewMeta?.instagram_password || "");
  const [showInstagramPassword, setShowInstagramPassword] = useState(false);
  const [customLinks, setCustomLinks] = useState<ProjectCustomLink[]>(() =>
    buildInitialCustomLinks(overviewMeta),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDriveLink(overviewMeta?.drive_link || fallbackDriveLink || "");
    setCalendarLink(overviewMeta?.social_media_calendar_link || "");
    setWebsiteLink(overviewMeta?.website_link || "");
    setInstagramId(overviewMeta?.instagram_id || "");
    setInstagramPassword(overviewMeta?.instagram_password || "");
    setCustomLinks(buildInitialCustomLinks(overviewMeta));
  }, [overviewMeta, fallbackDriveLink, projectId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanedCustomLinks = customLinks
        .map((item) => ({ label: item.label.trim(), value: item.value.trim() }))
        .filter((item) => item.label !== "" || item.value !== "");

      const nextMeta: ProjectOverviewMeta = {
        ...EMPTY_PROJECT_OVERVIEW_META,
        ...(overviewMeta || {}),
        drive_link: driveLink.trim(),
        social_media_calendar_link: calendarLink.trim(),
        website_link: websiteLink.trim(),
        instagram_id: instagramId.trim(),
        instagram_password: instagramPassword,
        social_link_1_label: "",
        social_link_1_url: "",
        social_link_2_label: "",
        social_link_2_url: "",
        custom_links: cleanedCustomLinks,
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

        <div className="space-y-1.5 md:col-span-2">
          <Label className="text-xs font-medium flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
            Website Link
          </Label>
          <div className="flex gap-2">
            <Input
              value={websiteLink}
              onChange={(e) => setWebsiteLink(e.target.value)}
              placeholder="https://yourwebsite.com"
              className="h-9 text-sm"
            />
            {websiteLink.trim() && (
              <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                <a href={toClickableUrl(websiteLink)} target="_blank" rel="noopener noreferrer" title="Open Website">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium flex items-center gap-1.5">
            <Instagram className="h-3.5 w-3.5 text-muted-foreground" />
            Instagram ID / Username
          </Label>
          <Input
            value={instagramId}
            onChange={(e) => setInstagramId(e.target.value)}
            placeholder="@brandhandle or email"
            className="h-9 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
            Instagram Password
          </Label>
          <div className="relative flex gap-2">
            <Input
              type={showInstagramPassword ? "text" : "password"}
              value={instagramPassword}
              onChange={(e) => setInstagramPassword(e.target.value)}
              placeholder="Enter Instagram password"
              className="h-9 text-sm pr-9"
            />
            <button
              type="button"
              onClick={() => setShowInstagramPassword((v) => !v)}
              aria-label={showInstagramPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showInstagramPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-2.5 md:col-span-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-medium flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
              Custom Fields &amp; Social Links
            </Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setCustomLinks((prev) => [...prev, { label: "", value: "" }])}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Custom Field
            </Button>
          </div>

          {customLinks.length === 0 ? (
            <p className="text-xs text-muted-foreground rounded-lg border border-dashed p-3 text-center">
              No custom fields added yet. Click &quot;Add Custom Field&quot; to save any social link, credential, or resource.
            </p>
          ) : (
            <div className="space-y-2">
              {customLinks.map((item, idx) => {
                const looksLikeUrl = /^(https?:\/\/|www\.)/i.test(item.value.trim()) || /\.[a-z]{2,}/i.test(item.value.trim());
                return (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <Input
                      value={item.label}
                      onChange={(e) =>
                        setCustomLinks((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                        )
                      }
                      placeholder="Field Name (e.g. Facebook, YouTube)"
                      className="h-9 text-sm sm:col-span-4"
                    />
                    <div className="flex gap-2 sm:col-span-8">
                      <Input
                        value={item.value}
                        onChange={(e) =>
                          setCustomLinks((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row)),
                          )
                        }
                        placeholder="Link URL or value..."
                        className="h-9 text-sm"
                      />
                      {item.value.trim() && looksLikeUrl && (
                        <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                          <a
                            href={toClickableUrl(item.value)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={item.label || "Open link"}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Remove custom field"
                        className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          setCustomLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

