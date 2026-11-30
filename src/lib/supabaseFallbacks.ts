import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  canAssignTargetRole,
  canManageTargetAccount,
  type AppRole,
} from "@/lib/roles";

export type DbAppRole = Database["public"]["Enums"]["app_role"];
export type DashboardSummaryData =
  Database["public"]["Functions"]["crm_dashboard_summary"]["Returns"];

export interface EmployeeEditProfilePayload {
  display_name: string;
  phone: string;
  department: string;
  job_title: string;
  employee_status: string;
  admin_notes: string;
  role?: string;
}

export function isMissingTableError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  if (code === "PGRST205" || code === "42P01") return true;
  const msg = String(error.message ?? "").toLowerCase();
  return msg.includes("could not find the table") || msg.includes("does not exist");
}

export function isMissingFunctionError(
  error: { code?: string | null; message?: string | null; status?: number | null } | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("could not find the function") ||
    (msg.includes("function") && msg.includes("does not exist"))
  );
}

export async function setPrimaryRoleWithFallback(userId: string, role: DbAppRole): Promise<void> {
  const { error: rpcError } = await supabase.rpc("set_user_primary_role", {
    _user_id: userId,
    _role: role,
  });
  if (!rpcError) return;
  if (!isMissingFunctionError(rpcError)) {
    throw new Error(rpcError.message);
  }

  const { error: deleteError } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId);
  if (deleteError) {
    throw new Error(deleteError.message);
  }

  const { error: insertError } = await supabase
    .from("user_roles")
    .insert({ user_id: userId, role });
  if (insertError) {
    throw new Error(insertError.message);
  }
}

export async function updateEmployeeWithFallback(params: {
  userId: string;
  profile: EmployeeEditProfilePayload;
  role?: AppRole;
  profileChanged?: boolean;
  callerRoles?: readonly string[];
  callerUserId?: string | null;
  targetRoles?: readonly string[];
}): Promise<void> {
  const { userId, profile, role, profileChanged = true, callerRoles, callerUserId, targetRoles } = params;

  if (callerRoles) {
    const manageCheck = canManageTargetAccount({
      callerRoles,
      callerUserId,
      targetUserId: userId,
      targetRoles: targetRoles ?? [],
    });
    if (!manageCheck.allowed) {
      throw new Error(manageCheck.reason || "You do not have permission to edit this account.");
    }
    if (role) {
      const assignCheck = canAssignTargetRole(callerRoles, role);
      if (!assignCheck.allowed) {
        throw new Error(assignCheck.reason || "You do not have permission to assign this role.");
      }
    }
  }

  const { error: rpcError } = await supabase.rpc("update_employee", {
    _user_id: userId,
    _profile: profile as unknown as Json,
    _role: role,
  });
  if (!rpcError) return;
  if (!isMissingFunctionError(rpcError)) {
    throw new Error(rpcError.message);
  }

  let updatedRole = false;
  if (role) {
    await setPrimaryRoleWithFallback(userId, role);
    updatedRole = true;
  }

  if (!profileChanged) return;

  const { data: updatedProfiles, error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name: profile.display_name || null,
      phone: profile.phone || null,
      department: profile.department || null,
      job_title: profile.job_title || null,
      employee_status: profile.employee_status || "active",
      admin_notes: profile.admin_notes || null,
    })
    .eq("user_id", userId)
    .select("user_id");

  if (profileError) {
    throw new Error(
      updatedRole
        ? `Role updated, but profile update failed: ${profileError.message}`
        : profileError.message
    );
  }
  if (!updatedProfiles || updatedProfiles.length === 0) {
    throw new Error(
      updatedRole
        ? "Role updated, but profile details require Owner permission or latest database migration."
        : "Employee profile could not be updated with current permissions (requires Owner access or latest migration)."
    );
  }
}

export async function fetchAssignedLeadTotalsWithFallback(
  signal?: AbortSignal
): Promise<Map<string, number>> {
  let rpcQuery = supabase.rpc("employee_assigned_lead_totals");
  if (signal) {
    rpcQuery = rpcQuery.abortSignal(signal);
  }
  const { data, error } = await rpcQuery;
  if (!error && data) {
    return new Map(Object.entries(data));
  }
  if (error && !isMissingFunctionError(error)) {
    throw error;
  }

  const totals = new Map<string, number>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    let pageQuery = supabase
      .from("leads")
      .select("assigned_to")
      .not("assigned_to", "is", null)
      .range(offset, offset + pageSize - 1);
    if (signal) {
      pageQuery = pageQuery.abortSignal(signal);
    }
    const { data: rows, error: rowsError } = await pageQuery;
    if (rowsError) throw rowsError;
    if (!rows || rows.length === 0) break;
    for (const row of rows) {
      if (!row.assigned_to) continue;
      totals.set(row.assigned_to, (totals.get(row.assigned_to) ?? 0) + 1);
    }
    if (rows.length < pageSize) break;
  }
  return totals;
}

export async function fetchDashboardSummaryWithFallback(): Promise<DashboardSummaryData> {
  const { data, error } = await supabase.rpc("crm_dashboard_summary");
  if (!error && data) {
    return data;
  }
  if (error && !isMissingFunctionError(error)) {
    throw error;
  }

  const [leadsRes, dealsRes, activitiesRes] = await Promise.all([
    supabase.from("leads").select("assigned_to, business_status, stage"),
    supabase.from("deals").select("stage, value"),
    supabase.from("activities").select("assigned_to, completed, task_status"),
  ]);

  if (leadsRes.error) throw leadsRes.error;
  if (dealsRes.error) throw dealsRes.error;
  if (activitiesRes.error) throw activitiesRes.error;

  const leads = leadsRes.data ?? [];
  const deals = dealsRes.data ?? [];
  const activities = activitiesRes.data ?? [];

  let assigned_leads = 0;
  let active_leads = 0;
  let no_go_leads = 0;
  let done_leads = 0;

  for (const lead of leads) {
    if (lead.assigned_to) assigned_leads += 1;
    const bs = lead.business_status || "";
    const stage = lead.stage || "";
    if ((bs === "" || bs === "active") && stage !== "lost") {
      active_leads += 1;
    } else if (bs === "no-go") {
      no_go_leads += 1;
    } else if (bs === "done") {
      done_leads += 1;
    }
  }

  let open_deals = 0;
  let pipeline = 0;
  let won_revenue = 0;

  for (const deal of deals) {
    const val = Number(deal.value) || 0;
    if (deal.stage === "closed_won") {
      won_revenue += val;
    } else if (deal.stage !== "closed_lost") {
      open_deals += 1;
      pipeline += val;
    }
  }

  const by_employee: Record<string, { total: number; completed: number }> = {};
  let completed_tasks = 0;

  for (const act of activities) {
    const status = act.task_status || (act.completed ? "completed" : "pending");
    const done = status === "completed";
    if (done) completed_tasks += 1;
    if (act.assigned_to) {
      const bucket = by_employee[act.assigned_to] ?? { total: 0, completed: 0 };
      bucket.total += 1;
      if (done) bucket.completed += 1;
      by_employee[act.assigned_to] = bucket;
    }
  }

  return {
    total_leads: leads.length,
    assigned_leads,
    active_leads,
    no_go_leads,
    done_leads,
    open_deals,
    pipeline,
    won_revenue,
    total_tasks: activities.length,
    completed_tasks,
    by_employee,
  };
}

export async function fetchEmployeeFollowupCountsWithFallback(
  day: string
): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("employee_followup_counts", { _day: day });
  if (!error) {
    return Object.fromEntries((data ?? []).map((row) => [row.employee_id, row.total]));
  }
  if (!isMissingFunctionError(error)) {
    throw new Error(error.message);
  }

  const { data: rows, error: leadsError } = await supabase
    .from("leads")
    .select("assigned_to, stage, status")
    .eq("next_call_date", day)
    .not("assigned_to", "is", null);

  if (leadsError) {
    throw new Error(leadsError.message);
  }

  const counts: Record<string, number> = {};
  for (const row of rows ?? []) {
    if (!row.assigned_to) continue;
    const stage = String(row.stage || "").toLowerCase();
    const status = String(row.status || "").toLowerCase();
    if (stage === "lost" || stage === "converted") continue;
    if (status === "lost" || status === "converted") continue;
    counts[row.assigned_to] = (counts[row.assigned_to] ?? 0) + 1;
  }
  return counts;
}

export async function decideLeadAssignmentWithFallback(params: {
  recipient: string;
  ids: string[];
  day: string;
  expected: number;
  action: "assign" | "call";
}): Promise<number> {
  const { recipient, ids, day, expected, action } = params;
  const { data, error } = await supabase.rpc("decide_lead_assignment", {
    _recipient: recipient,
    _ids: ids,
    _day: day,
    _expected: expected,
    _action: action,
  });
  if (!error) {
    return Number(data ?? 0);
  }
  if (!isMissingFunctionError(error)) {
    throw new Error(error.message);
  }

  if (action === "call") {
    if (expected === 0) {
      throw new Error("No follow-ups scheduled for this date.");
    }
    const { error: notifError } = await supabase.from("notifications").insert({
      user_id: recipient,
      title: "Call your follow-ups",
      message: `Please call your ${expected} follow-up(s) scheduled for ${day}.`,
    });
    if (notifError) {
      throw new Error(notifError.message);
    }
    return 0;
  }

  const { data: existingRows, error: fetchError } = await supabase
    .from("leads")
    .select("id, assigned_to")
    .in("id", ids);
  if (fetchError) {
    throw new Error(fetchError.message);
  }

  const toAssign = (existingRows ?? [])
    .filter((row) => row.assigned_to !== recipient)
    .map((row) => row.id);

  if (toAssign.length > 0) {
    const { error: updateError } = await supabase
      .from("leads")
      .update({
        assigned_to: recipient,
        assign_date: new Date().toISOString(),
        in_shared_pool: false,
        claimed_from_pool: false,
      })
      .in("id", toAssign);
    if (updateError) {
      throw new Error(updateError.message);
    }

    await supabase.from("notifications").insert({
      user_id: recipient,
      title: "New leads assigned",
      message: `Please work on the ${toAssign.length} new lead(s) assigned to you for ${day}.`,
    });
  }

  return toAssign.length;
}
