import { isBefore, isToday, startOfDay } from "date-fns";

export type TaskStatus = "not_started" | "in_progress" | "review" | "completed" | "blocked";

export interface UnifiedTaskRow {
  id: string;
  source: "project" | "activity";
  project_id: string | null;
  task_name: string;
  description: string | null;
  department: string | null;
  priority: string;
  status: TaskStatus;
  due_date: string | null;
  completion_date: string | null;
  employee_remarks: string | null;
  assigned_to_email: string | null;
  contact_name?: string | null;
  activity_type?: string | null;
  projects: {
    name: string;
    project_id: string;
    brand_name: string | null;
  } | null;
}

export interface ActivityTaskSource {
  id: string;
  title: string;
  type: string;
  description: string | null;
  task_status: string | null;
  completed: boolean | null;
  due_date: string | null;
  completed_at: string | null;
  employee_remarks: string | null;
  contact_name: string | null;
}

const VALID_STATUSES = new Set<TaskStatus>([
  "not_started",
  "in_progress",
  "review",
  "completed",
  "blocked",
]);

export function isMissingTableError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  if (code === "PGRST205" || code === "42P01") return true;
  const msg = String(error.message ?? "").toLowerCase();
  return msg.includes("could not find the table") || msg.includes("does not exist");
}

export function normalizeTaskStatus(rawStatus: string | null | undefined, completed?: boolean | null): TaskStatus {
  if (completed && (!rawStatus || rawStatus === "pending")) return "completed";
  const normalized = (rawStatus || "").toLowerCase().trim();
  if (normalized === "pending") return "not_started";
  if (VALID_STATUSES.has(normalized as TaskStatus)) return normalized as TaskStatus;
  return completed ? "completed" : "not_started";
}

export function toActivityTaskStatus(status: TaskStatus): string {
  return status === "not_started" ? "pending" : status;
}

export function mapActivityToTaskRow(act: ActivityTaskSource, userEmail: string | null): UnifiedTaskRow {
  return {
    id: act.id,
    source: "activity",
    project_id: null,
    task_name: act.title,
    description: act.description,
    department: act.type ? act.type.charAt(0).toUpperCase() + act.type.slice(1) : null,
    priority: "medium",
    status: normalizeTaskStatus(act.task_status, act.completed),
    due_date: act.due_date,
    completion_date: act.completed_at,
    employee_remarks: act.employee_remarks,
    assigned_to_email: userEmail,
    contact_name: act.contact_name,
    activity_type: act.type,
    projects: act.contact_name
      ? { name: act.contact_name, project_id: act.type?.toUpperCase() || "TASK", brand_name: null }
      : null,
  };
}

export function getDueBucket(dueDate: string | null): "no_date" | "overdue" | "today" | "later" {
  if (!dueDate) return "no_date";
  const parsed = new Date(dueDate);
  if (Number.isNaN(parsed.getTime())) return "no_date";
  const d = startOfDay(parsed);
  const today = startOfDay(new Date());
  if (isBefore(d, today)) return "overdue";
  if (isToday(d)) return "today";
  return "later";
}

