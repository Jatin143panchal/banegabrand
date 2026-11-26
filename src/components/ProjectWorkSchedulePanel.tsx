import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useProjectSchedules } from "@/hooks/useProjectSchedules";
import { crmToday } from "@/lib/followups";
import {
  getScheduleAlertStatus,
  ProjectWorkSchedule,
} from "@/lib/projectSchedule";
import {
  ProjectSummaryForSchedule,
  saveProjectWorkSchedule,
} from "@/lib/projectScheduleStore";
import { ProjectWorkScheduleDialog } from "@/components/ProjectWorkScheduleDialog";

type ScheduleFilter = "all" | "active" | "paused" | "due";

function formatDateLabel(isoDate: string): string {
  if (!isoDate) return "Not set";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function ProjectWorkSchedulePanel() {
  const { user } = useAuth();
  const { data: { schedules, projects, projectStatusById }, isLoading: loading } = useProjectSchedules();
  const [filter, setFilter] = useState<ScheduleFilter>("all");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ProjectWorkSchedule | null>(null);
  const [editingProject, setEditingProject] = useState<{
    id?: string;
    name?: string;
    brand_name?: string | null;
  } | null>(null);

  const today = crmToday();

  const stats = useMemo(() => {
    let active = 0;
    let paused = 0;
    let due = 0;
    for (const s of schedules) {
      const st = getScheduleAlertStatus(s, today, projectStatusById.get(s.projectId) ?? null);
      if (s.workEnabled) active += 1;
      else paused += 1;
      if (st === "due_today" || st === "overdue") due += 1;
    }
    return { total: schedules.length, active, paused, due };
  }, [schedules, today, projectStatusById]);

  const filteredSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((item) => {
      const status = getScheduleAlertStatus(
        item,
        today,
        projectStatusById.get(item.projectId) ?? null
      );
      if (filter === "active" && !item.workEnabled) return false;
      if (filter === "paused" && item.workEnabled) return false;
      if (filter === "due" && status !== "due_today" && status !== "overdue") return false;

      if (!q) return true;
      return (
        item.projectName.toLowerCase().includes(q) ||
        (item.brandName || "").toLowerCase().includes(q) ||
        (item.note || "").toLowerCase().includes(q)
      );
    });
  }, [schedules, filter, search, today, projectStatusById]);

  const scheduledIds = useMemo(() => new Set(schedules.map((s) => s.projectId)), [schedules]);
  const unscheduledProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (scheduledIds.has(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.brand_name || "").toLowerCase().includes(q)
      );
    });
  }, [projects, scheduledIds, search]);

  const openCreateDialog = () => {
    setEditingProject(null);
    setEditingSchedule(null);
    setDialogOpen(true);
  };

  const openEditDialog = (schedule: ProjectWorkSchedule) => {
    setEditingProject({
      id: schedule.projectId,
      name: schedule.projectName,
      brand_name: schedule.brandName ?? null,
    });
    setEditingSchedule(schedule);
    setDialogOpen(true);
  };

  const openScheduleForProject = (project: ProjectSummaryForSchedule) => {
    setEditingProject({
      id: project.id,
      name: project.name,
      brand_name: project.brand_name,
    });
    setEditingSchedule(null);
    setDialogOpen(true);
  };

  const handleQuickToggle = async (item: ProjectWorkSchedule) => {
    if (!item.workEnabled && (!item.startDate || !item.endDate)) {
      openEditDialog(item);
      return;
    }

    await saveProjectWorkSchedule(
      {
        ...item,
        workEnabled: !item.workEnabled,
        updatedAt: new Date().toISOString(),
        updatedBy: user?.email ?? item.updatedBy ?? null,
      },
      { id: user?.id ?? null, email: user?.email ?? null }
    );
    toast.success(
      !item.workEnabled
        ? `Work enabled for "${item.projectName}"`
        : `Work stopped/paused for "${item.projectName}"`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-primary" />
            Project Work Schedule
          </h1>
          <p className="text-sm text-muted-foreground">
            Set whether work runs on each project (Yes/No) and from which Start Date to End Date. Admin automatically sees a pop-up alert when End Date arrives.
          </p>
        </div>
        <Button onClick={openCreateDialog} className="shrink-0">
          <Plus className="h-4 w-4 mr-1.5" />
          Schedule Project
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Scheduled Projects</p>
            <p className="text-2xl font-bold mt-1">{stats.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Work Active (Yes)</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600">{stats.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">No Work / Hold</p>
            <p className="text-2xl font-bold mt-1 text-muted-foreground">{stats.paused}</p>
          </CardContent>
        </Card>
        <Card className={stats.due > 0 ? "border-amber-500/50 bg-amber-500/5" : undefined}>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">End Date Reached</p>
            <p className={`text-2xl font-bold mt-1 ${stats.due > 0 ? "text-amber-600" : ""}`}>
              {stats.due}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ["all", `All (${stats.total})`],
              ["active", `Work: Yes (${stats.active})`],
              ["paused", `No Work (${stats.paused})`],
              ["due", `End Date Due (${stats.due})`],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={filter === key ? "default" : "outline"}
              onClick={() => setFilter(key)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search project or brand..."
            className="pl-8 h-9"
          />
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading project schedules...
          </CardContent>
        </Card>
      ) : filteredSchedules.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <Calendar className="h-10 w-10 mx-auto text-muted-foreground/60" />
            <div>
              <p className="font-medium text-sm">No project schedules match this filter</p>
              <p className="text-xs text-muted-foreground mt-1">
                Click "Schedule Project" to decide whether work should run on a project and pick Start & End dates.
              </p>
            </div>
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="h-4 w-4 mr-1.5" />
              Schedule Project
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredSchedules.map((item) => {
            const alertStatus = getScheduleAlertStatus(
              item,
              today,
              projectStatusById.get(item.projectId) ?? null
            );

            return (
              <Card
                key={item.projectId}
                className={
                  alertStatus === "overdue"
                    ? "border-destructive/50"
                    : alertStatus === "due_today"
                    ? "border-amber-500/50"
                    : undefined
                }
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-base truncate">{item.projectName}</p>
                      {item.brandName && (
                        <p className="text-xs text-muted-foreground truncate">{item.brandName}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {item.workEnabled ? (
                        <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Work: Yes
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          <PauseCircle className="h-3 w-3 mr-1" />
                          No Work
                        </Badge>
                      )}

                      {alertStatus === "overdue" && (
                        <Badge variant="destructive">
                          <AlertTriangle className="h-3 w-3 mr-1" />
                          End Date Passed
                        </Badge>
                      )}
                      {alertStatus === "due_today" && (
                        <Badge className="bg-amber-500 text-white hover:bg-amber-500">
                          <Clock className="h-3 w-3 mr-1" />
                          Ends Today
                        </Badge>
                      )}
                      {alertStatus === "scheduled" && (
                        <Badge variant="outline">Active Window</Badge>
                      )}
                      {alertStatus === "completed" && (
                        <Badge variant="outline">Completed</Badge>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-2.5 text-xs">
                    <div>
                      <span className="text-muted-foreground block">Start Date</span>
                      <span className="font-medium">{formatDateLabel(item.startDate)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">End Date</span>
                      <span className="font-medium">{formatDateLabel(item.endDate)}</span>
                    </div>
                  </div>

                  {item.note && (
                    <p className="text-xs text-muted-foreground bg-muted/30 rounded px-2.5 py-1.5">
                      {item.note}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditDialog(item)}
                    >
                      <CalendarClock className="h-3.5 w-3.5 mr-1.5" />
                      Edit Schedule
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={item.workEnabled ? "ghost" : "secondary"}
                      onClick={() => void handleQuickToggle(item)}
                    >
                      {item.workEnabled ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 mr-1.5" />
                          Stop Work
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 mr-1.5" />
                          Start Work
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {unscheduledProjects.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            Unscheduled Projects ({unscheduledProjects.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {unscheduledProjects.slice(0, 12).map((proj) => (
              <div
                key={proj.id}
                className="flex items-center justify-between gap-2 rounded-lg border p-3 bg-card"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{proj.name}</p>
                  {proj.brand_name && (
                    <p className="text-xs text-muted-foreground truncate">{proj.brand_name}</p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openScheduleForProject(proj)}
                >
                  Schedule
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <ProjectWorkScheduleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        project={editingProject}
        initialSchedule={editingSchedule}
        existingProjects={projects}
      />
    </div>
  );
}
