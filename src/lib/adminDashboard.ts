import { extractProjectManagerIdentity } from "@/lib/projectAccess";

export interface AdminProjectRow {
  id: string;
  project_id: string;
  name: string;
  brand_name: string | null;
  status: string;
  current_stage: string;
  priority: string;
  completion_percentage: number;
  expected_launch_date: string | null;
  project_manager: string | null;
  created_at: string;
}

export interface AdminTaskRow {
  id: string;
  project_id: string;
  task_name: string;
  description: string | null;
  department: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  assigned_to: string | null;
  assigned_to_email: string | null;
  assigned_to_name: string | null;
  created_at: string;
}

export interface AdminDepartmentRow {
  id: string;
  project_id: string;
  name: string;
  manager_email: string | null;
  manager_name: string | null;
  status: string;
  progress: number;
}

export interface AdminDirectoryMember {
  userId?: string | null;
  name: string;
  email: string;
  phone?: string | null;
  roleLabel?: string | null;
  department?: string | null;
  jobTitle?: string | null;
  roles?: readonly string[];
}

export interface ManagerProjectEntry {
  project: AdminProjectRow;
  roles: string[];
  taskCountForManager: number;
}

export interface ManagerTaskEntry {
  task: AdminTaskRow;
  projectName: string;
  projectCode: string;
  isOverdue: boolean;
}

export interface ManagerWorkloadGroup {
  key: string;
  isUnassigned: boolean;
  name: string;
  email: string;
  phone: string;
  roleLabel: string;
  department: string;
  departments: string[];
  projects: ManagerProjectEntry[];
  tasks: ManagerTaskEntry[];
  stats: {
    projectCount: number;
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
  };
}

const SALES_KEYWORDS = ["sales", "telecalling", "telecaller", "salesperson"];

export function parseDepartments(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,;]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function isSalesText(val: string | null | undefined): boolean {
  const norm = (val || "").trim().toLowerCase();
  if (!norm) return false;
  return SALES_KEYWORDS.some((kw) => norm === kw || norm.includes(kw));
}

export function isSalesMember(member: {
  department?: string | null;
  roleLabel?: string | null;
  jobTitle?: string | null;
  roles?: readonly string[];
}): boolean {
  if (isSalesText(member.roleLabel) || isSalesText(member.jobTitle)) return true;
  if ((member.roles ?? []).some((r) => isSalesText(r))) return true;

  const depts = parseDepartments(member.department);
  if (depts.length > 0) {
    // Exclude only if every assigned department is a Sales/Telecalling department
    return depts.every((d) => isSalesText(d));
  }
  return false;
}

export const UNASSIGNED_KEY = "__unassigned__";

export function normalizeTaskStatus(status: string | null | undefined): string {
  return (status || "not_started").trim().toLowerCase();
}

export function isTaskOverdue(
  task: Pick<AdminTaskRow, "status" | "due_date">,
  todayIsoDate: string,
): boolean {
  const st = normalizeTaskStatus(task.status);
  if (st === "completed" || !task.due_date) return false;
  return task.due_date.slice(0, 10) < todayIsoDate;
}

export function buildManagerWorkloadGroups(params: {
  projects: AdminProjectRow[];
  tasks: AdminTaskRow[];
  departments: AdminDepartmentRow[];
  members: AdminDirectoryMember[];
  todayIsoDate: string;
}): ManagerWorkloadGroup[] {
  const { projects, tasks, departments, members, todayIsoDate } = params;

  const groups = new Map<string, ManagerWorkloadGroup>();
  const emailByUserId = new Map<string, string>();
  const keyByName = new Map<string, string>();

  const ensureGroup = (
    key: string,
    seed: { name?: string; email?: string; phone?: string; roleLabel?: string; department?: string },
  ): ManagerWorkloadGroup => {
    const existing = groups.get(key);
    if (existing) {
      if (!existing.name && seed.name) existing.name = seed.name;
      if (!existing.email && seed.email) existing.email = seed.email;
      if (!existing.phone && seed.phone) existing.phone = seed.phone;
      if (!existing.roleLabel && seed.roleLabel) existing.roleLabel = seed.roleLabel;
      if (!existing.department && seed.department) existing.department = seed.department;
      for (const d of parseDepartments(seed.department)) {
        if (!existing.departments.some((x) => x.toLowerCase() === d.toLowerCase())) {
          existing.departments.push(d);
        }
      }
      return existing;
    }
    const created: ManagerWorkloadGroup = {
      key,
      isUnassigned: key === UNASSIGNED_KEY,
      name: seed.name || seed.email || (key === UNASSIGNED_KEY ? "Unassigned" : "Team Member"),
      email: seed.email || "",
      phone: seed.phone || "",
      roleLabel: seed.roleLabel || "",
      department: seed.department || "",
      departments: parseDepartments(seed.department),
      projects: [],
      tasks: [],
      stats: {
        projectCount: 0,
        totalTasks: 0,
        pendingTasks: 0,
        inProgressTasks: 0,
        completedTasks: 0,
        overdueTasks: 0,
      },
    };
    groups.set(key, created);
    return created;
  };

  for (const m of members) {
    const email = (m.email || "").trim().toLowerCase();
    const name = (m.name || "").trim();
    const key = email || (name ? `name:${name.toLowerCase()}` : "");
    if (!key) continue;
    ensureGroup(key, {
      name: name || email,
      email,
      phone: m.phone || "",
      roleLabel: m.roleLabel || m.department || "Employee",
      department: m.department || "",
    });
    if (m.userId && email) {
      emailByUserId.set(m.userId, email);
    }
    if (name) {
      keyByName.set(name.toLowerCase(), key);
    }
  }

  const projectById = new Map<string, AdminProjectRow>();
  for (const p of projects) {
    projectById.set(p.id, p);
  }

  const deptsByProject = new Map<string, AdminDepartmentRow[]>();
  for (const d of departments) {
    const list = deptsByProject.get(d.project_id) ?? [];
    list.push(d);
    deptsByProject.set(d.project_id, list);
  }

  const resolveKey = (opts: {
    email?: string | null;
    userId?: string | null;
    name?: string | null;
  }): { key: string; email: string; name: string } => {
    const emailNorm = (opts.email || "").trim().toLowerCase();
    if (emailNorm) {
      return { key: emailNorm, email: emailNorm, name: (opts.name || "").trim() };
    }
    if (opts.userId && emailByUserId.has(opts.userId)) {
      const mapped = emailByUserId.get(opts.userId)!;
      return { key: mapped, email: mapped, name: (opts.name || "").trim() };
    }
    const nameNorm = (opts.name || "").trim().toLowerCase();
    if (nameNorm && keyByName.has(nameNorm)) {
      const mappedKey = keyByName.get(nameNorm)!;
      const g = groups.get(mappedKey);
      return { key: mappedKey, email: g?.email || "", name: (opts.name || "").trim() };
    }
    if (nameNorm) {
      return { key: `name:${nameNorm}`, email: "", name: (opts.name || "").trim() };
    }
    if (opts.userId) {
      return { key: `uid:${opts.userId}`, email: "", name: (opts.name || "").trim() || opts.userId };
    }
    return { key: UNASSIGNED_KEY, email: "", name: "Unassigned" };
  };

  const addProjectToGroup = (
    groupKey: string,
    seed: { name?: string; email?: string; phone?: string },
    project: AdminProjectRow,
    role: string,
  ) => {
    const group = ensureGroup(groupKey, seed);
    const existing = group.projects.find((entry) => entry.project.id === project.id);
    if (existing) {
      if (!existing.roles.includes(role)) existing.roles.push(role);
    } else {
      group.projects.push({
        project,
        roles: [role],
        taskCountForManager: 0,
      });
    }
  };

  for (const project of projects) {
    const pm = extractProjectManagerIdentity(project.project_manager);
    let assignedSomewhere = false;

    if (pm.email || pm.userId || pm.name) {
      const resolved = resolveKey({
        email: pm.email,
        userId: pm.userId,
        name: pm.name,
      });
      if (resolved.key !== UNASSIGNED_KEY) {
        addProjectToGroup(
          resolved.key,
          { name: pm.name || resolved.name, email: resolved.email, phone: pm.phone },
          project,
          "Project Manager",
        );
        assignedSomewhere = true;
      }
    }

    const projDepts = deptsByProject.get(project.id) ?? [];
    for (const dept of projDepts) {
      if (!dept.manager_email && !dept.manager_name) continue;
      const resolved = resolveKey({
        email: dept.manager_email,
        name: dept.manager_name,
      });
      if (resolved.key !== UNASSIGNED_KEY) {
        addProjectToGroup(
          resolved.key,
          { name: dept.manager_name || resolved.name, email: resolved.email, department: dept.name },
          project,
          `Dept: ${dept.name}`,
        );
        assignedSomewhere = true;
      }
    }

    if (!assignedSomewhere) {
      addProjectToGroup(UNASSIGNED_KEY, { name: "Unassigned" }, project, "No Manager");
    }
  }

  for (const task of tasks) {
    const resolved = resolveKey({
      email: task.assigned_to_email,
      userId: task.assigned_to,
      name: task.assigned_to_name,
    });
    const group = ensureGroup(resolved.key, {
      name: task.assigned_to_name || resolved.name,
      email: resolved.email,
    });
    const proj = projectById.get(task.project_id);
    const overdue = isTaskOverdue(task, todayIsoDate);

    group.tasks.push({
      task,
      projectName: proj?.name || "Unknown Project",
      projectCode: proj?.project_id || "",
      isOverdue: overdue,
    });

    if (proj && resolved.key !== UNASSIGNED_KEY) {
      addProjectToGroup(
        resolved.key,
        { name: task.assigned_to_name || resolved.name, email: resolved.email },
        proj,
        "Task Assignee",
      );
      const projEntry = group.projects.find((entry) => entry.project.id === proj.id);
      if (projEntry) projEntry.taskCountForManager += 1;
    }
  }

  const result: ManagerWorkloadGroup[] = [];
  for (const group of groups.values()) {
    let completed = 0;
    let inProgress = 0;
    let pending = 0;
    let overdue = 0;

    for (const t of group.tasks) {
      const st = normalizeTaskStatus(t.task.status);
      if (st === "completed") completed += 1;
      else if (st === "in_progress") inProgress += 1;
      else pending += 1;
      if (t.isOverdue) overdue += 1;
    }

    group.stats = {
      projectCount: group.projects.length,
      totalTasks: group.tasks.length,
      pendingTasks: pending,
      inProgressTasks: inProgress,
      completedTasks: completed,
      overdueTasks: overdue,
    };

    group.projects.sort((a, b) => a.project.name.localeCompare(b.project.name));
    group.tasks.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return (a.task.due_date || "9999-12-31").localeCompare(b.task.due_date || "9999-12-31");
    });

    result.push(group);
  }

  result.sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
    const scoreA = a.stats.projectCount * 10 + a.stats.totalTasks;
    const scoreB = b.stats.projectCount * 10 + b.stats.totalTasks;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.name.localeCompare(b.name);
  });

  return result;
}

