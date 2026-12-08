import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isSalesMember } from "@/lib/adminDashboard";
import {
  AlertTriangle,
  CalendarRange, FolderOpen, Loader2,
  MessageSquare,
  Save,
  Send
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAllProfiles } from "@/hooks/useAdmin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  EMPTY_PROJECT_OVERVIEW_META,
  MANAGER_OPTIONS,
  MANUFACTURER_OPTIONS,
  OVERVIEW_CATEGORY_OPTIONS,
  PROJECT_OVERVIEW_NOTE_TITLE,
  PROJECT_OVERVIEW_NOTE_TYPE,
  SALES_PERSON_OPTIONS,
  SOCIAL_MEDIA_STATUS_OPTIONS,
  extractManagerName,
  serializeProjectOverviewMeta,
  toClickableUrl,
  toInputDateValue,
  type ProjectOverviewMeta,
} from "@/lib/projectOverview";
import type { Project, ProjectNote, ProjectTask } from "@/lib/projectTasks";

interface StageOption {
  value: string;
  label: string;
}

interface StatusOption {
  value: string;
  label: string;
}

interface PaymentSummary {
  totalClient: number;
  received: number;
  pending: number;
  grossProfit: number;
}

interface ProjectDetailOverviewProps {
  project: Project;
  overviewMeta: ProjectOverviewMeta | null;
  overviewNoteId: string | null;
  lastNote: ProjectNote | null;
  notesHistory?: ProjectNote[];
  fallbackDriveLink?: string;
  projectTasks: ProjectTask[];
  tasksLoading: boolean;
  paymentSummary: PaymentSummary;
  stages: StageOption[];
  statuses: StatusOption[];
  hasOnboardingEmailSent: boolean;
  userEmail: string | null;
  formatCurrency: (amount: number) => string;
  normalizeStatus: (status: string | null | undefined) => string;
  getStatusLabel: (status: string) => string;
  getStageLabel: (stage: string) => string;
  onProjectUpdated: (updated: Project) => void;
  onStageSync: (stageValue: string) => Promise<void>;
  onRefresh: () => void;
  onRefreshNotes: () => void;
  onAddTask: () => void;
  onOpenNotesTab?: () => void;
  onSendOnboardingEmail: () => Promise<void>;
}

export function ProjectDetailOverview({
  project,
  overviewMeta,
  overviewNoteId,
  lastNote,
  notesHistory = [],
  fallbackDriveLink = "",
  projectTasks,
  tasksLoading,
  paymentSummary,
  stages,
  statuses,
  hasOnboardingEmailSent,
  userEmail,
  formatCurrency,
  normalizeStatus,
  getStatusLabel,
  getStageLabel,
  onProjectUpdated,
  onStageSync,
  onRefresh,
  onRefreshNotes,
  onAddTask,
  onOpenNotesTab,
  onSendOnboardingEmail,
}: ProjectDetailOverviewProps) {
  const [saving, setSaving] = useState(false);
  const [postingActivity, setPostingActivity] = useState(false);
  const [activityDraft, setActivityDraft] = useState("");
  const [modalCommentDraft, setModalCommentDraft] = useState("");
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const { data: allProfiles = [] } = useAllProfiles();
  const { data: profileDepartments = [] } = useQuery({
    queryKey: ["overview-non-sales-managers"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, display_name, email, department, job_title, employee_status");
      return (data ?? []) as {
        user_id: string;
        display_name: string | null;
        email: string | null;
        department: string | null;
        job_title: string | null;
        employee_status: string | null;
      }[];
    },
  });

  const managerOptions = useMemo(() => {
    const byName = new Map<string, { name: string; email?: string; userId?: string }>();
    for (const p of profileDepartments) {
      if ((p.employee_status || "").toLowerCase() === "inactive") continue;
      if (isSalesMember({ department: p.department, jobTitle: p.job_title })) continue;
      const name = (p.display_name || p.email || "").trim();
      if (!name) continue;
      byName.set(name.toLowerCase(), {
        name,
        email: p.email || undefined,
        userId: p.user_id || undefined,
      });
    }
    for (const m of MANAGER_OPTIONS) {
      if (!byName.has(m.toLowerCase())) {
        byName.set(m.toLowerCase(), { name: m });
      }
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [profileDepartments]);

  // Form state following the exact 16-column sheet hierarchy + essential project details
  const [clientName, setClientName] = useState(project.name || "");
  const [brandName, setBrandName] = useState(project.brand_name || "");
  const [salesPerson, setSalesPerson] = useState(overviewMeta?.sales_person || "");
  const [gstNo, setGstNo] = useState(overviewMeta?.gst_no || "");
  const [manager, setManager] = useState(extractManagerName(project.project_manager));
  const [lastActivityDate, setLastActivityDate] = useState(
    toInputDateValue(overviewMeta?.last_activity_date || lastNote?.updated_at || lastNote?.created_at || project.updated_at)
  );
  const [lastActivity, setLastActivity] = useState(
    overviewMeta?.last_activity ||
      (lastNote && !(lastNote.content || "").trim().startsWith("{")
        ? (lastNote.content || "").replace(/\n\[image\].*$/s, "").trim()
        : "")
  );
  const [lastActivityUrgent, setLastActivityUrgent] = useState(Boolean(overviewMeta?.last_activity_urgent));
  const [mobNumber, setMobNumber] = useState(project.client_phone || "");
  const [emailAddress, setEmailAddress] = useState(project.client_email || "");
  const [clientAddress, setClientAddress] = useState(project.client_address || "");
  const [status, setStatus] = useState(normalizeStatus(project.status) || project.status || "active");
  const [category, setCategory] = useState(project.product_category || project.project_type || "");
  const [manufacturer, setManufacturer] = useState(overviewMeta?.manufacturer || "Not Decided");
  const [socialMediaStatus, setSocialMediaStatus] = useState(
    overviewMeta?.social_media_status || "Not activated yet"
  );
  const [socialMediaCalendarLink, setSocialMediaCalendarLink] = useState(
    overviewMeta?.social_media_calendar_link || ""
  );
  const [driveLink, setDriveLink] = useState(overviewMeta?.drive_link || fallbackDriveLink || "");
  const [currentStage, setCurrentStage] = useState(project.current_stage || "brand_identity");
  const [productsToLaunch, setProductsToLaunch] = useState(
    project.products_to_launch != null ? String(project.products_to_launch) : ""
  );
  const [projectDescription, setProjectDescription] = useState(project.product_category_note || "");

  useEffect(() => {
    setClientName(project.name || "");
    setBrandName(project.brand_name || "");
    setSalesPerson(overviewMeta?.sales_person || "");
    setGstNo(overviewMeta?.gst_no || "");
    setManager(extractManagerName(project.project_manager));
    setLastActivityDate(
      toInputDateValue(overviewMeta?.last_activity_date || lastNote?.updated_at || lastNote?.created_at || project.updated_at)
    );
    setLastActivity(
      overviewMeta?.last_activity ||
        (lastNote && !(lastNote.content || "").trim().startsWith("{")
          ? (lastNote.content || "").replace(/\n\[image\].*$/s, "").trim()
          : "")
    );
    setLastActivityUrgent(Boolean(overviewMeta?.last_activity_urgent));
    setMobNumber(project.client_phone || "");
    setEmailAddress(project.client_email || "");
    setClientAddress(project.client_address || "");
    setStatus(normalizeStatus(project.status) || project.status || "active");
    setCategory(project.product_category || project.project_type || "");
    setManufacturer(overviewMeta?.manufacturer || "Not Decided");
    setSocialMediaStatus(overviewMeta?.social_media_status || "Not activated yet");
    setSocialMediaCalendarLink(overviewMeta?.social_media_calendar_link || "");
    setDriveLink(overviewMeta?.drive_link || fallbackDriveLink || "");
    setCurrentStage(project.current_stage || "brand_identity");
    setProductsToLaunch(project.products_to_launch != null ? String(project.products_to_launch) : "");
    setProjectDescription(project.product_category_note || "");
  }, [project, overviewMeta, lastNote, fallbackDriveLink, normalizeStatus]);

  const handleSaveOverview = async () => {
    if (!clientName.trim()) {
      toast.error("Client Name is required");
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const matchedManager = managerOptions.find(
        (m) => m.name.toLowerCase() === manager.trim().toLowerCase(),
      );
      const pmValue = !manager.trim()
        ? null
        : matchedManager?.email
          ? JSON.stringify({
              name: matchedManager.name,
              email: matchedManager.email,
              user_id: matchedManager.userId,
            })
          : manager.trim();
      const projectPatch = {
        name: clientName.trim(),
        brand_name: brandName.trim() || null,
        project_manager: pmValue,
        client_phone: mobNumber.trim() || null,
        client_email: emailAddress.trim() || null,
        client_address: clientAddress.trim() || null,
        status,
        product_category: category.trim() || null,
        current_stage: currentStage,
        products_to_launch: productsToLaunch ? Number(productsToLaunch) : null,
        product_category_note: projectDescription.trim() || null,
        updated_at: nowIso,
      };

      const { error: projectError } = await supabase
        .from("projects")
        .update(projectPatch)
        .eq("id", project.id);
      if (projectError) throw projectError;

      const trimmedDraft = activityDraft.trim();
      const nowDateOnly = nowIso.slice(0, 10);
      const effectiveActivity = trimmedDraft || lastActivity.trim();
      const effectiveActivityDate = trimmedDraft
        ? nowDateOnly
        : lastActivityDate || nowDateOnly;

      const metaPayload: ProjectOverviewMeta = {
        ...EMPTY_PROJECT_OVERVIEW_META,
        sales_person: salesPerson.trim(),
        gst_no: gstNo.trim(),
        last_activity_date: effectiveActivityDate,
        last_activity: effectiveActivity,
        last_activity_urgent: lastActivityUrgent,
        manufacturer: manufacturer.trim() || "Not Decided",
        social_media_status: socialMediaStatus || "Not activated yet",
        social_media_calendar_link: socialMediaCalendarLink.trim(),
        drive_link: driveLink.trim(),
      };

      const notePayload = {
        project_id: project.id,
        note_type: PROJECT_OVERVIEW_NOTE_TYPE,
        title: PROJECT_OVERVIEW_NOTE_TITLE,
        content: serializeProjectOverviewMeta(metaPayload),
        updated_at: nowIso,
      };

      if (overviewNoteId) {
        let { error } = await supabase
          .from("project_notes")
          .update(notePayload)
          .eq("id", overviewNoteId);
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase
            .from("project_notes")
            .update({ ...notePayload, note_type: "general" })
            .eq("id", overviewNoteId);
          error = retry.error;
        }
        if (error) throw error;
      } else {
        let { error } = await supabase.from("project_notes").insert({
          ...notePayload,
          created_by: userEmail,
          created_by_email: userEmail,
        });
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase.from("project_notes").insert({
            ...notePayload,
            note_type: "general",
            created_by: userEmail,
            created_by_email: userEmail,
          });
          error = retry.error;
        }
        if (error) throw error;
      }

      if (currentStage !== project.current_stage) {
        await onStageSync(currentStage);
      }

      if (trimmedDraft) {
        await supabase.from("project_notes").insert({
          project_id: project.id,
          note_type: "general",
          title: lastActivityUrgent ? "Urgent Work Activity" : "Work Activity",
          content: trimmedDraft,
          created_by: userEmail,
          created_by_email: userEmail,
        });
        setLastActivity(trimmedDraft);
        setLastActivityDate(nowDateOnly);
        setActivityDraft("");
      }

      onProjectUpdated({
        ...project,
        ...projectPatch,
      });
      onRefresh();
      onRefreshNotes();
      toast.success("Project overview saved");
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to save project overview"));
    } finally {
      setSaving(false);
    }
  };

  const postActivityUpdate = async (rawText: string, source: "activity" | "modal"): Promise<boolean> => {
    const text = rawText.trim();
    if (!text) {
      toast.error(source === "modal" ? "Please write a comment first" : "Please write an update first");
      return false;
    }
    setPostingActivity(true);
    try {
      const nowIso = new Date().toISOString();
      const nowDateOnly = nowIso.slice(0, 10);

      const nextMeta: ProjectOverviewMeta = {
        ...EMPTY_PROJECT_OVERVIEW_META,
        ...(overviewMeta || {}),
        sales_person: salesPerson.trim(),
        gst_no: gstNo.trim(),
        last_activity_date: nowDateOnly,
        last_activity: text,
        last_activity_urgent: lastActivityUrgent,
        manufacturer: manufacturer.trim() || "Not Decided",
        social_media_status: socialMediaStatus || "Not activated yet",
        social_media_calendar_link: socialMediaCalendarLink.trim(),
        drive_link: driveLink.trim(),
      };

      const overviewNotePayload = {
        project_id: project.id,
        note_type: PROJECT_OVERVIEW_NOTE_TYPE,
        title: PROJECT_OVERVIEW_NOTE_TITLE,
        content: serializeProjectOverviewMeta(nextMeta),
        updated_at: nowIso,
      };

      if (overviewNoteId) {
        let { error } = await supabase
          .from("project_notes")
          .update(overviewNotePayload)
          .eq("id", overviewNoteId);
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase
            .from("project_notes")
            .update({ ...overviewNotePayload, note_type: "general" })
            .eq("id", overviewNoteId);
          error = retry.error;
        }
        if (error) throw error;
      } else {
        let { error } = await supabase.from("project_notes").insert({
          ...overviewNotePayload,
          created_by: userEmail,
          created_by_email: userEmail,
        });
        if (error && String(error.message || "").toLowerCase().includes("note_type")) {
          const retry = await supabase.from("project_notes").insert({
            ...overviewNotePayload,
            note_type: "general",
            created_by: userEmail,
            created_by_email: userEmail,
          });
          error = retry.error;
        }
        if (error) throw error;
      }

      const { error: noteErr } = await supabase.from("project_notes").insert({
        project_id: project.id,
        note_type: "general",
        title: lastActivityUrgent ? "Urgent Work Activity" : "Work Activity",
        content: text,
        created_by: userEmail,
        created_by_email: userEmail,
      });
      if (noteErr) throw noteErr;

      setLastActivity(text);
      setLastActivityDate(nowDateOnly);
      if (source === "modal") setModalCommentDraft("");
      else setActivityDraft("");
      onRefresh();
      onRefreshNotes();
      toast.success(source === "modal" ? "Comment added" : "Activity saved");
      return true;
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to save activity"));
      return false;
    } finally {
      setPostingActivity(false);
    }
  };

  const handlePostActivity = () => postActivityUpdate(activityDraft, "activity");

  return (
    <div className="space-y-4">
      {/* 1. Client, Ownership, Contact, Status & Operations */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
              1. Client &amp; Ownership
            </CardTitle>
            <Button size="sm" onClick={handleSaveOverview} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Save Overview
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Client Name</Label>
            <Input value={clientName} onChange={(e) => setClientName(e.target.value)} className="h-9 text-sm" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Brand Name</Label>
            <Input
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. ZYNX India"
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sales Person</Label>
            <Input
              list="sales-person-options"
              value={salesPerson}
              onChange={(e) => setSalesPerson(e.target.value)}
              placeholder="Pushkal, Himanshi..."
              className="h-9 text-sm"
            />
            <datalist id="sales-person-options">
              {SALES_PERSON_OPTIONS.map((sp) => (
                <option key={sp} value={sp} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">GST No</Label>
            <Input
              value={gstNo}
              onChange={(e) => setGstNo(e.target.value.toUpperCase())}
              placeholder="e.g. 07AADCZ0699Q1ZE or NIL"
              className="h-9 text-sm font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Project Manager</Label>
            <Select
              value={manager.trim() || "__unassigned__"}
              onValueChange={(v) => setManager(v === "__unassigned__" ? "" : v)}
            >
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder="Select project manager..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__unassigned__">Unassigned</SelectItem>
                {manager.trim() &&
                  !managerOptions.some((m) => m.name.toLowerCase() === manager.trim().toLowerCase()) && (
                    <SelectItem value={manager.trim()}>{manager.trim()}</SelectItem>
                  )}
                {managerOptions.map((m) => (
                  <SelectItem key={m.name} value={m.name}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Mob Number</Label>
            <Input value={mobNumber} onChange={(e) => setMobNumber(e.target.value)} className="h-9 text-sm font-mono" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Email Address</Label>
            <Input value={emailAddress} onChange={(e) => setEmailAddress(e.target.value)} className="h-9 text-sm" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue>{getStatusLabel(status)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {statuses.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Category</Label>
            <Input
              list="overview-category-options"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Perfume, Skincare, Ayurveda..."
              className="h-9 text-sm"
            />
            <datalist id="overview-category-options">
              {OVERVIEW_CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Manufacturer</Label>
            <Input
              list="manufacturer-options"
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              placeholder="Skinkart, Trassally, Not Decided, OWN"
              className="h-9 text-sm"
            />
            <datalist id="manufacturer-options">
              {MANUFACTURER_OPTIONS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Social Media</Label>
            <Select value={socialMediaStatus} onValueChange={setSocialMediaStatus}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SOCIAL_MEDIA_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Current Stage</Label>
            <Select value={currentStage} onValueChange={setCurrentStage}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue>{getStageLabel(currentStage)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stages.map((st) => (
                  <SelectItem key={st.value} value={st.value}>
                    {st.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Products to Launch</Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={productsToLaunch}
              onChange={(e) => setProductsToLaunch(e.target.value)}
              placeholder="1 - 10"
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1 sm:col-span-1 lg:col-span-3">
            <Label className="text-xs">Client Address</Label>
            <Input
              value={clientAddress}
              onChange={(e) => setClientAddress(e.target.value)}
              placeholder="Full client address..."
              className="h-9 text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* 2. Work Activity (Auto-date text box) */}
      <Card className={lastActivityUrgent ? "border-red-400 bg-red-50/40" : "border-amber-300 bg-amber-50/40"}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                {lastActivityUrgent && <AlertTriangle className="h-4 w-4 text-red-600" />}
                2. Work Activity
                {lastActivityDate && (
                  <span className="text-xs font-normal text-muted-foreground">
                    (Auto Date: {format(new Date(lastActivityDate), "dd MMM yyyy")})
                  </span>
                )}
              </CardTitle>
              {lastActivity && (
                <p className="text-xs text-muted-foreground mt-1 line-clamp-1">
                  Latest: <span className="font-medium text-foreground">{lastActivity}</span>
                </p>
              )}
            </div>
            {onOpenNotesTab && (
              <div className="flex items-center gap-3">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onOpenNotesTab}>
                  All Notes
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={activityDraft}
            onChange={(e) => setActivityDraft(e.target.value)}
            placeholder="Write client update, call summary, or next action here (date auto-saves)..."
            className={`min-h-[72px] text-sm ${
              lastActivityUrgent
                ? "bg-red-600 text-white placeholder:text-red-100 border-red-700"
                : "bg-background"
            }`}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={() => void handlePostActivity()}
              disabled={postingActivity || !activityDraft.trim()}
            >
              {postingActivity ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Save Update
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 3. Links & Scope */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            3. Links &amp; Scope
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Social media calendar link</Label>
            <div className="flex gap-2">
              <Input
                value={socialMediaCalendarLink}
                onChange={(e) => setSocialMediaCalendarLink(e.target.value)}
                placeholder="https://..."
                className="h-9 text-sm"
              />
              {socialMediaCalendarLink.trim() && (
                <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                  <a href={toClickableUrl(socialMediaCalendarLink)} target="_blank" rel="noopener noreferrer">
                    <CalendarRange className="h-4 w-4" />
                  </a>
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Drive Link</Label>
            <div className="flex gap-2">
              <Input
                value={driveLink}
                onChange={(e) => setDriveLink(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="h-9 text-sm"
              />
              {driveLink.trim() && (
                <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" asChild>
                  <a href={toClickableUrl(driveLink)} target="_blank" rel="noopener noreferrer">
                    <FolderOpen className="h-4 w-4" />
                  </a>
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1 md:col-span-2">
            <Label className="text-xs">Project Scope / Description</Label>
            <Textarea
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              placeholder="Scope of work, product details, or special instructions..."
              className="min-h-[60px] text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* Floating Comment & View History Button */}
      <Button
        type="button"
        onClick={() => setHistoryModalOpen(true)}
        className="fixed bottom-6 right-6 z-40 rounded-full shadow-lg px-4 h-11 gap-2"
      >
        <MessageSquare className="h-4 w-4" />
        <span>Comment &amp; View History</span>
        {notesHistory.length > 0 && (
          <Badge variant="secondary" className="ml-0.5 text-[11px] px-1.5 py-0 rounded-full">
            {notesHistory.length}
          </Badge>
        )}
      </Button>

      {/* Full-Page Conversation & Notes History Dialog */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-5xl w-[95vw] h-[88vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <MessageSquare className="h-5 w-5 text-primary" />
              {project.name} — Work Activity &amp; Comment History ({notesHistory.length})
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            {notesHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-12">
                No conversation or notes history recorded for this project yet.
              </p>
            ) : (
              notesHistory.map((note) => {
                const rawText = (note.content || "").replace(/\n\[image\].*$/s, "").trim();
                const displayText = rawText.startsWith("{")
                  ? note.title || "Structured Note"
                  : rawText || note.title || "Note";
                const when = note.updated_at || note.created_at;
                const rawAuthor = note.created_by_email || note.created_by || "";
                const matchedProfile = rawAuthor
                  ? allProfiles.find(
                      (p) =>
                        p.email?.toLowerCase() === rawAuthor.toLowerCase() ||
                        p.user_id === rawAuthor
                    )
                  : undefined;
                const authorLabel = matchedProfile?.display_name?.trim()
                  ? matchedProfile.email &&
                    matchedProfile.display_name.trim().toLowerCase() !==
                      matchedProfile.email.toLowerCase()
                    ? `${matchedProfile.display_name.trim()} (${matchedProfile.email})`
                    : matchedProfile.display_name.trim()
                  : rawAuthor;
                return (
                  <div
                    key={note.id}
                    className="rounded-xl border bg-card p-4 shadow-sm space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-xs font-semibold text-primary">
                        {note.title || "Note"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {when ? format(new Date(when), "dd MMM yyyy, hh:mm a") : ""}
                        {authorLabel ? ` • ${authorLabel}` : ""}
                      </span>
                    </div>
                    <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
                      {displayText}
                    </p>
                  </div>
                );
              })
            )}
          </div>
          <div className="border-t bg-muted/30 px-6 py-4 shrink-0">
            <div className="flex items-end gap-3">
              <div className="flex-1 space-y-1.5">
                <Label className="text-xs font-medium flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-primary" />
                  Add Comment
                </Label>
                <Textarea
                  value={modalCommentDraft}
                  onChange={(e) => setModalCommentDraft(e.target.value)}
                  placeholder="Write a comment or client update..."
                  className="min-h-[64px] text-sm bg-background"
                />
              </div>
              <Button
                type="button"
                onClick={() => postActivityUpdate(modalCommentDraft, "modal")}
                disabled={postingActivity || !modalCommentDraft.trim()}
                className="h-10 px-4 shrink-0"
              >
                {postingActivity ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                Add Comment
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

