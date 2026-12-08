import { describe, expect, it } from "vitest";
import {
  extractProjectManagerIdentity,
  isProjectManagerMatch,
  isProjectVisibleToUser,
  isTaskAssignedToUser,
} from "@/lib/projectAccess";
import {
  buildManagerWorkloadGroups,
  isSalesMember,
  UNASSIGNED_KEY,
  type AdminDepartmentRow,
  type AdminDirectoryMember,
  type AdminProjectRow,
  type AdminTaskRow,
} from "@/lib/adminDashboard";

describe("projectAccess", () => {
  it("extracts project manager identity without falling back to a default manager", () => {
    expect(extractProjectManagerIdentity(null)).toEqual({
      name: "",
      email: "",
      phone: "",
      userId: "",
    });
    expect(
      extractProjectManagerIdentity(
        JSON.stringify({ name: "Tripti", email: "Tripti@BanegaBrand.com", phone: "999" }),
      ),
    ).toEqual({
      name: "Tripti",
      email: "tripti@banegabrand.com",
      phone: "999",
      userId: "",
    });
    expect(extractProjectManagerIdentity("11111111-2222-3333-4444-555555555555").userId).toBe(
      "11111111-2222-3333-4444-555555555555",
    );
  });

  it("matches project manager by email, userId, or display name", () => {
    const pmJson = JSON.stringify({ name: "Rohan", email: "rohan@banegabrand.com" });
    expect(
      isProjectManagerMatch({
        projectManagerRaw: pmJson,
        userEmail: "ROHAN@banegabrand.com",
      }),
    ).toBe(true);

    expect(
      isProjectManagerMatch({
        projectManagerRaw: pmJson,
        userEmail: "other@banegabrand.com",
        userNames: ["Other User"],
      }),
    ).toBe(false);
  });

  it("restricts non-admin project visibility to assigned projects only", () => {
    const base = {
      projectId: "proj-1",
      projectManagerRaw: JSON.stringify({ name: "Rohan", email: "rohan@banegabrand.com" }),
      userId: "user-2",
      userEmail: "neha@banegabrand.com",
      userNames: ["Neha"],
    };

    expect(isProjectVisibleToUser({ ...base, isAdmin: true })).toBe(true);
    expect(isProjectVisibleToUser({ ...base, isAdmin: false })).toBe(false);
    expect(
      isProjectVisibleToUser({
        ...base,
        isAdmin: false,
        assignedTaskProjectIds: new Set(["proj-1"]),
      }),
    ).toBe(true);
    expect(
      isProjectVisibleToUser({
        ...base,
        isAdmin: false,
        assignedDeptProjectIds: new Set(["proj-1"]),
      }),
    ).toBe(true);
  });

  it("matches task assignment by userId or email", () => {
    expect(
      isTaskAssignedToUser({
        assignedTo: "u-1",
        assignedToEmail: null,
        userId: "u-1",
        userEmail: "a@b.com",
      }),
    ).toBe(true);
    expect(
      isTaskAssignedToUser({
        assignedTo: null,
        assignedToEmail: "Neha@BanegaBrand.com",
        userId: "u-2",
        userEmail: "neha@banegabrand.com",
      }),
    ).toBe(true);
    expect(
      isTaskAssignedToUser({
        assignedTo: "u-1",
        assignedToEmail: "rohan@banegabrand.com",
        userId: "u-2",
        userEmail: "neha@banegabrand.com",
      }),
    ).toBe(false);
  });
});

describe("buildManagerWorkloadGroups", () => {
  const members: AdminDirectoryMember[] = [
    { userId: "u-1", name: "Rohan", email: "rohan@banegabrand.com", roleLabel: "Manager" },
    { userId: "u-2", name: "Neha", email: "neha@banegabrand.com", roleLabel: "Employee" },
  ];

  const projects: AdminProjectRow[] = [
    {
      id: "p-1",
      project_id: "PRJ-101",
      name: "Aroma Brand",
      brand_name: "Aroma",
      status: "active",
      current_stage: "logo",
      priority: "high",
      completion_percentage: 40,
      expected_launch_date: "2026-12-20",
      project_manager: JSON.stringify({ name: "Rohan", email: "rohan@banegabrand.com" }),
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: "p-2",
      project_id: "PRJ-102",
      name: "Unassigned Brand",
      brand_name: null,
      status: "active",
      current_stage: "docs",
      priority: "medium",
      completion_percentage: 0,
      expected_launch_date: null,
      project_manager: null,
      created_at: "2026-12-02T00:00:00Z",
    },
  ];

  const tasks: AdminTaskRow[] = [
    {
      id: "t-1",
      project_id: "p-1",
      task_name: "Design Logo",
      description: null,
      department: "Branding",
      status: "in_progress",
      priority: "high",
      due_date: "2026-12-05",
      assigned_to: "u-2",
      assigned_to_email: "neha@banegabrand.com",
      assigned_to_name: "Neha",
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: "t-2",
      project_id: "p-1",
      task_name: "Approve Mockup",
      description: null,
      department: "Creative",
      status: "completed",
      priority: "medium",
      due_date: "2026-12-03",
      assigned_to: "u-1",
      assigned_to_email: "rohan@banegabrand.com",
      assigned_to_name: "Rohan",
      created_at: "2026-12-01T00:00:00Z",
    },
  ];

  const departments: AdminDepartmentRow[] = [];

  it("groups projects and tasks by manager and tracks unassigned items", () => {
    const groups = buildManagerWorkloadGroups({
      projects,
      tasks,
      departments,
      members,
      todayIsoDate: "2026-12-08",
    });

    const rohan = groups.find((g) => g.email === "rohan@banegabrand.com");
    const neha = groups.find((g) => g.email === "neha@banegabrand.com");
    const unassigned = groups.find((g) => g.key === UNASSIGNED_KEY);

    expect(rohan?.stats.projectCount).toBe(1);
    expect(rohan?.projects[0].roles).toContain("Project Manager");
    expect(rohan?.stats.completedTasks).toBe(1);

    expect(neha?.stats.projectCount).toBe(1);
    expect(neha?.projects[0].roles).toContain("Task Assignee");
    expect(neha?.stats.overdueTasks).toBe(1);
    expect(neha?.stats.inProgressTasks).toBe(1);

    expect(unassigned?.stats.projectCount).toBe(1);
    expect(unassigned?.projects[0].project.id).toBe("p-2");
  });

  it("identifies Sales and Telecalling members so they can be excluded from project employee lists", () => {
    expect(isSalesMember({ department: "Sales" })).toBe(true);
    expect(isSalesMember({ department: "Telecalling" })).toBe(true);
    expect(isSalesMember({ roles: ["telecaller"] })).toBe(true);
    expect(isSalesMember({ jobTitle: "Sales Executive" })).toBe(true);
    expect(isSalesMember({ department: "Branding", roleLabel: "Manager" })).toBe(false);
  });
});

