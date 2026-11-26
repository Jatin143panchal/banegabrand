import { useRef, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarClock, ExternalLink, PauseCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useProjectSchedules } from "@/hooks/useProjectSchedules";
import { crmToday } from "@/lib/followups";
import {
  DueProjectSchedule,
  getDueProjectSchedules,
  loadDismissedScheduleAlerts,
  saveDismissedScheduleAlerts,
  scheduleAlertKey,
} from "@/lib/projectSchedule";
import {
  notifyAdminDueSchedules,
  saveProjectWorkSchedule,
} from "@/lib/projectScheduleStore";
import { ProjectWorkScheduleDialog } from "@/components/ProjectWorkScheduleDialog";

interface ProjectScheduleAlertProps {
  roles: readonly string[];
}

function isAdminRole(roles: readonly string[]): boolean {
  return roles.some((role) => {
    const normalized = role.toLowerCase().trim();
    return normalized === "admin" || normalized === "owner" || normalized === "super_admin";
  });
}

export function ProjectScheduleAlert({ roles }: ProjectScheduleAlertProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canReceiveAdminAlerts = Boolean(user) && isAdminRole(roles);

  const [dueItems, setDueItems] = useState<DueProjectSchedule[]>([]);
  const { data: { schedules, projects, projectStatusById }, dataUpdatedAt } = useProjectSchedules(canReceiveAdminAlerts, true);
  const lastDue = useRef("");
  const [popupOpen, setPopupOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DueProjectSchedule | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!canReceiveAdminAlerts || !dataUpdatedAt || !user?.id) return;
    const dismissed = loadDismissedScheduleAlerts(user.id);
    const visible = getDueProjectSchedules(schedules, crmToday(), projectStatusById)
      .filter(item => !dismissed.has(scheduleAlertKey(item)));
    setDueItems(visible);
    const signature = visible.map(scheduleAlertKey).join("|");
    if (signature !== lastDue.current) setPopupOpen(visible.length > 0);
    lastDue.current = signature;
    let active = true;
    void notifyAdminDueSchedules(visible, user.id).then(items => {
      if (active) for (const item of items) toast.warning(`Project end date reached: ${item.projectName}`);
    });
    return () => { active = false; };
  }, [canReceiveAdminAlerts, schedules, projectStatusById, dataUpdatedAt, user?.id]);

  if (!canReceiveAdminAlerts) return null;

  const handleStopWork = async (item: DueProjectSchedule) => {
    setUpdatingId(item.projectId);
    try {
      await saveProjectWorkSchedule(
        {
          ...item,
          workEnabled: false,
          updatedAt: new Date().toISOString(),
          updatedBy: user?.email ?? item.updatedBy ?? null,
        },
        { id: user?.id ?? null, email: user?.email ?? null }
      );
      toast.success(`Work marked stopped for "${item.projectName}"`);
      setDueItems((prev) => {
        const next = prev.filter((p) => p.projectId !== item.projectId);
        if (next.length === 0) setPopupOpen(false);
        return next;
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDismissAll = () => {
    const dismissed = loadDismissedScheduleAlerts(user!.id);
    const next = new Set(dismissed);
    for (const item of dueItems) {
      next.add(scheduleAlertKey(item));
    }
    saveDismissedScheduleAlerts(next, user!.id);
    setPopupOpen(false);
  };

  const handleOpenWorkSchedule = () => {
    setPopupOpen(false);
    navigate("/projects?view=schedule");
  };

  return (
    <>
      <Dialog open={popupOpen && dueItems.length > 0} onOpenChange={setPopupOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
                Project Work End Date Reached
              </DialogTitle>
              <Badge variant="destructive">{dueItems.length} Project{dueItems.length === 1 ? "" : "s"}</Badge>
            </div>
            <DialogDescription>
              The scheduled work end date has arrived for the project{dueItems.length === 1 ? "" : "s"} below. Stop work or extend the schedule dates.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="max-h-[340px] pr-2">
            <div className="space-y-3 py-1">
              {dueItems.map((item) => (
                <div
                  key={item.projectId}
                  className="rounded-lg border p-3.5 bg-card space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{item.projectName}</p>
                      {item.brandName && (
                        <p className="text-xs text-muted-foreground truncate">{item.brandName}</p>
                      )}
                    </div>
                    <Badge
                      variant={item.alertKind === "overdue" ? "destructive" : "secondary"}
                      className={
                        item.alertKind === "due_today"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                          : undefined
                      }
                    >
                      {item.alertKind === "due_today"
                        ? "Ends Today"
                        : `Overdue ${item.daysOverdue}d`}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Start: {item.startDate || "Not set"}</span>
                    <span className="font-medium text-foreground">End: {item.endDate}</span>
                  </div>

                  {item.note && (
                    <p className="text-xs text-muted-foreground bg-muted/50 rounded px-2.5 py-1.5">
                      {item.note}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      disabled={updatingId === item.projectId}
                      onClick={() => void handleStopWork(item)}
                    >
                      <PauseCircle className="h-3.5 w-3.5 mr-1.5" />
                      Stop Work (No)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingItem(item)}
                    >
                      <CalendarClock className="h-3.5 w-3.5 mr-1.5" />
                      Extend Dates
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="ghost" onClick={handleOpenWorkSchedule}>
              <ExternalLink className="h-4 w-4 mr-1.5" />
              Open Work Schedule
            </Button>
            <Button type="button" variant="outline" onClick={handleDismissAll}>
              Dismiss Alert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProjectWorkScheduleDialog
        open={Boolean(editingItem)}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null);
        }}
        project={
          editingItem
            ? {
                id: editingItem.projectId,
                name: editingItem.projectName,
                brand_name: editingItem.brandName ?? null,
              }
            : null
        }
        initialSchedule={editingItem}
        existingProjects={projects}
        onSaved={() => {
          setEditingItem(null);
        }}
      />
    </>
  );
}
