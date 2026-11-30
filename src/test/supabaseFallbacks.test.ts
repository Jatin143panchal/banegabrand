import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

import {
  decideLeadAssignmentWithFallback,
  fetchAssignedLeadTotalsWithFallback,
  fetchDashboardSummaryWithFallback,
  fetchEmployeeFollowupCountsWithFallback,
  isMissingFunctionError,
  isMissingTableError,
  setPrimaryRoleWithFallback,
  updateEmployeeWithFallback,
} from "@/lib/supabaseFallbacks";

describe("supabase RPC fallbacks", () => {
  it("detects PostgREST and Postgres missing-table errors without retrying", () => {
    expect(isMissingTableError({ code: "PGRST205", message: "Could not find the table 'public.project_tasks' in the schema cache" })).toBe(true);
    expect(isMissingTableError({ code: "42P01", message: "relation \"project_tasks\" does not exist" })).toBe(true);
    expect(isMissingTableError({ code: "500", message: "Internal error" })).toBe(false);
    expect(isMissingTableError(null)).toBe(false);
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("detects missing RPC schema cache and Postgres function errors accurately", () => {
    expect(
      isMissingFunctionError({
        code: "PGRST202",
        message: "Could not find the function public.update_employee(_profile, _role, _user_id) in the schema cache",
      })
    ).toBe(true);
    expect(isMissingFunctionError({ code: "42883", message: "function public.foo() does not exist" })).toBe(true);
    expect(isMissingFunctionError({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingFunctionError(null)).toBe(false);
  });

  it("falls back to direct profiles and user_roles updates when update_employee and set_user_primary_role are missing", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function in the schema cache",
      },
    });

    const profileSelectMock = vi.fn().mockResolvedValue({ data: [{ user_id: "user-1" }], error: null });
    const profileEqMock = vi.fn().mockReturnValue({ select: profileSelectMock });
    const profileUpdateMock = vi.fn().mockReturnValue({ eq: profileEqMock });

    const roleDeleteEqMock = vi.fn().mockResolvedValue({ error: null });
    const roleDeleteMock = vi.fn().mockReturnValue({ eq: roleDeleteEqMock });
    const roleInsertMock = vi.fn().mockResolvedValue({ error: null });

    fromMock.mockImplementation((table: string) => {
      if (table === "profiles") {
        return { update: profileUpdateMock };
      }
      if (table === "user_roles") {
        return { delete: roleDeleteMock, insert: roleInsertMock };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    await updateEmployeeWithFallback({
      userId: "user-1",
      profile: {
        display_name: "Sushil",
        phone: "",
        department: "Sales",
        job_title: "",
        employee_status: "active",
        admin_notes: "",
      },
      role: "admin",
    });

    expect(rpcMock).toHaveBeenNthCalledWith(1, "update_employee", expect.objectContaining({ _user_id: "user-1", _role: "admin" }));
    expect(rpcMock).toHaveBeenNthCalledWith(2, "set_user_primary_role", { _user_id: "user-1", _role: "admin" });
    expect(roleDeleteEqMock).toHaveBeenCalledWith("user_id", "user-1");
    expect(roleInsertMock).toHaveBeenCalledWith({ user_id: "user-1", role: "admin" });
    expect(profileUpdateMock).toHaveBeenCalledWith({
      display_name: "Sushil",
      phone: null,
      department: "Sales",
      job_title: null,
      employee_status: "active",
      admin_notes: null,
    });
  });

  it("updates role cleanly without touching profiles when profileChanged is false", async () => {
    rpcMock.mockImplementation((fnName: string) => {
      if (fnName === "update_employee") {
        return Promise.resolve({
          data: null,
          error: { code: "PGRST202", message: "Could not find the function in the schema cache" },
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    await updateEmployeeWithFallback({
      userId: "user-3",
      profile: {
        display_name: "Sushil",
        phone: "",
        department: "",
        job_title: "",
        employee_status: "active",
        admin_notes: "",
      },
      role: "admin",
      profileChanged: false,
    });

    expect(rpcMock).toHaveBeenNthCalledWith(2, "set_user_primary_role", { _user_id: "user-3", _role: "admin" });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("blocks Admin callers from editing another Admin or promoting to Admin", async () => {
    await expect(
      updateEmployeeWithFallback({
        userId: "admin-2",
        profile: {
          display_name: "Other Admin",
          phone: "",
          department: "",
          job_title: "",
          employee_status: "active",
          admin_notes: "",
        },
        role: "employee",
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetRoles: ["admin"],
      })
    ).rejects.toThrow("Only the Owner can edit or remove another Admin account.");

    await expect(
      updateEmployeeWithFallback({
        userId: "emp-1",
        profile: {
          display_name: "Employee",
          phone: "",
          department: "",
          job_title: "",
          employee_status: "active",
          admin_notes: "",
        },
        role: "admin",
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetRoles: ["employee"],
      })
    ).rejects.toThrow("Only the Owner can assign or promote to the Admin role.");

    expect(rpcMock).not.toHaveBeenCalled();
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("uses set_user_primary_role RPC cleanly when available", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    await setPrimaryRoleWithFallback("user-2", "employee");
    expect(rpcMock).toHaveBeenCalledWith("set_user_primary_role", { _user_id: "user-2", _role: "employee" });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("computes assigned lead totals via table fallback when employee_assigned_lead_totals is missing", async () => {
    rpcMock.mockReturnValue({
      abortSignal: () =>
        Promise.resolve({
          data: null,
          error: { code: "PGRST202", message: "Could not find the function public.employee_assigned_lead_totals in the schema cache" },
        }),
    });

    const rangeMock = vi.fn().mockResolvedValue({
      data: [{ assigned_to: "u1" }, { assigned_to: "u1" }, { assigned_to: "u2" }],
      error: null,
    });
    const notMock = vi.fn().mockReturnValue({ range: rangeMock });
    const selectMock = vi.fn().mockReturnValue({ not: notMock });
    fromMock.mockReturnValue({ select: selectMock });

    const totals = await fetchAssignedLeadTotalsWithFallback();
    expect(totals.get("u1")).toBe(2);
    expect(totals.get("u2")).toBe(1);
  });

  it("computes dashboard summary via table fallback when crm_dashboard_summary is missing", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.crm_dashboard_summary in the schema cache" },
    });

    fromMock.mockImplementation((table: string) => {
      if (table === "leads") {
        return {
          select: () =>
            Promise.resolve({
              data: [
                { assigned_to: "u1", business_status: "active", stage: "ringing" },
                { assigned_to: "u1", business_status: "active", stage: "lost" },
                { assigned_to: null, business_status: "done", stage: "converted" },
              ],
              error: null,
            }),
        };
      }
      if (table === "deals") {
        return {
          select: () =>
            Promise.resolve({
              data: [
                { stage: "closed_won", value: 100000 },
                { stage: "negotiation", value: 50000 },
              ],
              error: null,
            }),
        };
      }
      if (table === "activities") {
        return {
          select: () =>
            Promise.resolve({
              data: [
                { assigned_to: "u1", completed: true, task_status: "completed" },
                { assigned_to: "u1", completed: false, task_status: "pending" },
              ],
              error: null,
            }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const summary = await fetchDashboardSummaryWithFallback();
    expect(summary).toEqual({
      total_leads: 3,
      assigned_leads: 2,
      active_leads: 1,
      no_go_leads: 0,
      done_leads: 1,
      open_deals: 1,
      pipeline: 50000,
      won_revenue: 100000,
      total_tasks: 2,
      completed_tasks: 1,
      by_employee: { u1: { total: 2, completed: 1 } },
    });
  });

  it("computes employee followup counts via leads table fallback when RPC is missing", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.employee_followup_counts(_day) in the schema cache" },
    });

    const notMock = vi.fn().mockResolvedValue({
      data: [
        { assigned_to: "emp-1", stage: "interested", status: "active" },
        { assigned_to: "emp-1", stage: "lost", status: "active" },
        { assigned_to: "emp-1", stage: "follow_up", status: "converted" },
        { assigned_to: "emp-2", stage: "new", status: null },
      ],
      error: null,
    });
    const eqMock = vi.fn().mockReturnValue({ not: notMock });
    fromMock.mockReturnValue({
      select: () => ({ eq: eqMock }),
    });

    const counts = await fetchEmployeeFollowupCountsWithFallback("2026-11-27");
    expect(counts).toEqual({ "emp-1": 1, "emp-2": 1 });
  });

  it("assigns leads via table fallback when decide_lead_assignment RPC is missing", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.decide_lead_assignment in the schema cache" },
    });

    const selectInMock = vi.fn().mockResolvedValue({
      data: [
        { id: "l1", assigned_to: null },
        { id: "l2", assigned_to: "emp-1" },
        { id: "l3", assigned_to: "emp-2" },
      ],
      error: null,
    });
    const updateInMock = vi.fn().mockResolvedValue({ error: null });
    const notifInsertMock = vi.fn().mockResolvedValue({ error: null });

    fromMock.mockImplementation((table: string) => {
      if (table === "leads") {
        return {
          select: () => ({ in: selectInMock }),
          update: () => ({ in: updateInMock }),
        };
      }
      if (table === "notifications") {
        return { insert: notifInsertMock };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const changed = await decideLeadAssignmentWithFallback({
      recipient: "emp-1",
      ids: ["l1", "l2", "l3"],
      day: "2026-11-27",
      expected: 0,
      action: "assign",
    });

    expect(changed).toBe(2);
    expect(updateInMock).toHaveBeenCalledWith("id", ["l1", "l3"]);
    expect(notifInsertMock).toHaveBeenCalled();
  });
});
