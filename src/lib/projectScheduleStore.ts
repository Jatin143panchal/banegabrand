import { supabase } from "@/integrations/supabase/client";
import { isMissingTableError } from "@/lib/supabaseFallbacks";
import {
  DueProjectSchedule,
  emitProjectScheduleUpdated,
  loadLocalProjectSchedules,
  loadNotifiedScheduleAlerts,
  parseWorkScheduleNote,
  ProjectWorkSchedule,
  saveLocalProjectSchedule,
  saveNotifiedScheduleAlerts,
  SCHEDULE_NOTE_TYPE,
  scheduleAlertKey,
  serializeWorkScheduleNote,
} from "@/lib/projectSchedule";

export interface ProjectSummaryForSchedule {
  id: string;
  name: string;
  brand_name: string | null;
  status: string | null;
  project_manager?: string | null;
}

export interface ProjectScheduleLoadResult {
  schedules: ProjectWorkSchedule[];
  projects: ProjectSummaryForSchedule[];
  projectStatusById: Map<string, string | null>;
}

function buildScheduleTitle(schedule: ProjectWorkSchedule): string {
  if (!schedule.workEnabled) {
    return `Work Schedule: Stopped (${schedule.projectName})`;
  }
  return `Work Schedule: ${schedule.startDate || "?"} to ${schedule.endDate || "?"}`;
}

export async function saveProjectWorkSchedule(
  schedule: ProjectWorkSchedule,
  user?: { id?: string | null; email?: string | null } | null
): Promise<{ persistedToDb: boolean; warning?: string }> {
  const normalized: ProjectWorkSchedule = {
    ...schedule,
    projectName: schedule.projectName.trim(),
    brandName: schedule.brandName ? schedule.brandName.trim() : null,
    note: schedule.note ? schedule.note.trim() : "",
    updatedAt: schedule.updatedAt || new Date().toISOString(),
    updatedBy: schedule.updatedBy ?? user?.email ?? null,
  };

  if (user?.id) saveLocalProjectSchedule(normalized, user.id, user.email);

  let persistedToDb = false;
  let warning: string | undefined;

  try {
    const content = serializeWorkScheduleNote(normalized);
    const title = buildScheduleTitle(normalized);

    const { data: existingRows, error: selectErr } = await supabase
      .from("project_notes")
      .select("id")
      .eq("project_id", normalized.projectId)
      .eq("note_type", SCHEDULE_NOTE_TYPE)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (selectErr) {
      if (!isMissingTableError(selectErr)) {
        warning = selectErr.message;
      }
    } else if (existingRows && existingRows.length > 0 && existingRows[0]?.id) {
      const { error: updateErr } = await supabase
        .from("project_notes")
        .update({
          title,
          content,
          updated_at: normalized.updatedAt,
        })
        .eq("id", existingRows[0].id);

      if (updateErr) {
        if (!isMissingTableError(updateErr)) {
          warning = updateErr.message;
        }
      } else {
        persistedToDb = true;
      }
    } else {
      const { error: insertErr } = await supabase.from("project_notes").insert({
        project_id: normalized.projectId,
        note_type: SCHEDULE_NOTE_TYPE,
        title,
        content,
        created_by: user?.id ?? null,
        created_by_email: normalized.updatedBy ?? user?.email ?? null,
        created_at: normalized.updatedAt,
        updated_at: normalized.updatedAt,
      });

      if (insertErr) {
        if (!isMissingTableError(insertErr)) {
          warning = insertErr.message;
        }
      } else {
        persistedToDb = true;
      }
    }
  } catch (err) {
    warning = err instanceof Error ? err.message : "Local schedule saved";
  }

  emitProjectScheduleUpdated();
  return { persistedToDb, warning };
}

export async function loadMergedProjectSchedules(userId: string, email?: string | null): Promise<ProjectScheduleLoadResult> {
  const merged = new Map<string, ProjectWorkSchedule>();
  const localSchedules = loadLocalProjectSchedules(userId, email);

  for (const [id, item] of Object.entries(localSchedules)) {
    merged.set(id, item);
  }

  const projects: ProjectSummaryForSchedule[] = [];
  const projectById = new Map<string, ProjectSummaryForSchedule>();
  const projectStatusById = new Map<string, string | null>();

  const [projectResult, noteResult] = await Promise.allSettled([
    supabase.from("projects").select("id, name, brand_name, status, project_manager").order("name"),
    supabase.from("project_notes")
      .select("project_id, content, created_at, updated_at, created_by_email")
      .eq("note_type", SCHEDULE_NOTE_TYPE)
      .order("updated_at", { ascending: false }),
  ]);
  if (projectResult.status === "fulfilled" && projectResult.value.data) {
    const projectRows = projectResult.value.data;
    for (const row of projectRows) {
      const summary: ProjectSummaryForSchedule = {
        id: row.id,
        name: row.name,
        brand_name: row.brand_name ?? null,
        status: row.status ?? null,
        project_manager: row.project_manager ?? null,
      };
      projects.push(summary);
      projectById.set(row.id, summary);
      projectStatusById.set(row.id, row.status ?? null);
    }
  }
  if (noteResult.status === "fulfilled" && noteResult.value.data) {
    const noteRows = noteResult.value.data;
    for (const row of noteRows) {
      const projectInfo = projectById.get(row.project_id);
      const parsed = parseWorkScheduleNote(row.content, {
        projectId: row.project_id,
        projectName: projectInfo?.name ?? row.project_id,
        brandName: projectInfo?.brand_name ?? null,
        updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
        updatedBy: row.created_by_email ?? null,
      });
      if (!parsed) continue;

      const existing = merged.get(parsed.projectId);
      if (!existing || Date.parse(parsed.updatedAt) >= Date.parse(existing.updatedAt)) {
        merged.set(parsed.projectId, {
          ...parsed,
          projectName: projectInfo?.name || parsed.projectName,
          brandName: projectInfo?.brand_name ?? parsed.brandName ?? null,
        });
      }
    }
  }

  const schedules = Array.from(merged.values()).map((item) => {
    const projectInfo = projectById.get(item.projectId);
    if (!projectInfo) return item;
    return {
      ...item,
      projectName: projectInfo.name || item.projectName,
      brandName: projectInfo.brand_name ?? item.brandName ?? null,
    };
  });

  schedules.sort((a, b) => {
    if (a.workEnabled !== b.workEnabled) return a.workEnabled ? -1 : 1;
    if (a.endDate && b.endDate && a.endDate !== b.endDate) {
      return a.endDate.localeCompare(b.endDate);
    }
    return a.projectName.localeCompare(b.projectName);
  });

  return { schedules, projects, projectStatusById };
}

export async function notifyAdminDueSchedules(
  dueItems: readonly DueProjectSchedule[],
  userId?: string | null
): Promise<DueProjectSchedule[]> {
  if (!userId || dueItems.length === 0) return [];

  const notified = loadNotifiedScheduleAlerts(userId);
  const newlyDue = dueItems.filter((item) => !notified.has(scheduleAlertKey(item)));
  if (newlyDue.length === 0) return [];

  const nextNotified = new Set(notified);

  for (const item of newlyDue) {
    const key = scheduleAlertKey(item);


    const statusLabel =
      item.alertKind === "due_today"
        ? `End date arrived today (${item.endDate})`
        : `End date passed ${item.daysOverdue} day${item.daysOverdue === 1 ? "" : "s"} ago (${item.endDate})`;

    const title = `Project Work End Date: ${item.projectName}`;
    const message = `${statusLabel}. Review whether work on "${item.projectName}" should be stopped, completed, or extended.`;

    try {
      const { error } = await supabase.from("notifications").insert({
        user_id: userId,
        title,
        message,
        type: "warning",
        link: "/projects",
        is_read: false,
      });
      if (!error) nextNotified.add(key);
      else if (isMissingTableError(error)) break;
    } catch {
      // Ignore notification insert failures so popup alert still works
    }
  }

  saveNotifiedScheduleAlerts(nextNotified, userId);
  return newlyDue.filter(item => nextNotified.has(scheduleAlertKey(item)));
}
