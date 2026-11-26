import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Building2, Send, ClipboardList, Clock, CheckCircle, AlertTriangle, XCircle, Filter } from "lucide-react";
import { useMemo, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import {
  getDueBucket,
  isMissingTableError,
  mapActivityToTaskRow,
  normalizeTaskStatus,
  toActivityTaskStatus,
  type ActivityTaskSource,
  type TaskStatus,
  type UnifiedTaskRow,
} from "@/lib/myTasks";

const STATUSES = ["not_started", "in_progress", "review", "completed", "blocked"] as const;

const STATUS_LABELS: Record<string, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  review: "Review",
  completed: "Completed",
  blocked: "Blocked",
};

const PRIORITY_COLORS: Record<string, string> = {
  urgent: "bg-red-100 text-red-700 border-red-200",
  high: "bg-orange-100 text-orange-700 border-orange-200",
  medium: "bg-blue-100 text-blue-700 border-blue-200",
  low: "bg-gray-100 text-gray-700 border-gray-200",
};

interface TaskHistoryRow {
  id: string;
  task_id: string;
  changed_by_email: string | null;
  action_type: "status_change" | "remark" | "created";
  old_value: string | null;
  new_value: string | null;
  message: string | null;
  created_at: string;
}

type StatFilter = "all" | "not_started" | "in_progress" | "review" | "completed" | "blocked" | "overdue" | "today";

let projectTasksTableMissing = false;
let taskHistoryTableMissing = false;

function StatFilterCard({
  label,
  value,
  active,
  onClick,
  icon: Icon,
  colorClass,
}: {
  label: string;
  value: number;
  active?: boolean;
  onClick?: () => void;
  icon?: any;
  colorClass?: string;
}) {
  return (
    <Card
      className={`transition-all ${onClick ? "cursor-pointer hover:shadow-md hover:border-primary" : ""} ${
        active ? "border-primary shadow-md ring-2 ring-primary/30" : ""
      }`}
      onClick={onClick}
    >
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs uppercase text-muted-foreground">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
          </div>
          {Icon && (
            <div className={`p-2 rounded-full ${colorClass || "bg-muted text-muted-foreground"}`}>
              <Icon className="h-4 w-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function formatTaskDate(value: string | null | undefined, fmt: string): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : format(d, fmt);
}

// ============================================================
// Task Detail Dialog
// ============================================================
function TaskDetailDialog({
  task,
  open,
  onOpenChange,
  onTaskUpdated,
}: {
  task: UnifiedTaskRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTaskUpdated: (next: UnifiedTaskRow) => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [message, setMessage] = useState("");

  const { data: history = [], isLoading: historyLoading } = useQuery({
    queryKey: ["task_history", task?.id],
    enabled: !!task?.id && open && task.source === "project" && !taskHistoryTableMissing,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_history")
        .select("*")
        .eq("task_id", task!.id)
        .order("created_at", { ascending: true });
      if (error) {
        if (isMissingTableError(error)) {
          taskHistoryTableMissing = true;
          return [];
        }
        throw error;
      }
      return data as unknown as TaskHistoryRow[];
    },
  });

  const updateStatus = useMutation({
    mutationFn: async (status: TaskStatus) => {
      if (!task) return;
      if (task.source === "activity") {
        const completed = status === "completed";
        const { error: updateError } = await supabase
          .from("activities")
          .update({
            task_status: toActivityTaskStatus(status),
            completed,
            completed_at: completed ? new Date().toISOString() : null,
          })
          .eq("id", task.id);
        if (updateError) throw updateError;
        return;
      }

      const patch = {
        status,
        ...(status === "completed" ? { completion_date: new Date().toISOString() } : {}),
      };
      const { error: updateError } = await supabase
        .from("project_tasks")
        .update(patch)
        .eq("id", task.id);
      if (updateError) throw updateError;
      if (!taskHistoryTableMissing) {
        const { error: historyError } = await supabase.from("task_history").insert({
          task_id: task.id,
          changed_by_email: user?.email ?? null,
          action_type: "status_change",
          old_value: task.status || "not_started",
          new_value: status,
        });
        if (historyError) {
          if (isMissingTableError(historyError)) taskHistoryTableMissing = true;
          else throw historyError;
        }
      }

      if (status === "completed") {
        const explicitRemark = message.trim() || task.employee_remarks || null;
        import("@/services/emailService").then(({ notifyTaskCompleted }) => notifyTaskCompleted({
          taskId: task.id,
          explicitRemark,
          completedByName: user?.email || "Banega Brand Team",
        })).then((res) => {
          if (res?.success) {
            toast({ title: "Completion email sent to client from team@banegabrand.com" });
          }
        }).catch(() => toast({ title: "Could not send completion email", variant: "destructive" }));
      }
    },
    onSuccess: (_data, status) => {
      if (task) onTaskUpdated({ ...task, status });
      qc.invalidateQueries({ queryKey: ["my_tasks"] });
      qc.invalidateQueries({ queryKey: ["team_tasks_all"] });
      qc.invalidateQueries({ queryKey: ["admin", "activities"] });
      if (task?.source === "project") qc.invalidateQueries({ queryKey: ["task_history", task.id] });
      toast({ title: "Status updated" });
    },
    onError: (e: any) =>
      toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const sendRemark = useMutation({
    mutationFn: async (text: string) => {
      if (!task || !text.trim()) return;
      if (task.source === "activity") {
        const { error: updateError } = await supabase
          .from("activities")
          .update({ employee_remarks: text })
          .eq("id", task.id);
        if (updateError) throw updateError;
        return;
      }

      const { error: updateError } = await supabase
        .from("project_tasks")
        .update({ employee_remarks: text })
        .eq("id", task.id);
      if (updateError) throw updateError;
      if (!taskHistoryTableMissing) {
        const { error: historyError } = await supabase.from("task_history").insert({
          task_id: task.id,
          changed_by_email: user?.email ?? null,
          action_type: "remark",
          message: text,
        });
        if (historyError) {
          if (isMissingTableError(historyError)) taskHistoryTableMissing = true;
          else throw historyError;
        }
      }
    },
    onSuccess: (_data, text) => {
      if (task) onTaskUpdated({ ...task, employee_remarks: text });
      setMessage("");
      qc.invalidateQueries({ queryKey: ["my_tasks"] });
      qc.invalidateQueries({ queryKey: ["team_tasks_all"] });
      if (task?.source === "project") qc.invalidateQueries({ queryKey: ["task_history", task.id] });
      toast({ title: "Update saved" });
    },
    onError: (e: any) =>
      toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  if (!task) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{task.task_name}</DialogTitle>
          {task.description && <DialogDescription>{task.description}</DialogDescription>}
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          {task.projects && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Building2 className="h-3.5 w-3.5" />
              {task.projects.name}
              {task.projects.brand_name ? ` • ${task.projects.brand_name}` : ""}
            </span>
          )}
          {task.department && <Badge variant="outline">{task.department}</Badge>}
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
              PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.medium
            }`}
          >
            {task.priority?.charAt(0).toUpperCase() + task.priority?.slice(1)}
          </span>
          {task.due_date && (
            <span className="text-xs text-muted-foreground">
              Due {formatTaskDate(task.due_date, "dd MMM yyyy")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Status:</span>
          <Select
            value={task.status || "not_started"}
            onValueChange={(v) => updateStatus.mutate(v as TaskStatus)}
          >
            <SelectTrigger className="w-40 h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex-1 min-h-0 flex flex-col border rounded-md">
          <div className="px-3 py-2 border-b bg-muted/40">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              {task.source === "activity" ? "Notes & Remarks" : "History"}
            </p>
          </div>
          <ScrollArea className="flex-1 p-3">
            {task.source === "activity" ? (
              task.employee_remarks ? (
                <div className="rounded-lg border bg-card p-2.5">
                  <p className="text-xs font-medium mb-1">Latest remark</p>
                  <p className="text-sm whitespace-pre-wrap">{task.employee_remarks}</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No updates yet
                </p>
              )
            ) : historyLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : history.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                No history yet
              </p>
            ) : (
              <div className="space-y-3">
                {history.map((h) => (
                  <div key={h.id} className="rounded-lg border bg-card p-2.5">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium">{h.changed_by_email || "Unknown"}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatTaskDate(h.created_at, "dd MMM, HH:mm")}
                      </span>
                    </div>
                    {h.action_type === "status_change" ? (
                      <p className="text-sm">
                        Status changed:{" "}
                        <span className="text-muted-foreground">
                          {STATUS_LABELS[h.old_value || "not_started"] || h.old_value}
                        </span>{" "}
                        →{" "}
                        <span className="font-medium">
                          {STATUS_LABELS[h.new_value || "not_started"] || h.new_value}
                        </span>
                      </p>
                    ) : (
                      <p className="text-sm whitespace-pre-wrap">{h.message}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
          <div className="border-t p-2 flex items-end gap-2">
            <Textarea
              className="min-h-[44px] max-h-32 resize-none"
              placeholder="Write an update..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (message.trim()) sendRemark.mutate(message);
                }
              }}
            />
            <Button
              size="icon"
              disabled={!message.trim() || sendRemark.isPending}
              onClick={() => sendRemark.mutate(message)}
            >
              {sendRemark.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================
// MyTasks page
// ============================================================
export default function MyTasks() {
  const { user } = useAuth();
  const [selectedTask, setSelectedTask] = useState<UnifiedTaskRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [statFilter, setStatFilter] = useState<StatFilter>("all");

  const { data: tasks = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["my_tasks", user?.id, user?.email, "list"],
    enabled: !!user?.id || !!user?.email,
    retry: false,
    queryFn: async ({ signal }) => {
      const fetchProjectTasks = async (): Promise<UnifiedTaskRow[]> => {
        if (!user?.email || projectTasksTableMissing) return [];
        const { data, error } = await supabase
          .from("project_tasks")
          .select(`
            id, project_id, task_name, description, department,
            priority, status, due_date, completion_date, employee_remarks,
            assigned_to_email,
            projects ( name, project_id, brand_name )
          `)
          .eq("assigned_to_email", user.email)
          .order("due_date", { ascending: true })
          .abortSignal(signal);
        if (error) {
          if (isMissingTableError(error)) {
            projectTasksTableMissing = true;
            return [];
          }
          throw error;
        }
        return ((data as any[]) || []).map((row) => ({
          ...row,
          source: "project" as const,
          status: normalizeTaskStatus(row.status),
        }));
      };

      const fetchActivityTasks = async (): Promise<UnifiedTaskRow[]> => {
        if (!user?.id) return [];
        const { data, error } = await supabase
          .from("activities")
          .select("id,title,type,description,task_status,completed,due_date,completed_at,employee_remarks,contact_name")
          .eq("assigned_to", user.id)
          .order("created_at", { ascending: false })
          .abortSignal(signal);
        if (error) throw error;
        return ((data as ActivityTaskSource[]) || []).map((row) =>
          mapActivityToTaskRow(row, user.email ?? null)
        );
      };

      const [projectRows, activityRows] = await Promise.all([
        fetchProjectTasks(),
        fetchActivityTasks(),
      ]);

      return [...projectRows, ...activityRows].sort((a, b) => {
        if (!a.due_date && !b.due_date) return 0;
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return a.due_date.localeCompare(b.due_date);
      });
    },
  });

  const counts = useMemo(() => {
    const counts: Record<string, number> = { total: tasks.length, overdue: 0, today: 0 };
    for (const status of STATUSES) counts[status] = 0;
    for (const task of tasks) {
      const status = task.status || "not_started";
      if (STATUSES.some(value => value === status)) counts[status]++;
      if (status === "completed") continue;
      const bucket = getDueBucket(task.due_date);
      if (bucket === "today" || bucket === "overdue") counts[bucket]++;
    }
    return counts;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const status = t.status || "not_started";
      if (statFilter === "all") return true;
      if (statFilter === "overdue") {
        return getDueBucket(t.due_date) === "overdue" && status !== "completed";
      }
      if (statFilter === "today") {
        return getDueBucket(t.due_date) === "today" && status !== "completed";
      }
      return status === statFilter;
    });
  }, [tasks, statFilter]);

  const openTask = (task: UnifiedTaskRow) => {
    setSelectedTask(task);
    setDialogOpen(true);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="p-6 text-sm text-destructive flex items-center gap-3">
        <span>Could not load tasks{error instanceof Error ? `: ${error.message}` : "."}</span>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Tasks</h1>
        <p className="text-muted-foreground">
          Tasks assigned to you across all projects
        </p>
      </div>

      {/* Clickable filter cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        <StatFilterCard
          label="Total"
          value={counts.total}
          active={statFilter === "all"}
          onClick={() => setStatFilter("all")}
          icon={ClipboardList}
          colorClass="bg-blue-100 text-blue-600"
        />
        <StatFilterCard
          label="Not Started"
          value={counts.not_started || 0}
          active={statFilter === "not_started"}
          onClick={() => setStatFilter("not_started")}
          icon={Clock}
          colorClass="bg-gray-100 text-gray-600"
        />
        <StatFilterCard
          label="In Progress"
          value={counts.in_progress || 0}
          active={statFilter === "in_progress"}
          onClick={() => setStatFilter("in_progress")}
          icon={Loader2}
          colorClass="bg-indigo-100 text-indigo-600"
        />
        <StatFilterCard
          label="Review"
          value={counts.review || 0}
          active={statFilter === "review"}
          onClick={() => setStatFilter("review")}
          icon={Filter}
          colorClass="bg-purple-100 text-purple-600"
        />
        <StatFilterCard
          label="Completed"
          value={counts.completed || 0}
          active={statFilter === "completed"}
          onClick={() => setStatFilter("completed")}
          icon={CheckCircle}
          colorClass="bg-green-100 text-green-600"
        />
        <StatFilterCard
          label="Blocked"
          value={counts.blocked || 0}
          active={statFilter === "blocked"}
          onClick={() => setStatFilter("blocked")}
          icon={XCircle}
          colorClass="bg-red-100 text-red-600"
        />
        <StatFilterCard
          label="Overdue"
          value={counts.overdue}
          active={statFilter === "overdue"}
          onClick={() => setStatFilter("overdue")}
          icon={AlertTriangle}
          colorClass="bg-orange-100 text-orange-600"
        />
        <StatFilterCard
          label="Today"
          value={counts.today}
          active={statFilter === "today"}
          onClick={() => setStatFilter("today")}
          icon={Clock}
          colorClass="bg-amber-100 text-amber-600"
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">
            Assigned Tasks
            {statFilter !== "all" && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                · filtered:{" "}
                {statFilter === "today"
                  ? "Today"
                  : statFilter === "overdue"
                  ? "Overdue"
                  : STATUS_LABELS[statFilter] || statFilter}
              </span>
            )}
          </CardTitle>
          {statFilter !== "all" && (
            <Button variant="outline" size="sm" onClick={() => setStatFilter("all")}>
              Clear filter
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Project / Client</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTasks.map((t) => (
                <TableRow
                  key={t.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => openTask(t)}
                >
                  <TableCell>
                    <p className="font-medium text-sm">{t.task_name}</p>
                    {t.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>
                    )}
                  </TableCell>
                  <TableCell>
                    {t.projects ? (
                      <div className="text-sm">
                        <p className="font-medium inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-muted-foreground" />
                          {t.projects.name}
                        </p>
                        {t.projects.brand_name && (
                          <p className="text-xs text-muted-foreground">{t.projects.brand_name}</p>
                        )}
                        <p className="text-xs text-muted-foreground font-mono">
                          {t.projects.project_id}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {t.department ? (
                      <Badge variant="outline">{t.department}</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                        PRIORITY_COLORS[t.priority] || PRIORITY_COLORS.medium
                      }`}
                    >
                      {t.priority?.charAt(0).toUpperCase() + t.priority?.slice(1)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatTaskDate(t.due_date, "dd MMM yyyy")}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {STATUS_LABELS[t.status || "not_started"] || t.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {filteredTasks.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="text-center py-8 text-sm text-muted-foreground"
                  >
                    {tasks.length === 0
                      ? "No tasks assigned yet"
                      : "No tasks match this filter"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <TaskDetailDialog
        task={selectedTask}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onTaskUpdated={setSelectedTask}
      />
    </div>
  );
}
