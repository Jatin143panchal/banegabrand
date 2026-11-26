import { crmToday } from "@/lib/followups";

export const SCHEDULE_NOTE_TYPE = "work_schedule";
const LOCAL_SCHEDULES_KEY = "banega_project_work_schedules";
const DISMISSED_ALERTS_KEY = "banega_dismissed_project_schedule_alerts";
const NOTIFIED_ALERTS_KEY = "banega_notified_project_schedule_alerts";
export const PROJECT_SCHEDULE_EVENT = "crm:project-schedule-updated";

export interface ProjectWorkSchedule {
  projectId: string;
  projectName: string;
  brandName?: string | null;
  workEnabled: boolean;
  startDate: string;
  endDate: string;
  note?: string;
  updatedAt: string;
  updatedBy?: string | null;
}

export type ScheduleAlertStatus =
  | "inactive"
  | "completed"
  | "scheduled"
  | "due_today"
  | "overdue";

export interface DueProjectSchedule extends ProjectWorkSchedule {
  alertKind: "due_today" | "overdue";
  daysOverdue: number;
}

export function validateWorkSchedule(
  schedule: Pick<ProjectWorkSchedule, "workEnabled" | "startDate" | "endDate">,
): string | null {
  if (schedule.workEnabled && !schedule.endDate) {
    return "Please select a work end date when work is enabled.";
  }
  if (schedule.startDate && schedule.endDate && schedule.endDate < schedule.startDate) {
    return "End date cannot be earlier than start date.";
  }
  return null;
}

export function serializeWorkScheduleNote(schedule: ProjectWorkSchedule): string {
  return JSON.stringify({
    projectId: schedule.projectId,
    projectName: schedule.projectName,
    brandName: schedule.brandName ?? null,
    workEnabled: schedule.workEnabled,
    startDate: schedule.startDate || "",
    endDate: schedule.endDate || "",
    note: schedule.note || "",
    updatedAt: schedule.updatedAt,
    updatedBy: schedule.updatedBy ?? null,
  });
}

export function parseWorkScheduleNote(
  content: string | null | undefined,
  fallback?: Partial<ProjectWorkSchedule>,
): ProjectWorkSchedule | null {
  if (!content) return null;
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== "object") return null;
    const projectId = String(parsed.projectId || fallback?.projectId || "").trim();
    if (!projectId) return null;
    return {
      projectId,
      projectName: String(parsed.projectName || fallback?.projectName || "Project"),
      brandName: parsed.brandName ?? fallback?.brandName ?? null,
      workEnabled: Boolean(parsed.workEnabled),
      startDate: typeof parsed.startDate === "string" ? parsed.startDate.slice(0, 10) : "",
      endDate: typeof parsed.endDate === "string" ? parsed.endDate.slice(0, 10) : "",
      note: typeof parsed.note === "string" ? parsed.note : "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : (fallback?.updatedAt || new Date().toISOString()),
      updatedBy: parsed.updatedBy ?? fallback?.updatedBy ?? null,
    };
  } catch {
    return null;
  }
}

export function getScheduleAlertStatus(
  schedule: ProjectWorkSchedule,
  today: string = crmToday(),
  projectStatus?: string | null,
): ScheduleAlertStatus {
  if (!schedule.workEnabled) return "inactive";
  const normalized = (projectStatus || "").toLowerCase().trim();
  if (["completed", "cancelled", "refund"].includes(normalized)) return "completed";
  if (!schedule.endDate) return "scheduled";
  if (schedule.endDate < today) return "overdue";
  if (schedule.endDate === today) return "due_today";
  return "scheduled";
}

function diffDaysYmd(earlier: string, later: string): number {
  const a = Date.parse(`${earlier}T00:00:00Z`);
  const b = Date.parse(`${later}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function getDueProjectSchedules(
  schedules: readonly ProjectWorkSchedule[],
  today: string = crmToday(),
  projectStatusById?: ReadonlyMap<string, string | null>,
): DueProjectSchedule[] {
  const due: DueProjectSchedule[] = [];
  for (const s of schedules) {
    const status = getScheduleAlertStatus(s, today, projectStatusById?.get(s.projectId));
    if (status === "due_today" || status === "overdue") {
      due.push({
        ...s,
        alertKind: status,
        daysOverdue: status === "overdue" ? diffDaysYmd(s.endDate, today) : 0,
      });
    }
  }
  return due.sort((a, b) => a.endDate.localeCompare(b.endDate));
}

export function scheduleAlertKey(schedule: Pick<ProjectWorkSchedule, "projectId" | "endDate">): string {
  return `${schedule.projectId}:${schedule.endDate}`;
}

export function loadLocalProjectSchedules(userId: string, email?: string | null): Record<string, ProjectWorkSchedule> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_SCHEDULES_KEY + ":" + userId);
    if (raw) return JSON.parse(raw) ?? {};
    if (!email) return {};
    const legacy: Record<string, ProjectWorkSchedule> = JSON.parse(window.localStorage.getItem(LOCAL_SCHEDULES_KEY) || "{}");
    return Object.fromEntries(Object.entries(legacy).filter(([, row]) => row?.updatedBy?.toLowerCase() === email.toLowerCase()));
  } catch {
    return {};
  }
}

export function saveLocalProjectSchedule(schedule: ProjectWorkSchedule, userId: string, email?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const current = loadLocalProjectSchedules(userId, email);
    current[schedule.projectId] = schedule;
    window.localStorage.setItem(LOCAL_SCHEDULES_KEY + ":" + userId, JSON.stringify(current));
  } catch {
    // Ignore storage errors in private browsing.
  }
}

export function loadDismissedScheduleAlerts(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(DISMISSED_ALERTS_KEY + ":" + userId);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveDismissedScheduleAlerts(keys: ReadonlySet<string>, userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DISMISSED_ALERTS_KEY + ":" + userId, JSON.stringify(Array.from(keys).slice(-200)));
  } catch {
    // Ignore storage errors.
  }
}

export function loadNotifiedScheduleAlerts(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(NOTIFIED_ALERTS_KEY + ":" + userId);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveNotifiedScheduleAlerts(keys: ReadonlySet<string>, userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NOTIFIED_ALERTS_KEY + ":" + userId, JSON.stringify(Array.from(keys).slice(-200)));
  } catch {
    // Ignore storage errors.
  }
}

export function emitProjectScheduleUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROJECT_SCHEDULE_EVENT));
  }
}
