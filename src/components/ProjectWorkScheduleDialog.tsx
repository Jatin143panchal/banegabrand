import { useEffect, useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, Clock, Loader2, PauseCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { crmToday } from "@/lib/followups";
import {
  getScheduleAlertStatus,
  ProjectWorkSchedule,
  validateWorkSchedule,
} from "@/lib/projectSchedule";
import {
  ProjectSummaryForSchedule,
  saveProjectWorkSchedule,
} from "@/lib/projectScheduleStore";

export interface ProjectWorkScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: {
    id?: string;
    name?: string;
    brand_name?: string | null;
  } | null;
  initialSchedule?: ProjectWorkSchedule | null;
  existingProjects?: ProjectSummaryForSchedule[];
  onSaved?: (schedule: ProjectWorkSchedule) => void;
}

const CUSTOM_PROJECT_VALUE = "__custom__";

function slugifyProjectName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return base || "project";
}

export function ProjectWorkScheduleDialog({
  open,
  onOpenChange,
  project,
  initialSchedule,
  existingProjects = [],
  onSaved,
}: ProjectWorkScheduleDialogProps) {
  const { user } = useAuth();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(CUSTOM_PROJECT_VALUE);
  const [customProjectName, setCustomProjectName] = useState("");
  const [customBrandName, setCustomBrandName] = useState("");
  const [workEnabled, setWorkEnabled] = useState(true);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isLockedProject = Boolean(project?.id);

  useEffect(() => {
    if (!open) return;

    const today = crmToday();
    const fallbackProjectId =
      project?.id ||
      initialSchedule?.projectId ||
      (existingProjects.length > 0 ? existingProjects[0].id : CUSTOM_PROJECT_VALUE);

    setSelectedProjectId(fallbackProjectId);
    setCustomProjectName(project?.name || initialSchedule?.projectName || "");
    setCustomBrandName(project?.brand_name || initialSchedule?.brandName || "");
    setWorkEnabled(initialSchedule ? initialSchedule.workEnabled : true);
    setStartDate(initialSchedule?.startDate || today);
    setEndDate(initialSchedule?.endDate || "");
    setNote(initialSchedule?.note || "");
    setErrorMsg(null);
  }, [open, project?.id, project?.name, project?.brand_name, initialSchedule, existingProjects]);

  const resolvedProject = (() => {
    if (project?.id) {
      return {
        id: project.id,
        name: project.name || initialSchedule?.projectName || "Project",
        brandName: project.brand_name ?? initialSchedule?.brandName ?? null,
      };
    }

    if (selectedProjectId !== CUSTOM_PROJECT_VALUE) {
      const matched = existingProjects.find((p) => p.id === selectedProjectId);
      if (matched) {
        return {
          id: matched.id,
          name: matched.name,
          brandName: matched.brand_name,
        };
      }
      if (initialSchedule?.projectId === selectedProjectId) {
        return {
          id: initialSchedule.projectId,
          name: initialSchedule.projectName,
          brandName: initialSchedule.brandName ?? null,
        };
      }
    }

    const trimmedName = customProjectName.trim();
    const customId =
      initialSchedule?.projectId && !existingProjects.some((p) => p.id === initialSchedule.projectId)
        ? initialSchedule.projectId
        : trimmedName
        ? `custom-${slugifyProjectName(trimmedName)}-${Date.now()}`
        : "";

    return {
      id: customId,
      name: trimmedName,
      brandName: customBrandName.trim() || null,
    };
  })();

  const previewStatus = getScheduleAlertStatus(
    {
      projectId: resolvedProject.id || "preview",
      projectName: resolvedProject.name || "Project",
      workEnabled,
      startDate,
      endDate,
      updatedAt: new Date().toISOString(),
    },
    crmToday()
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!resolvedProject.name) {
      setErrorMsg("Please select or enter a project name.");
      return;
    }

    const validationError = validateWorkSchedule({
      workEnabled,
      startDate,
      endDate,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const schedule: ProjectWorkSchedule = {
      projectId: resolvedProject.id || `custom-${slugifyProjectName(resolvedProject.name)}-${Date.now()}`,
      projectName: resolvedProject.name,
      brandName: resolvedProject.brandName,
      workEnabled,
      startDate,
      endDate,
      note: note.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: user?.email ?? null,
    };

    setSaving(true);
    try {
      await saveProjectWorkSchedule(schedule, {
        id: user?.id ?? null,
        email: user?.email ?? null,
      });

      toast.success(
        workEnabled
          ? `Work scheduled for "${schedule.projectName}" (${schedule.startDate} to ${schedule.endDate})`
          : `Work paused/disabled for "${schedule.projectName}"`
      );
      onSaved?.(schedule);
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save work schedule";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            Schedule Project Work
          </DialogTitle>
          <DialogDescription>
            Decide whether work should run on a project and set its start and end dates. Admin receives a pop-up alert when the end date arrives.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          {isLockedProject ? (
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="text-xs font-medium text-muted-foreground">Project</p>
              <p className="font-semibold text-sm">{resolvedProject.name}</p>
              {resolvedProject.brandName && (
                <p className="text-xs text-muted-foreground mt-0.5">{resolvedProject.brandName}</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {existingProjects.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="schedule-project-select">Select Project</Label>
                  <Select
                    value={selectedProjectId}
                    onValueChange={(value) => {
                      setSelectedProjectId(value);
                      setErrorMsg(null);
                    }}
                  >
                    <SelectTrigger id="schedule-project-select">
                      <SelectValue placeholder="Choose a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {existingProjects.map((proj) => (
                        <SelectItem key={proj.id} value={proj.id}>
                          {proj.name}
                          {proj.brand_name ? ` (${proj.brand_name})` : ""}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_PROJECT_VALUE}>+ Enter custom project name</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {(existingProjects.length === 0 || selectedProjectId === CUSTOM_PROJECT_VALUE) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="schedule-custom-name">
                      Project Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="schedule-custom-name"
                      value={customProjectName}
                      onChange={(e) => setCustomProjectName(e.target.value)}
                      placeholder="e.g., Summer Launch 2026"
                      disabled={Boolean(initialSchedule?.projectId && selectedProjectId !== CUSTOM_PROJECT_VALUE)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="schedule-custom-brand">Brand / Client (Optional)</Label>
                    <Input
                      id="schedule-custom-brand"
                      value={customBrandName}
                      onChange={(e) => setCustomBrandName(e.target.value)}
                      placeholder="e.g., BanegaBrand Client"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3.5 bg-card">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Label htmlFor="work-enabled-switch" className="text-sm font-semibold cursor-pointer">
                  Work on this project?
                </Label>
                {workEnabled ? (
                  <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Yes — Work Active
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    <PauseCircle className="h-3 w-3 mr-1" />
                    No — Hold / No Work
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Turn off if work should not run or has already been stopped.
              </p>
            </div>
            <Switch
              id="work-enabled-switch"
              checked={workEnabled}
              onCheckedChange={setWorkEnabled}
              aria-label="Work on this project"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="schedule-start-date">
                Start Date {workEnabled && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id="schedule-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setErrorMsg(null);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="schedule-end-date">
                End Date {workEnabled && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id="schedule-end-date"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setErrorMsg(null);
                }}
              />
            </div>
          </div>

          {workEnabled && endDate && (
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                previewStatus === "overdue"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : previewStatus === "due_today"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>
                {previewStatus === "overdue"
                  ? "Selected end date is in the past — Admin end-date pop-up will alert immediately."
                  : previewStatus === "due_today"
                  ? "End date is today — Admin end-date pop-up will trigger today."
                  : `Work scheduled from ${startDate || "start"} until ${endDate}. Admin will get a pop-up when ${endDate} arrives.`}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="schedule-note">Work Scope / Note (Optional)</Label>
            <Textarea
              id="schedule-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mention what work to complete or why the project is paused..."
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Save Schedule
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
