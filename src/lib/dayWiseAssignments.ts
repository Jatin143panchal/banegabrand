import { crmToday, dueFollowup } from "@/lib/followups";
import { isConvertedLead, isDeletedLead } from "@/lib/leadViews";
import { parseSafeDate, safeFormatDate, type DbLead } from "@/lib/leadConstants";

const IST_OFFSET_MS = 330 * 60_000;

/** Convert a timestamp or YYYY-MM-DD string to an IST YYYY-MM-DD key. */
export function toIstDateKey(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = parseSafeDate(trimmed);
  if (!parsed) return "";
  return new Date(parsed.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function getOffsetIstDateKey(offsetDays: number, now = Date.now()): string {
  return crmToday(now + offsetDays * 86_400_000);
}

export function formatDayLabel(dateKey: string, todayKey = crmToday()): string {
  if (!dateKey) return "Unknown Date";
  const yesterdayKey = crmToday(Date.parse(todayKey + "T12:00:00+05:30") - 86_400_000);
  const readable = safeFormatDate(dateKey + "T12:00:00", "dd MMM yyyy", dateKey);
  if (dateKey === todayKey) return `Today · ${readable}`;
  if (dateKey === yesterdayKey) return `Yesterday · ${readable}`;
  return readable;
}

export interface EmployeeDayBucket {
  userId: string;
  count: number;
  convertedCount: number;
  dueFollowupCount: number;
  stageCounts: Record<string, number>;
  leads: DbLead[];
}

export interface DayAssignmentGroup {
  dateKey: string;
  totalAssigned: number;
  employees: EmployeeDayBucket[];
}

export interface EmployeeAggregateTotal {
  userId: string;
  total: number;
  today: number;
  yesterday: number;
  converted: number;
  dueFollowups: number;
}

export interface DayWiseSummaryResult {
  days: DayAssignmentGroup[];
  employeeTotals: EmployeeAggregateTotal[];
  totalAssigned: number;
  todayAssigned: number;
  yesterdayAssigned: number;
  activeEmployeeCount: number;
}

export function buildDayWiseAssignments(
  leads: readonly DbLead[],
  options: {
    fromDate?: string;
    toDate?: string;
    employeeId?: string | null;
    includeDeleted?: boolean;
    todayKey?: string;
  } = {},
): DayWiseSummaryResult {
  const todayKey = options.todayKey ?? crmToday();
  const yesterdayKey = crmToday(Date.parse(todayKey + "T12:00:00+05:30") - 86_400_000);

  const dayMap = new Map<string, Map<string, EmployeeDayBucket>>();
  const empMap = new Map<string, EmployeeAggregateTotal>();

  let totalAssigned = 0;
  let todayAssigned = 0;
  let yesterdayAssigned = 0;

  for (const lead of leads) {
    if (!lead.assigned_to) continue;
    if (!options.includeDeleted && isDeletedLead(lead)) continue;
    if (options.employeeId && options.employeeId !== "all" && lead.assigned_to !== options.employeeId) {
      continue;
    }

    const dateKey = toIstDateKey(lead.assign_date) || toIstDateKey(lead.created_at);
    if (!dateKey) continue;
    if (options.fromDate && dateKey < options.fromDate) continue;
    if (options.toDate && dateKey > options.toDate) continue;

    totalAssigned += 1;
    if (dateKey === todayKey) todayAssigned += 1;
    if (dateKey === yesterdayKey) yesterdayAssigned += 1;

    let byEmp = dayMap.get(dateKey);
    if (!byEmp) {
      byEmp = new Map<string, EmployeeDayBucket>();
      dayMap.set(dateKey, byEmp);
    }

    let bucket = byEmp.get(lead.assigned_to);
    if (!bucket) {
      bucket = {
        userId: lead.assigned_to,
        count: 0,
        convertedCount: 0,
        dueFollowupCount: 0,
        stageCounts: {},
        leads: [],
      };
      byEmp.set(lead.assigned_to, bucket);
    }

    bucket.count += 1;
    bucket.leads.push(lead);
    const stageKey = lead.stage || "new";
    bucket.stageCounts[stageKey] = (bucket.stageCounts[stageKey] || 0) + 1;
    const converted = isConvertedLead(lead);
    if (converted) bucket.convertedCount += 1;
    const due = dueFollowup(lead, todayKey);
    if (due) bucket.dueFollowupCount += 1;

    let empAgg = empMap.get(lead.assigned_to);
    if (!empAgg) {
      empAgg = {
        userId: lead.assigned_to,
        total: 0,
        today: 0,
        yesterday: 0,
        converted: 0,
        dueFollowups: 0,
      };
      empMap.set(lead.assigned_to, empAgg);
    }
    empAgg.total += 1;
    if (dateKey === todayKey) empAgg.today += 1;
    if (dateKey === yesterdayKey) empAgg.yesterday += 1;
    if (converted) empAgg.converted += 1;
    if (due) empAgg.dueFollowups += 1;
  }

  const days: DayAssignmentGroup[] = Array.from(dayMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, byEmp]) => {
      const employees = Array.from(byEmp.values()).sort((a, b) => b.count - a.count);
      const dayTotal = employees.reduce((sum, e) => sum + e.count, 0);
      return { dateKey, totalAssigned: dayTotal, employees };
    });

  const employeeTotals = Array.from(empMap.values()).sort(
    (a, b) => b.total - a.total || b.today - a.today,
  );

  return {
    days,
    employeeTotals,
    totalAssigned,
    todayAssigned,
    yesterdayAssigned,
    activeEmployeeCount: employeeTotals.length,
  };
}
