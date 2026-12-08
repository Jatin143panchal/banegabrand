import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAllProfiles } from "@/hooks/useAdmin";
import { formatRoleLabel } from "@/lib/roles";
import { crmToday } from "@/lib/followups";
import { extractProjectManagerIdentity } from "@/lib/projectAccess";
import {
  buildManagerWorkloadGroups,
  isSalesMember,
  isTaskOverdue,
  normalizeTaskStatus,
  UNASSIGNED_KEY,
  type AdminDepartmentRow,
  type AdminDirectoryMember,
  type AdminProjectRow,
  type AdminTaskRow,
  type ManagerWorkloadGroup,
} from "@/lib/adminDashboard";
import { StatCard } from "@/components/StatCard";
import { useConfirm } from "@/components/ConfirmDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FolderKanban,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

interface ItTeamRow {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  department: string | null;
  active: boolean;
}

const TASK_STATUS_OPTIONS = [
  { value: "not_started", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "on_hold", label: "On Hold" },
] as const;

function getTaskStatusBadgeClass(status: string | null | undefined, overdue: boolean): string {
  if (overdue) return "bg-red-100 text-red-800 border-red-200";
  const st = normalizeTaskStatus(status);
  if (st === "completed") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (st === "in_progress") return "bg-sky-100 text-sky-800 border-sky-200";
  if (st === "on_hold") return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-slate-100 text-slate-800 border-slate-200";
}

function getProjectStatusBadgeClass(status: string | null | undefined): string {
  const st = (status || "active").trim().toLowerCase();
  if (st === "active") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (st === "launch" || st === "launched") return "bg-orange-100 text-orange-800 border-orange-200";
  if (st === "on_hold") return "bg-amber-100 text-amber-800 border-amber-200";
  if (st === "cancelled" || st === "refund") return "bg-red-100 text-red-800 border-red-200";
  return "bg-slate-100 text-slate-800 border-slate-200";
}

function isHiddenProjectStatus(status: string | null | undefined): boolean {
  const st = (status || "").trim().toLowerCase();
  return st === "cancelled" || st === "canceled" || st === "refund" || st === "refunded";
}

function compareProjectsByPriority(a: AdminProjectRow, b: AdminProjectRow): number {
  const stA = (a.status || "").trim().toLowerCase();
  const stB = (b.status || "").trim().toLowerCase();
  const activeA = stA === "active" ? 0 : 1;
  const activeB = stB === "active" ? 0 : 1;
  if (activeA !== activeB) return activeA - activeB;

  const delA = (a.expected_launch_date || "").slice(0, 10);
  const delB = (b.expected_launch_date || "").slice(0, 10);
  if (delA && delB && delA !== delB) return delA.localeCompare(delB);
  if (delA && !delB) return -1;
  if (!delA && delB) return 1;

  const prioRank = (p: string | null | undefined) => {
    const v = (p || "medium").trim().toLowerCase();
    if (v === "urgent") return 0;
    if (v === "high") return 1;
    if (v === "medium") return 2;
    return 3;
  };
  const pDiff = prioRank(a.priority) - prioRank(b.priority);
  if (pDiff !== 0) return pDiff;

  return a.name.localeCompare(b.name);
}

function getPriorityBadgeClass(priority: string | null | undefined): string {
  const p = (priority || "medium").trim().toLowerCase();
  if (p === "high" || p === "urgent") return "bg-red-100 text-red-800 border-red-200";
  if (p === "low") return "bg-slate-100 text-slate-700 border-slate-200";
  return "bg-amber-100 text-amber-800 border-amber-200";
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirmAction = useConfirm();
  const { data: profiles = [] } = useAllProfiles();
  const today = crmToday();

  const [search, setSearch] = useState("");
  const [selectedManagerKey, setSelectedManagerKey] = useState<string>("all");
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>("all");
  const [groupByRole, setGroupByRole] = useState<boolean>(true);
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"managers" | "projects" | "tasks">("managers");
  const [expandedManagers, setExpandedManagers] = useState<Record<string, boolean>>({});
  const [expandAllManagers, setExpandAllManagers] = useState<boolean>(false);
  const [showCharts, setShowCharts] = useState<boolean>(true);
  const [clearingAllTasks, setClearingAllTasks] = useState<boolean>(false);

  // Assign / Create Task dialog
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [newTask, setNewTask] = useState({
    project_id: "",
    task_name: "",
    description: "",
    department: "",
    priority: "medium",
    due_date: "",
    assignee_email: "",
  });

  // Assign Project Manager dialog (from project row)
  const [assignPmProject, setAssignPmProject] = useState<AdminProjectRow | null>(null);
  const [assignPmEmail, setAssignPmEmail] = useState<string>("");
  const [savingPm, setSavingPm] = useState(false);

  // Assign Project to Employee dialog (from manager/employee card)
  const [assignProjForMember, setAssignProjForMember] = useState<ManagerWorkloadGroup | null>(null);
  const [assignProjId, setAssignProjId] = useState<string>("");
  const [savingProjForMember, setSavingProjForMember] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: ["admin-dashboard", "workload"],
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const [projectsRes, tasksRes, deptsRes, teamRes, profilesRes, rolesRes] = await Promise.all([
        supabase
          .from("projects")
          .select(
            "id, project_id, name, brand_name, status, current_stage, priority, completion_percentage, expected_launch_date, project_manager, created_at",
          )
          .order("created_at", { ascending: false })
          .abortSignal(signal),
        supabase
          .from("project_tasks")
          .select(
            "id, project_id, task_name, description, department, status, priority, due_date, assigned_to, assigned_to_email, assigned_to_name, created_at",
          )
          .order("due_date", { ascending: true, nullsFirst: false })
          .abortSignal(signal),
        supabase
          .from("project_departments")
          .select("id, project_id, name, manager_email, manager_name, status, progress")
          .abortSignal(signal),
        supabase
          .from("it_team_members")
          .select("id, name, email, phone, role, department, active")
          .eq("active", true)
          .order("name")
          .abortSignal(signal),
        supabase
          .from("profiles")
          .select("user_id, display_name, email, phone, department, job_title, employee_status")
          .abortSignal(signal),
        supabase
          .from("user_roles")
          .select("user_id, role")
          .abortSignal(signal),
      ]);

      if (projectsRes.error) throw projectsRes.error;
      if (tasksRes.error) throw tasksRes.error;

      return {
        projects: (projectsRes.data ?? []) as AdminProjectRow[],
        tasks: (tasksRes.data ?? []) as AdminTaskRow[],
        departments: deptsRes.error ? [] : ((deptsRes.data ?? []) as AdminDepartmentRow[]),
        itTeam: teamRes.error ? [] : ((teamRes.data ?? []) as ItTeamRow[]),
        richProfiles: profilesRes.error
          ? []
          : ((profilesRes.data ?? []) as {
              user_id: string;
              display_name: string | null;
              email: string | null;
              phone: string | null;
              department: string | null;
              job_title: string | null;
              employee_status: string | null;
            }[]),
        userRoles: rolesRes.error
          ? []
          : ((rolesRes.data ?? []) as { user_id: string; role: string }[]),
      };
    },
  });

  const projects = useMemo(
    () =>
      (dashboardQuery.data?.projects ?? [])
        .filter((p) => !isHiddenProjectStatus(p.status))
        .sort(compareProjectsByPriority),
    [dashboardQuery.data?.projects],
  );
  const tasks = dashboardQuery.data?.tasks ?? [];
  const departments = dashboardQuery.data?.departments ?? [];
  const itTeam = dashboardQuery.data?.itTeam ?? [];
  const richProfiles = dashboardQuery.data?.richProfiles ?? [];
  const userRoles = dashboardQuery.data?.userRoles ?? [];

  const directoryMembers = useMemo<AdminDirectoryMember[]>(() => {
    const rolesByUserId = new Map<string, string[]>();
    for (const r of userRoles) {
      const list = rolesByUserId.get(r.user_id) ?? [];
      list.push(r.role);
      rolesByUserId.set(r.user_id, list);
    }

    const byEmail = new Map<string, AdminDirectoryMember>();

    for (const member of itTeam) {
      const email = (member.email || "").trim().toLowerCase();
      if (!email) continue;
      byEmail.set(email, {
        name: member.name || email,
        email,
        phone: member.phone ?? "",
        roleLabel: member.role || "Team Member",
        department: member.department ?? "",
      });
    }

    const profileSource = richProfiles.length > 0 ? richProfiles : profiles.map((p) => ({
      user_id: p.user_id,
      display_name: p.display_name,
      email: p.email,
      phone: null,
      department: null,
      job_title: null,
      employee_status: "active",
    }));

    for (const profile of profileSource) {
      if ((profile.employee_status || "").toLowerCase() === "inactive") continue;
      const email = (profile.email || "").trim().toLowerCase();
      if (!email) continue;
      const memberRoles = rolesByUserId.get(profile.user_id) ?? [];
      const primaryRole = memberRoles[0] ? formatRoleLabel(memberRoles[0]) : "";
      const roleLabel = profile.job_title?.trim() || primaryRole || profile.department?.trim() || "Employee";
      const existing = byEmail.get(email);
      if (existing) {
        existing.userId = profile.user_id;
        existing.roles = memberRoles;
        if (!existing.name && profile.display_name) existing.name = profile.display_name;
        if (!existing.department && profile.department) existing.department = profile.department;
        if (!existing.phone && profile.phone) existing.phone = profile.phone;
        if (profile.job_title || primaryRole) existing.roleLabel = roleLabel;
      } else {
        byEmail.set(email, {
          userId: profile.user_id,
          name: profile.display_name?.trim() || email,
          email,
          phone: profile.phone ?? "",
          roleLabel,
          department: profile.department ?? "",
          jobTitle: profile.job_title ?? "",
          roles: memberRoles,
        });
      }
    }

    // Exclude Sales & Telecalling employees from the project/task employee list
    return Array.from(byEmail.values())
      .filter((m) => !isSalesMember(m))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [itTeam, richProfiles, profiles, userRoles]);

  const salesEmails = useMemo(() => {
    const set = new Set<string>();
    for (const p of richProfiles) {
      if (isSalesMember({ department: p.department, jobTitle: p.job_title }) && p.email) {
        set.add(p.email.trim().toLowerCase());
      }
    }
    return set;
  }, [richProfiles]);

  const managerGroups = useMemo(() => {
    const allGroups = buildManagerWorkloadGroups({
      projects,
      tasks,
      departments,
      members: directoryMembers,
      todayIsoDate: today,
    });
    return allGroups.filter((g) => {
      if (g.isUnassigned) return true;
      if (g.email && salesEmails.has(g.email.toLowerCase())) {
        return g.stats.projectCount > 0 || g.stats.totalTasks > 0;
      }
      return !isSalesMember({ department: g.department, roleLabel: g.roleLabel });
    });
  }, [projects, tasks, departments, directoryMembers, today, salesEmails]);

  const availableRoleFilters = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set("Project Manager", 0);
    for (const g of managerGroups) {
      if (g.isUnassigned) continue;
      const tags = new Set<string>();
      if (g.roleLabel) tags.add(g.roleLabel);
      for (const d of g.departments) tags.add(d);
      if (tags.size === 0) tags.add("Employee");
      for (const tag of tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort(([a], [b]) => {
      if (a === "Project Manager") return -1;
      if (b === "Project Manager") return 1;
      return a.localeCompare(b);
    });
  }, [managerGroups]);

  const summary = useMemo(() => {
    const overdueTasks = tasks.filter((t) => isTaskOverdue(t, today)).length;
    const completedTasks = tasks.filter((t) => normalizeTaskStatus(t.status) === "completed").length;
    const activeManagers = managerGroups.filter(
      (g) => !g.isUnassigned && g.projects.some((p) => p.roles.includes("Project Manager")),
    ).length;
    const unassignedGroup = managerGroups.find((g) => g.isUnassigned);
    const unassignedCount =
      (unassignedGroup?.stats.projectCount ?? 0) + (unassignedGroup?.stats.totalTasks ?? 0);

    return {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => (p.status || "").toLowerCase() === "active").length,
      totalTasks: tasks.length,
      completedTasks,
      overdueTasks,
      activeManagers,
      unassignedCount,
    };
  }, [projects, tasks, managerGroups, today]);

  const chartData = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let pending = 0;
    let overdue = 0;
    let onHold = 0;

    for (const t of tasks) {
      if (isTaskOverdue(t, today)) {
        overdue += 1;
        continue;
      }
      const st = normalizeTaskStatus(t.status);
      if (st === "completed") completed += 1;
      else if (st === "in_progress") inProgress += 1;
      else if (st === "on_hold") onHold += 1;
      else pending += 1;
    }

    const taskHealth = [
      { name: "Completed", value: completed, color: "#10b981", filterKey: "completed" },
      { name: "In Progress", value: inProgress, color: "#0ea5e9", filterKey: "in_progress" },
      { name: "Pending", value: pending, color: "#64748b", filterKey: "pending" },
      { name: "Overdue", value: overdue, color: "#ef4444", filterKey: "overdue" },
      { name: "On Hold", value: onHold, color: "#f59e0b", filterKey: "all" },
    ].filter((d) => d.value > 0);

    const completionRate = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;

    const workloadBars = managerGroups
      .filter((g) => !g.isUnassigned && g.stats.totalTasks > 0)
      .sort((a, b) => b.stats.totalTasks - a.stats.totalTasks)
      .slice(0, 7)
      .map((g) => {
        const firstName = g.name.split(" ")[0] || g.name;
        const done = g.stats.completedTasks;
        const overdueCount = g.stats.overdueTasks;
        const active = Math.max(0, g.stats.totalTasks - done - overdueCount);
        return {
          key: g.key,
          name: firstName.length > 12 ? `${firstName.slice(0, 11)}…` : firstName,
          fullName: g.name,
          Done: done,
          Active: active,
          Overdue: overdueCount,
          projects: g.stats.projectCount,
        };
      });

    const projStatusCounts = { active: 0, launch: 0, onHold: 0, other: 0 };
    let progressSum = 0;
    for (const p of projects) {
      progressSum += p.completion_percentage || 0;
      const st = (p.status || "active").trim().toLowerCase();
      if (st === "active") projStatusCounts.active += 1;
      else if (st === "launch" || st === "launched") projStatusCounts.launch += 1;
      else if (st === "on_hold") projStatusCounts.onHold += 1;
      else projStatusCounts.other += 1;
    }

    const projectStatus = [
      { name: "Active", count: projStatusCounts.active, color: "#10b981" },
      { name: "Launched", count: projStatusCounts.launch, color: "#f97316" },
      { name: "On Hold", count: projStatusCounts.onHold, color: "#f59e0b" },
      { name: "Other", count: projStatusCounts.other, color: "#64748b" },
    ].filter((d) => d.count > 0);

    const avgProjectProgress = projects.length > 0 ? Math.round(progressSum / projects.length) : 0;

    return {
      taskHealth,
      completionRate,
      workloadBars,
      projectStatus,
      avgProjectProgress,
    };
  }, [tasks, projects, managerGroups, today]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();

    return managerGroups
      .filter((g) => selectedManagerKey === "all" || g.key === selectedManagerKey)
      .filter((g) => {
        if (selectedRoleFilter === "all") return true;
        if (g.isUnassigned) return false;
        if ((g.roleLabel || "Employee") === selectedRoleFilter) return true;
        return g.departments.some((d) => d === selectedRoleFilter);
      })
      .map((g) => {
        const managerMatches =
          !q ||
          g.name.toLowerCase().includes(q) ||
          g.email.toLowerCase().includes(q) ||
          g.roleLabel.toLowerCase().includes(q);

        const filteredProjects = g.projects.filter(
          (entry) =>
            managerMatches ||
            entry.project.name.toLowerCase().includes(q) ||
            (entry.project.brand_name || "").toLowerCase().includes(q) ||
            (entry.project.project_id || "").toLowerCase().includes(q),
        );

        const filteredTasks = g.tasks.filter((entry) => {
          const st = normalizeTaskStatus(entry.task.status);
          const isDueToday = Boolean(entry.task.due_date && entry.task.due_date.slice(0, 10) === today && st !== "completed");
          if (taskStatusFilter === "today" && !isDueToday) return false;
          if (taskStatusFilter === "overdue" && !entry.isOverdue) return false;
          if (taskStatusFilter === "pending" && st !== "not_started" && st !== "pending") return false;
          if (taskStatusFilter === "in_progress" && st !== "in_progress") return false;
          if (taskStatusFilter === "completed" && st !== "completed") return false;

          if (!q || managerMatches) return true;
          return (
            entry.task.task_name.toLowerCase().includes(q) ||
            entry.projectName.toLowerCase().includes(q) ||
            entry.projectCode.toLowerCase().includes(q) ||
            (entry.task.department || "").toLowerCase().includes(q)
          );
        });

        return {
          ...g,
          projects: filteredProjects,
          tasks: filteredTasks,
        };
      })
      .filter((g) => {
        if (selectedManagerKey !== "all") return g.key === selectedManagerKey;
        // Show only actual Project Managers (and Unassigned if it has unassigned projects)
        const isActualPm = g.projects.some((p) => p.roles.includes("Project Manager"));
        if (!g.isUnassigned && !isActualPm) return false;
        if (g.isUnassigned && g.stats.projectCount === 0) return false;
        if (q) return g.projects.length > 0 || g.tasks.length > 0 || g.name.toLowerCase().includes(q);
        if (taskStatusFilter !== "all") return g.tasks.length > 0 || g.projects.length > 0;
        return true;
      });
  }, [managerGroups, search, selectedManagerKey, selectedRoleFilter, taskStatusFilter]);

  const roleGroupedSections = useMemo(() => {
    const sections = new Map<string, ManagerWorkloadGroup[]>();
    for (const g of filteredGroups) {
      const roleKey = g.isUnassigned ? "Unassigned Work" : (g.roleLabel || g.department || "Employee");
      const list = sections.get(roleKey) ?? [];
      list.push(g);
      sections.set(roleKey, list);
    }
    return Array.from(sections.entries()).sort(([a], [b]) => {
      if (a === "Unassigned Work") return 1;
      if (b === "Unassigned Work") return -1;
      return a.localeCompare(b);
    });
  }, [filteredGroups]);

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const filteredProjectsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const pm = extractProjectManagerIdentity(p.project_manager);
      if (selectedManagerKey !== "all") {
        if (selectedManagerKey === UNASSIGNED_KEY) {
          if (pm.email || pm.name || pm.userId) return false;
        } else {
          const matchesPm =
            pm.email === selectedManagerKey ||
            (pm.name && `name:${pm.name.toLowerCase()}` === selectedManagerKey);
          const hasDeptOrTask = managerGroups
            .find((g) => g.key === selectedManagerKey)
            ?.projects.some((entry) => entry.project.id === p.id);
          if (!matchesPm && !hasDeptOrTask) return false;
        }
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.brand_name || "").toLowerCase().includes(q) ||
        (p.project_id || "").toLowerCase().includes(q) ||
        pm.name.toLowerCase().includes(q) ||
        pm.email.toLowerCase().includes(q)
      );
    });
  }, [projects, search, selectedManagerKey, managerGroups]);

  const filteredTasksList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      const overdue = isTaskOverdue(t, today);
      const st = normalizeTaskStatus(t.status);
      const isDueToday = Boolean(t.due_date && t.due_date.slice(0, 10) === today && st !== "completed");
      if (taskStatusFilter === "today" && !isDueToday) return false;
      if (taskStatusFilter === "overdue" && !overdue) return false;
      if (taskStatusFilter === "pending" && st !== "not_started" && st !== "pending") return false;
      if (taskStatusFilter === "in_progress" && st !== "in_progress") return false;
      if (taskStatusFilter === "completed" && st !== "completed") return false;

      if (selectedManagerKey !== "all") {
        const emailNorm = (t.assigned_to_email || "").trim().toLowerCase();
        if (selectedManagerKey === UNASSIGNED_KEY) {
          if (emailNorm || t.assigned_to || t.assigned_to_name) return false;
        } else if (emailNorm !== selectedManagerKey) {
          return false;
        }
      }

      if (!q) return true;
      const proj = projectById.get(t.project_id);
      return (
        t.task_name.toLowerCase().includes(q) ||
        (t.assigned_to_name || "").toLowerCase().includes(q) ||
        (t.assigned_to_email || "").toLowerCase().includes(q) ||
        (proj?.name || "").toLowerCase().includes(q) ||
        (proj?.project_id || "").toLowerCase().includes(q)
      );
    });
  }, [tasks, search, taskStatusFilter, selectedManagerKey, today, projectById]);

  const invalidateAllWorkloadQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["all_tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["all_tasks_for_views"] });
    void queryClient.invalidateQueries({ queryKey: ["my_tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["my-day", "project-tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["my-project-access-scope"] });
  };

  const handleAssignProjectManager = async () => {
    if (!assignPmProject) return;
    setSavingPm(true);
    try {
      const member = directoryMembers.find((m) => m.email === assignPmEmail);
      const pmPayload =
        assignPmEmail === UNASSIGNED_KEY || !member
          ? null
          : JSON.stringify({
              name: member.name,
              email: member.email,
              phone: member.phone || "",
              user_id: member.userId || undefined,
            });

      const { error } = await supabase
        .from("projects")
        .update({ project_manager: pmPayload, updated_at: new Date().toISOString() })
        .eq("id", assignPmProject.id);

      if (error) throw error;
      toast.success(
        member
          ? `Assigned ${assignPmProject.name} to ${member.name}`
          : `Cleared project manager for ${assignPmProject.name}`,
      );
      setAssignPmProject(null);
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update project manager");
    } finally {
      setSavingPm(false);
    }
  };

  const handleAssignProjectToMember = async () => {
    if (!assignProjForMember || !assignProjId) {
      toast.error("Please select a project");
      return;
    }
    setSavingProjForMember(true);
    try {
      const member = directoryMembers.find((m) => m.email === assignProjForMember.email);
      const pmPayload = JSON.stringify({
        name: assignProjForMember.name,
        email: assignProjForMember.email,
        phone: assignProjForMember.phone || member?.phone || "",
        user_id: member?.userId || undefined,
      });

      const { error } = await supabase
        .from("projects")
        .update({ project_manager: pmPayload, updated_at: new Date().toISOString() })
        .eq("id", assignProjId);

      if (error) throw error;
      const proj = projectById.get(assignProjId);
      toast.success(`Assigned "${proj?.name || "Project"}" to ${assignProjForMember.name}`);
      setAssignProjForMember(null);
      setAssignProjId("");
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign project");
    } finally {
      setSavingProjForMember(false);
    }
  };

  const handleQuickReassignTask = async (taskId: string, nextEmail: string) => {
    const member = directoryMembers.find((m) => m.email === nextEmail);
    try {
      const { error } = await supabase
        .from("project_tasks")
        .update({
          assigned_to_email: nextEmail === UNASSIGNED_KEY ? null : nextEmail,
          assigned_to_name: nextEmail === UNASSIGNED_KEY ? null : member?.name || nextEmail,
          assigned_to: nextEmail === UNASSIGNED_KEY ? null : member?.userId || null,
          assigned_by: user?.id ?? null,
          assigned_by_email: user?.email ?? null,
          assigned_at: nextEmail === UNASSIGNED_KEY ? null : new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId);

      if (error) throw error;
      toast.success(member ? `Task assigned to ${member.name}` : "Task unassigned");
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reassign task");
    }
  };

  const handleQuickTaskStatusChange = async (taskId: string, nextStatus: string) => {
    try {
      const { error } = await supabase
        .from("project_tasks")
        .update({
          status: nextStatus,
          completion_date: nextStatus === "completed" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId);

      if (error) throw error;
      toast.success("Task status updated");
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleCreateTask = async () => {
    if (!newTask.project_id || !newTask.task_name.trim()) {
      toast.error("Please select a project and enter a task name");
      return;
    }
    setCreatingTask(true);
    try {
      const member = directoryMembers.find((m) => m.email === newTask.assignee_email);
      const { error } = await supabase.from("project_tasks").insert({
        project_id: newTask.project_id,
        task_name: newTask.task_name.trim(),
        description: newTask.description.trim() || null,
        department: newTask.department.trim() || null,
        priority: newTask.priority || "medium",
        status: "not_started",
        due_date: newTask.due_date || null,
        assigned_to: member?.userId || null,
        assigned_to_email: member?.email || null,
        assigned_to_name: member?.name || null,
        assigned_by: user?.id ?? null,
        assigned_by_email: user?.email ?? null,
        assigned_at: member ? new Date().toISOString() : null,
      });

      if (error) throw error;
      toast.success(
        member
          ? `Task created and assigned to ${member.name}`
          : "Task created",
      );
      setCreateTaskOpen(false);
      setNewTask({
        project_id: "",
        task_name: "",
        description: "",
        department: "",
        priority: "medium",
        due_date: "",
        assignee_email: "",
      });
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create task");
    } finally {
      setCreatingTask(false);
    }
  };

  const handleDeleteTask = async (task: AdminTaskRow) => {
    const ok = await confirmAction({
      title: "Delete this task?",
      description: `"${task.task_name}" will be permanently removed.`,
      confirmLabel: "Delete Task",
      destructive: true,
    });
    if (!ok) return;

    try {
      const { error } = await supabase.from("project_tasks").delete().eq("id", task.id);
      if (error) throw error;
      toast.success("Task deleted");
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete task");
    }
  };

  const handleUnassignProjectManager = async (project: AdminProjectRow, managerName: string) => {
    const ok = await confirmAction({
      title: `Unassign "${project.name}"?`,
      description: `This will remove ${managerName} as Project Manager. The project itself will NOT be deleted.`,
      confirmLabel: "Unassign Manager",
      destructive: false,
    });
    if (!ok) return;

    try {
      const { error } = await supabase
        .from("projects")
        .update({ project_manager: null, updated_at: new Date().toISOString() })
        .eq("id", project.id);
      if (error) throw error;
      toast.success(`Unassigned ${project.name} from ${managerName}`);
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to unassign project");
    }
  };

  const handleClearAllTasks = async () => {
    if (tasks.length === 0) return;
    const ok = await confirmAction({
      title: `Clear all ${tasks.length} tasks?`,
      description: "All tasks will be permanently deleted so you can start fresh. Your projects will remain safe.",
      confirmLabel: `Delete All ${tasks.length} Tasks`,
      destructive: true,
    });
    if (!ok) return;

    setClearingAllTasks(true);
    try {
      const ids = tasks.map((t) => t.id);
      const { error } = await supabase.from("project_tasks").delete().in("id", ids);
      if (error) throw error;
      toast.success(`Cleared all ${ids.length} tasks`);
      invalidateAllWorkloadQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear tasks");
    } finally {
      setClearingAllTasks(false);
    }
  };

  const hasActiveFilters =
    search.trim() !== "" ||
    selectedManagerKey !== "all" ||
    selectedRoleFilter !== "all" ||
    taskStatusFilter !== "all";

  const resetFilters = () => {
    setSearch("");
    setSelectedManagerKey("all");
    setSelectedRoleFilter("all");
    setTaskStatusFilter("all");
  };

  const isManagerExpanded = (key: string) => {
    if (key in expandedManagers) return expandedManagers[key];
    if (selectedManagerKey !== "all" || search.trim() !== "") return true;
    return expandAllManagers;
  };

  const toggleManagerExpanded = (key: string) => {
    setExpandedManagers((prev) => ({
      ...prev,
      [key]: !isManagerExpanded(key),
    }));
  };

  const toggleExpandAll = () => {
    const next = !expandAllManagers;
    setExpandAllManagers(next);
    setExpandedManagers({});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck size={22} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Complete overview of which manager or employee has which project and task.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="button"
            variant={showCharts ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowCharts((prev) => !prev)}
          >
            <BarChart3 className="mr-1.5 h-4 w-4" />
            {showCharts ? "Hide Charts" : "Show Charts"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={dashboardQuery.isFetching}
            onClick={() => void dashboardQuery.refetch()}
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${dashboardQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateTaskOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Assign New Task
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setActiveTab("projects")}
          className="text-left rounded-xl transition-all hover:ring-2 hover:ring-primary/30 focus:outline-none"
        >
          <StatCard
            title="Total Projects"
            value={summary.totalProjects}
            subtitle={`${summary.activeProjects} active · Click to view`}
            icon={FolderKanban}
          />
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tasks")}
          className="text-left rounded-xl transition-all hover:ring-2 hover:ring-primary/30 focus:outline-none"
        >
          <StatCard
            title="Total Tasks"
            value={summary.totalTasks}
            subtitle={`${summary.completedTasks} completed · Click to view`}
            icon={ClipboardList}
          />
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("managers");
            setSelectedManagerKey("all");
            setTaskStatusFilter("all");
          }}
          className="text-left rounded-xl transition-all hover:ring-2 hover:ring-primary/30 focus:outline-none"
        >
          <StatCard
            title="Project Managers"
            value={summary.activeManagers}
            subtitle="Managing projects · Click to view"
            icon={Users}
          />
        </button>
      </div>

      {showCharts && !dashboardQuery.isLoading && !dashboardQuery.isError && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Task Health Donut */}
          <Card className="lg:col-span-4 shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">Task Health</CardTitle>
                <Badge variant="secondary" className="text-xs font-semibold">
                  {chartData.completionRate}% Done
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Click any status pill below to filter
              </p>
            </CardHeader>
            <CardContent className="pt-0">
              {chartData.taskHealth.length === 0 ? (
                <div className="h-[190px] flex items-center justify-center text-xs text-muted-foreground">
                  No tasks yet
                </div>
              ) : (
                <>
                  <div className="relative h-[175px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData.taskHealth}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={74}
                          paddingAngle={3}
                          strokeWidth={0}
                          onClick={(entry) => {
                            if (entry?.filterKey) {
                              setTaskStatusFilter(entry.filterKey);
                            }
                          }}
                          className="cursor-pointer outline-none"
                        >
                          {chartData.taskHealth.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          contentStyle={{
                            borderRadius: "8px",
                            fontSize: "12px",
                            border: "1px solid hsl(var(--border))",
                            backgroundColor: "hsl(var(--card))",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-bold leading-none">{chartData.completionRate}%</span>
                      <span className="text-[11px] text-muted-foreground mt-0.5">Completed</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
                    {chartData.taskHealth.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => setTaskStatusFilter(item.filterKey)}
                        className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] hover:bg-muted transition-colors"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span>{item.name}</span>
                        <span className="font-semibold">{item.value}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Team Workload Bar Chart */}
          <Card className="lg:col-span-5 shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">Team Workload (Top 7)</CardTitle>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-emerald-500" /> Done
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-sky-500" /> Active
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-red-500" /> Overdue
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Click a bar to filter by that team member
              </p>
            </CardHeader>
            <CardContent className="pt-0">
              {chartData.workloadBars.length === 0 ? (
                <div className="h-[210px] flex items-center justify-center text-xs text-muted-foreground">
                  No assigned team tasks yet
                </div>
              ) : (
                <div className="h-[215px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData.workloadBars}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                      onClick={(state) => {
                        const clickedKey = state?.activePayload?.[0]?.payload?.key;
                        if (clickedKey) {
                          setSelectedManagerKey(clickedKey);
                          setActiveTab("managers");
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <RechartsTooltip
                        cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
                        contentStyle={{
                          borderRadius: "8px",
                          fontSize: "12px",
                          border: "1px solid hsl(var(--border))",
                          backgroundColor: "hsl(var(--card))",
                        }}
                      />
                      <Bar dataKey="Done" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} className="cursor-pointer" />
                      <Bar dataKey="Active" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} className="cursor-pointer" />
                      <Bar dataKey="Overdue" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Project Pipeline Breakdown */}
          <Card className="lg:col-span-3 shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">Project Pipeline</CardTitle>
                <Badge variant="outline" className="text-xs">
                  Avg {chartData.avgProjectProgress}%
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Overall project status & progress
              </p>
            </CardHeader>
            <CardContent className="pt-2 space-y-4">
              <div className="rounded-lg border bg-muted/20 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Avg. Completion</span>
                  <span className="font-semibold">{chartData.avgProjectProgress}%</span>
                </div>
                <Progress value={chartData.avgProjectProgress} className="h-2" />
              </div>

              {chartData.projectStatus.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No projects yet</p>
              ) : (
                <div className="space-y-2.5">
                  {chartData.projectStatus.map((item) => {
                    const pct = projects.length > 0 ? Math.round((item.count / projects.length) * 100) : 0;
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 font-medium">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            {item.name}
                          </span>
                          <span className="text-muted-foreground">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: item.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search manager, project, brand, or task..."
                className="pl-9"
              />
            </div>

            <Select value={selectedManagerKey} onValueChange={setSelectedManagerKey}>
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder="Filter by Manager" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Project Managers</SelectItem>
                <SelectItem value={UNASSIGNED_KEY}>Unassigned Only</SelectItem>
                {managerGroups
                  .filter((g) => !g.isUnassigned && g.projects.some((p) => p.roles.includes("Project Manager")))
                  .map((g) => (
                    <SelectItem key={g.key} value={g.key}>
                      {g.name} ({g.stats.projectCount}P · {g.stats.totalTasks}T)
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="text-xs">
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Reset
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground mr-1">Quick Status:</span>
            {[
              { value: "all", label: "All" },
              { value: "today", label: "Due Today" },
              { value: "pending", label: "Pending" },
              { value: "in_progress", label: "In Progress" },
              { value: "overdue", label: "Overdue" },
              { value: "completed", label: "Completed" },
            ].map((chip) => (
              <Button
                key={chip.value}
                type="button"
                size="sm"
                variant={taskStatusFilter === chip.value ? "default" : "outline"}
                className="h-7 text-xs rounded-full px-3"
                onClick={() => setTaskStatusFilter(chip.value)}
              >
                {chip.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {dashboardQuery.isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : dashboardQuery.isError ? (
        <Card>
          <CardContent className="py-10 text-center text-destructive">
            Could not load admin workload data.{" "}
            <Button variant="link" onClick={() => void dashboardQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
          <TabsList>
            <TabsTrigger value="managers">
              By Manager ({filteredGroups.length})
            </TabsTrigger>
            <TabsTrigger value="projects">
              All Projects ({filteredProjectsList.length})
            </TabsTrigger>
            <TabsTrigger value="tasks">
              All Tasks ({filteredTasksList.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="managers" className="space-y-4 mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  Project Managers ({filteredGroups.filter((g) => !g.isUnassigned).length})
                </span>
                <span>·</span>
                <span>Showing members with assigned projects</span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={toggleExpandAll}
              >
                {expandAllManagers ? "Collapse All" : "Expand All"}
              </Button>
            </div>

            {filteredGroups.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center space-y-3">
                  <p className="text-muted-foreground">
                    No project managers match your current filters.
                  </p>
                  {hasActiveFilters && (
                    <Button variant="outline" size="sm" onClick={resetFilters}>
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Clear Filters
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              [["Project Managers", filteredGroups] as const].map(
                ([roleHeading, sectionGroups]) => (
                  <div key={roleHeading} className="space-y-3">
                    {sectionGroups.map((group) => {
                      const expanded = isManagerExpanded(group.key);
                      return (
                      <Card key={group.key} className={group.isUnassigned ? "border-amber-300/70" : "shadow-sm"}>
                        <CardHeader
                          role="button"
                          tabIndex={0}
                          aria-expanded={expanded}
                          onClick={() => toggleManagerExpanded(group.key)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleManagerExpanded(group.key);
                            }
                          }}
                          className={`cursor-pointer select-none transition-colors hover:bg-muted/30 ${expanded ? "pb-3 border-b bg-muted/20" : "py-3.5"}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <span className="text-muted-foreground">
                                {expanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </span>
                              <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold text-sm">
                                {group.isUnassigned ? "?" : group.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <CardTitle className="text-base">{group.name}</CardTitle>
                                  {group.roleLabel && (
                                    <Badge variant="outline" className="text-xs">
                                      {group.roleLabel}
                                    </Badge>
                                  )}
                                  {group.departments
                                    .filter((d) => d !== group.roleLabel)
                                    .map((dept) => (
                                      <Badge key={dept} variant="secondary" className="text-xs">
                                        {dept}
                                      </Badge>
                                    ))}
                                  {group.isUnassigned && (
                                    <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                                      Needs Assignment
                                    </Badge>
                                  )}
                                </div>
                                {group.email && (
                                  <p className="text-xs text-muted-foreground">{group.email}</p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap text-xs">
                              <Badge variant="secondary">
                                <BriefcaseBusiness className="h-3 w-3 mr-1" />
                                {group.stats.projectCount} Projects
                              </Badge>
                              <Badge variant="secondary">
                                <ClipboardList className="h-3 w-3 mr-1" />
                                {group.stats.totalTasks} Tasks
                              </Badge>
                              {group.stats.inProgressTasks > 0 && (
                                <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200">
                                  {group.stats.inProgressTasks} In Progress
                                </Badge>
                              )}
                              {group.stats.completedTasks > 0 && (
                                <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                                  <CheckCircle2 className="h-3 w-3 mr-1" />
                                  {group.stats.completedTasks} Done
                                </Badge>
                              )}
                              {group.stats.overdueTasks > 0 && (
                                <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">
                                  {group.stats.overdueTasks} Overdue
                                </Badge>
                              )}
                              {(() => {
                                const dueTodayCount = group.tasks.filter(
                                  (t) =>
                                    t.task.due_date &&
                                    t.task.due_date.slice(0, 10) === today &&
                                    normalizeTaskStatus(t.task.status) !== "completed",
                                ).length;
                                return dueTodayCount > 0 ? (
                                  <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
                                    {dueTodayCount} Due Today
                                  </Badge>
                                ) : null;
                              })()}
                              {!group.isUnassigned && group.email && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-xs"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setAssignProjForMember(group);
                                      setAssignProjId("");
                                    }}
                                  >
                                    <FolderKanban className="h-3 w-3 mr-1" />
                                    Assign Project
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-xs"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNewTask((prev) => ({
                                        ...prev,
                                        assignee_email: group.email,
                                        department: group.department || prev.department,
                                      }));
                                      setCreateTaskOpen(true);
                                    }}
                                  >
                                    <Plus className="h-3 w-3 mr-1" />
                                    Assign Task
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </CardHeader>

                        {expanded && (
                        <CardContent className="pt-4 grid gap-6 lg:grid-cols-2">
                          <div className="space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Assigned Projects ({group.projects.length})
                            </h3>
                            {group.projects.length === 0 ? (
                              <p className="text-sm text-muted-foreground py-3">No projects assigned yet.</p>
                            ) : (
                              <div className="space-y-2">
                                {group.projects.map(({ project, roles, taskCountForManager }) => (
                                  <div
                                    key={project.id}
                                    className="rounded-lg border p-3 hover:bg-muted/30 transition-colors space-y-2"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => navigate(`/projects/${project.id}`)}
                                          className="font-medium text-sm hover:underline text-left flex items-center gap-1.5"
                                        >
                                          <span className="truncate">{project.name}</span>
                                          <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                                        </button>
                                        <p className="text-xs text-muted-foreground">
                                          {project.project_id}
                                          {project.brand_name ? ` · ${project.brand_name}` : ""}
                                          {project.expected_launch_date
                                            ? ` · Delivery: ${project.expected_launch_date.slice(0, 10)}`
                                            : ""}
                                          {taskCountForManager > 0 ? ` · ${taskCountForManager} tasks` : ""}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <Badge
                                          variant="outline"
                                          className={getProjectStatusBadgeClass(project.status)}
                                        >
                                          {project.status}
                                        </Badge>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => {
                                            const pm = extractProjectManagerIdentity(project.project_manager);
                                            setAssignPmProject(project);
                                            setAssignPmEmail(pm.email || UNASSIGNED_KEY);
                                          }}
                                        >
                                          <UserCheck className="h-3.5 w-3.5 mr-1" />
                                          Assign
                                        </Button>
                                        {!group.isUnassigned && (
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            title="Unassign from this manager (keeps project safe)"
                                            aria-label={`Unassign ${project.name} from ${group.name}`}
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-amber-600"
                                            onClick={() => void handleUnassignProjectManager(project, group.name)}
                                          >
                                            <UserMinus className="h-3.5 w-3.5" />
                                          </Button>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        {roles.map((r) => (
                                          <Badge key={r} variant="secondary" className="text-[11px]">
                                            {r}
                                          </Badge>
                                        ))}
                                      </div>
                                      <div className="flex items-center gap-2 min-w-[110px]">
                                        <Progress value={project.completion_percentage || 0} className="h-1.5 w-16" />
                                        <span className="text-[11px] text-muted-foreground">
                                          {project.completion_percentage || 0}%
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Assigned Tasks ({group.tasks.length})
                            </h3>
                            {group.tasks.length === 0 ? (
                              <p className="text-sm text-muted-foreground py-3">No tasks assigned yet.</p>
                            ) : (
                              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                                {group.tasks.map(({ task, projectName, isOverdue }) => {
                                  const isCompleted = normalizeTaskStatus(task.status) === "completed";
                                  return (
                                  <div
                                    key={task.id}
                                    className={`rounded-lg border p-3 hover:bg-muted/30 transition-colors space-y-2 ${isCompleted ? "bg-muted/20" : ""}`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex items-start gap-2.5 min-w-0">
                                        <Checkbox
                                          checked={isCompleted}
                                          aria-label={`Mark ${task.task_name} as completed`}
                                          className="mt-0.5"
                                          onCheckedChange={(checked) =>
                                            void handleQuickTaskStatusChange(
                                              task.id,
                                              checked ? "completed" : "not_started",
                                            )
                                          }
                                        />
                                        <div className="min-w-0">
                                          <button
                                            type="button"
                                            onClick={() => navigate(`/projects/${task.project_id}?tab=tasks`)}
                                            className={`font-medium text-sm hover:underline text-left ${isCompleted ? "line-through text-muted-foreground" : ""}`}
                                          >
                                            {task.task_name}
                                          </button>
                                          <p className="text-xs text-muted-foreground">
                                            {projectName}
                                            {task.department ? ` · ${task.department}` : ""}
                                            {task.due_date ? ` · Due ${task.due_date.slice(0, 10)}` : ""}
                                          </p>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <Badge
                                          variant="outline"
                                          className={getPriorityBadgeClass(task.priority)}
                                        >
                                          {task.priority}
                                        </Badge>
                                        <Badge
                                          variant="outline"
                                          className={getTaskStatusBadgeClass(task.status, isOverdue)}
                                        >
                                          {isOverdue ? "Overdue" : normalizeTaskStatus(task.status).replace(/_/g, " ")}
                                        </Badge>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Select
                                        value={normalizeTaskStatus(task.status)}
                                        onValueChange={(val) => void handleQuickTaskStatusChange(task.id, val)}
                                      >
                                        <SelectTrigger className="h-7 text-xs w-[130px]">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {TASK_STATUS_OPTIONS.map((opt) => (
                                            <SelectItem key={opt.value} value={opt.value}>
                                              {opt.label}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Select
                                        value={(task.assigned_to_email || "").trim().toLowerCase() || UNASSIGNED_KEY}
                                        onValueChange={(val) => void handleQuickReassignTask(task.id, val)}
                                      >
                                        <SelectTrigger className="h-7 text-xs flex-1 min-w-[160px]">
                                          <SelectValue placeholder="Assign to..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value={UNASSIGNED_KEY}>Unassigned</SelectItem>
                                          {directoryMembers.map((m) => (
                                            <SelectItem key={m.email} value={m.email}>
                                              {m.name} {m.roleLabel ? `(${m.roleLabel})` : ""}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Delete task ${task.task_name}`}
                                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
                                        onClick={() => void handleDeleteTask(task)}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </CardContent>
                        )}
                      </Card>
                      );
                    })}
                  </div>
                ),
              )
            )}
          </TabsContent>

          <TabsContent value="projects" className="mt-4">
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Project</TableHead>
                      <TableHead>Project Manager</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Progress</TableHead>
                      <TableHead>Tasks</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProjectsList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                          <div className="space-y-2">
                            <p>No projects match your current filters.</p>
                            {hasActiveFilters && (
                              <Button variant="outline" size="sm" onClick={resetFilters}>
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                Clear Filters
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                    filteredProjectsList.map((project) => {
                      const pm = extractProjectManagerIdentity(project.project_manager);
                      const projTasks = tasks.filter((t) => t.project_id === project.id);
                      const doneTasks = projTasks.filter(
                        (t) => normalizeTaskStatus(t.status) === "completed",
                      ).length;
                      return (
                        <TableRow key={project.id}>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => navigate(`/projects/${project.id}`)}
                              className="font-medium hover:underline text-left"
                            >
                              {project.name}
                            </button>
                            <div className="text-xs text-muted-foreground">
                              {project.project_id}
                              {project.brand_name ? ` · ${project.brand_name}` : ""}
                            </div>
                          </TableCell>
                          <TableCell>
                            {pm.name || pm.email ? (
                              <div>
                                <div className="text-sm font-medium">{pm.name || pm.email}</div>
                                {pm.email && (
                                  <div className="text-xs text-muted-foreground">{pm.email}</div>
                                )}
                              </div>
                            ) : (
                              <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
                                Unassigned
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs capitalize">
                            {(project.current_stage || "").replace(/_/g, " ")}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getProjectStatusBadgeClass(project.status)}>
                              {project.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Progress value={project.completion_percentage || 0} className="h-2 w-16" />
                              <span className="text-xs text-muted-foreground">
                                {project.completion_percentage || 0}%
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {doneTasks}/{projTasks.length} done
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAssignPmProject(project);
                                setAssignPmEmail(pm.email || UNASSIGNED_KEY);
                              }}
                            >
                              Assign Manager
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="tasks" className="space-y-3 mt-4">
            {tasks.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                <span className="text-xs text-muted-foreground">
                  Showing <span className="font-medium text-foreground">{filteredTasksList.length}</span> of{" "}
                  <span className="font-medium text-foreground">{tasks.length}</span> total tasks
                </span>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 text-xs"
                  disabled={clearingAllTasks}
                  onClick={() => void handleClearAllTasks()}
                >
                  {clearingAllTasks ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Clear All Tasks ({tasks.length})
                </Button>
              </div>
            )}
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[42px]">Done</TableHead>
                      <TableHead>Task</TableHead>
                      <TableHead>Project</TableHead>
                      <TableHead>Assigned To</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right w-[60px]">Delete</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTasksList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                          <div className="space-y-2">
                            <p>No tasks match your current filters.</p>
                            {hasActiveFilters && (
                              <Button variant="outline" size="sm" onClick={resetFilters}>
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                Clear Filters
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                    filteredTasksList.map((task) => {
                      const proj = projectById.get(task.project_id);
                      const overdue = isTaskOverdue(task, today);
                      const isCompleted = normalizeTaskStatus(task.status) === "completed";
                      return (
                        <TableRow key={task.id} className={isCompleted ? "bg-muted/20" : undefined}>
                          <TableCell>
                            <Checkbox
                              checked={isCompleted}
                              aria-label={`Mark ${task.task_name} as completed`}
                              onCheckedChange={(checked) =>
                                void handleQuickTaskStatusChange(
                                  task.id,
                                  checked ? "completed" : "not_started",
                                )
                              }
                            />
                          </TableCell>
                          <TableCell className={`font-medium ${isCompleted ? "line-through text-muted-foreground" : ""}`}>
                            {task.task_name}
                          </TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => navigate(`/projects/${task.project_id}?tab=tasks`)}
                              className="text-sm hover:underline text-left"
                            >
                              {proj?.name || "Unknown"}
                            </button>
                          </TableCell>
                          <TableCell>
                            <Select
                              value={(task.assigned_to_email || "").trim().toLowerCase() || UNASSIGNED_KEY}
                              onValueChange={(val) => void handleQuickReassignTask(task.id, val)}
                            >
                              <SelectTrigger className="h-8 text-xs w-[190px]">
                                <SelectValue placeholder="Assign..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNASSIGNED_KEY}>Unassigned</SelectItem>
                                {directoryMembers.map((m) => (
                                  <SelectItem key={m.email} value={m.email}>
                                    {m.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getPriorityBadgeClass(task.priority)}>
                              {task.priority}
                            </Badge>
                          </TableCell>
                          <TableCell className={overdue ? "text-xs text-red-600 font-medium" : "text-xs"}>
                            {task.due_date ? task.due_date.slice(0, 10) : "—"}
                          </TableCell>
                          <TableCell>
                            <Select
                              value={normalizeTaskStatus(task.status)}
                              onValueChange={(val) => void handleQuickTaskStatusChange(task.id, val)}
                            >
                              <SelectTrigger className="h-8 text-xs w-[135px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {TASK_STATUS_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Delete task ${task.task_name}`}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                              onClick={() => void handleDeleteTask(task)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Assign Project to Employee Dialog */}
      <Dialog
        open={!!assignProjForMember}
        onOpenChange={(open) => {
          if (!open) {
            setAssignProjForMember(null);
            setAssignProjId("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Project to {assignProjForMember?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground">Project Manager / Employee</Label>
              <p className="font-medium text-sm">
                {assignProjForMember?.name} ({assignProjForMember?.email})
              </p>
            </div>
            <div className="space-y-2">
              <Label>Select Project *</Label>
              <Select value={assignProjId} onValueChange={setAssignProjId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a project..." />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => {
                    const currentPm = extractProjectManagerIdentity(p.project_manager);
                    return (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.project_id})
                        {currentPm.name ? ` — PM: ${currentPm.name}` : " — Unassigned"}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAssignProjForMember(null);
                setAssignProjId("");
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleAssignProjectToMember()}
              disabled={savingProjForMember || !assignProjId}
            >
              {savingProjForMember && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Assign Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Project Manager Dialog */}
      <Dialog open={!!assignPmProject} onOpenChange={(open) => { if (!open) setAssignPmProject(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Project Manager</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground">Project</Label>
              <p className="font-medium">{assignPmProject?.name}</p>
            </div>
            <div className="space-y-2">
              <Label>Manager / Team Member</Label>
              <Select value={assignPmEmail} onValueChange={setAssignPmEmail}>
                <SelectTrigger>
                  <SelectValue placeholder="Select manager..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED_KEY}>Unassigned</SelectItem>
                  {directoryMembers.map((m) => (
                    <SelectItem key={m.email} value={m.email}>
                      {m.name} ({m.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignPmProject(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleAssignProjectManager()} disabled={savingPm}>
              {savingPm && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Manager
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create & Assign New Task Dialog */}
      <Dialog open={createTaskOpen} onOpenChange={setCreateTaskOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create & Assign Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Project *</Label>
              <Select
                value={newTask.project_id}
                onValueChange={(v) => setNewTask((prev) => ({ ...prev, project_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select project..." />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.project_id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Task Name *</Label>
              <Input
                value={newTask.task_name}
                onChange={(e) => setNewTask((prev) => ({ ...prev, task_name: e.target.value }))}
                placeholder="e.g., Finalize packaging dieline"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Assign To</Label>
                <Select
                  value={newTask.assignee_email}
                  onValueChange={(v) => setNewTask((prev) => ({ ...prev, assignee_email: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select manager/member..." />
                  </SelectTrigger>
                  <SelectContent>
                    {directoryMembers.map((m) => (
                      <SelectItem key={m.email} value={m.email}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={newTask.priority}
                  onValueChange={(v) => setNewTask((prev) => ({ ...prev, priority: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input
                  value={newTask.department}
                  onChange={(e) => setNewTask((prev) => ({ ...prev, department: e.target.value }))}
                  placeholder="e.g., Branding"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Due Date</Label>
                <Input
                  type="date"
                  value={newTask.due_date}
                  onChange={(e) => setNewTask((prev) => ({ ...prev, due_date: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                rows={2}
                value={newTask.description}
                onChange={(e) => setNewTask((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Optional notes or instructions..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateTaskOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreateTask()} disabled={creatingTask}>
              {creatingTask && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create & Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

