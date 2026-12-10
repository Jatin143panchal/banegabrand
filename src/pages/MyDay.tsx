km import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { crmToday, dueFollowup } from "@/lib/followups";
import { toIstDateKey } from "@/lib/dayWiseAssignments";
import { formatStageLabel, safeFormatDate } from "@/lib/leadConstants";
import { isSalesMember, parseDepartments } from "@/lib/adminDashboard";
import { employeeDepartments } from "@/lib/roles";
import { useAllProfiles, useIsAdmin, useIsOwner, useUserRoles } from "@/hooks/useAdmin";
import { useMyProfile } from "@/hooks/useMyProfile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
import { StatCard } from "@/components/StatCard";
import {
  CalendarClock,
  CheckCircle2,
  Flame,
  FolderKanban,
  Loader2,
  Phone,
  PhoneCall,
  Plus,
  Search,
  ArrowRight,
  ListTodo,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

interface MyLeadRow {
  id: string;
  name: string;
  phone: string | null;
  company: string | null;
  stage: string | null;
  status: string;
  temperature: string | null;
  next_call_date: string | null;
  business_status: string | null;
  assign_date: string | null;
  created_at: string;
}

interface MyActivityRow {
  id: string;
  title: string;
  type: string;
  description: string | null;
  due_date: string | null;
  completed: boolean;
  completed_at: string | null;
  task_status: string | null;
  contact_name: string | null;
  created_at: string | null;
  assigned_to: string | null;
  user_id: string;
}

interface MyProjectTaskRow {
  id: string;
  project_id: string;
  task_name: string;
  status: string | null;
  due_date: string | null;
  priority: string | null;
  department: string | null;
  assigned_to_name: string | null;
  assigned_to_email: string | null;
  assigned_by_email: string | null;
  assigned_at: string | null;
  completion_date: string | null;
  created_at: string | null;
  projects: { id: string; name: string; project_id: string | null } | null;
}

function getPriorityPill(priority: string | null | undefined): { code: string; rank: number; cls: string } {
  const p = (priority || "medium").trim().toLowerCase();
  if (p === "urgent" || p === "p0") {
    return { code: "P0", rank: 0, cls: "bg-indigo-100 text-indigo-800 border-indigo-200" };
  }
  if (p === "high" || p === "p1") {
    return { code: "P1", rank: 1, cls: "bg-amber-100 text-amber-800 border-amber-200" };
  }
  if (p === "low" || p === "p3") {
    return { code: "P3", rank: 3, cls: "bg-slate-100 text-slate-700 border-slate-200" };
  }
  return { code: "P2", rank: 2, cls: "bg-sky-100 text-sky-800 border-sky-200" };
}

function getOwnerColorClass(name: string): string {
  const colors = [
    "bg-blue-600",
    "bg-emerald-600",
    "bg-rose-600",
    "bg-violet-600",
    "bg-amber-600",
    "bg-cyan-600",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return colors[Math.abs(hash) % colors.length];
}

export default function MyDay() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const today = crmToday();
  const { data: userRoles = [] } = useUserRoles();
  const { data: isAdmin = false } = useIsAdmin();
  const { data: isOwner = false } = useIsOwner();
  const { data: myProfile } = useMyProfile();
  const { data: allProfiles = [] } = useAllProfiles();
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  const [deptTab, setDeptTab] = useState<string>("all");
  const [taskSearch, setTaskSearch] = useState<string>("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"pending" | "completed" | "all">("pending");
  const [sortBy, setSortBy] = useState<"due_date" | "priority" | "title">("due_date");
  const [quickTitle, setQuickTitle] = useState<string>("");
  const [quickPriority, setQuickPriority] = useState<string>("medium");
  const [quickAssignee, setQuickAssignee] = useState<string>("self");
  const [quickDept, setQuickDept] = useState<string>("Operations");
  const [quickDueDate, setQuickDueDate] = useState<string>("");

  const myProfileMetaQuery = useQuery({
    queryKey: ["my-day", "profile-meta", user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("department,job_title")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { department: string | null; job_title: string | null } | null;
    },
  });

  const leadsQuery = useQuery({
    queryKey: ["my-day", "leads", user?.id],
    enabled: !!user?.id,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id,name,phone,company,stage,status,temperature,next_call_date,business_status,assign_date,created_at")
        .eq("assigned_to", user!.id)
        .order("assign_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as MyLeadRow[];
    },
  });

  const activitiesQuery = useQuery({
    queryKey: ["my-day", "activities", user?.id, isOwner],
    enabled: !!user?.id,
    refetchInterval: 30_000,
    queryFn: async () => {
      let query = supabase
        .from("activities")
        .select("id,title,type,description,due_date,completed,completed_at,task_status,contact_name,created_at,assigned_to,user_id");

      if (isOwner) {
        query = query.or(`assigned_to.eq.${user!.id},user_id.eq.${user!.id}`);
      } else {
        query = query.eq("assigned_to", user!.id);
      }

      const { data, error } = await query
        .order("completed", { ascending: true })
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as MyActivityRow[];
    },
  });

  const projectTasksQuery = useQuery({
    queryKey: ["my-day", "project-tasks", user?.id, user?.email],
    enabled: !!user,
    refetchInterval: 45_000,
    queryFn: async () => {
      const filters: string[] = [];
      if (user?.id) filters.push(`assigned_to.eq.${user.id}`);
      if (user?.email) filters.push(`assigned_to_email.ilike.${user.email}`);
      if (filters.length === 0) return [];
      const { data, error } = await supabase
        .from("project_tasks")
        .select("id,project_id,task_name,status,due_date,priority,department,assigned_to_name,assigned_to_email,assigned_by_email,assigned_at,completion_date,created_at,projects(id,name,project_id)")
        .or(filters.join(","))
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as MyProjectTaskRow[];
    },
  });

  const toggleActivity = useMutation({
    mutationFn: async (activityId: string) => {
      const { error } = await supabase
        .from("activities")
        .update({
          completed: true,
          task_status: "completed",
          completed_at: new Date().toISOString(),
        })
        .eq("id", activityId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Task marked completed");
      void queryClient.invalidateQueries({ queryKey: ["my-day", "activities"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["my_tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["all_tasks"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update task");
    },
  });

  const completeProjectTask = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase
        .from("project_tasks")
        .update({
          status: "completed",
          completion_date: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Project task marked completed");
      void queryClient.invalidateQueries({ queryKey: ["my-day", "project-tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["my_tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["all_tasks"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update project task");
    },
  });

  const addQuickTask = useMutation({
    mutationFn: async () => {
      if (!user?.id || !quickTitle.trim()) return;
      const targetUserId = quickAssignee === "self" ? user.id : quickAssignee;
      const { error } = await supabase.from("activities").insert({
        title: quickTitle.trim(),
        type: effectiveQuickDept || "Task",
        task_status: quickPriority || "medium",
        due_date: quickDueDate || null,
        completed: false,
        assigned_to: targetUserId,
        user_id: user.id,
      });
      if (error) throw error;
      return targetUserId;
    },
    onSuccess: (targetUserId) => {
      const assignedName =
        targetUserId && targetUserId !== user?.id
          ? profileNameByUserId.get(targetUserId) || "employee"
          : null;
      toast.success(assignedName ? `Task assigned to ${assignedName}` : "Task added to My Day");
      setQuickTitle("");
      setQuickDueDate("");
      setQuickAssignee("self");
      void queryClient.invalidateQueries({ queryKey: ["my-day", "activities"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard-summary"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not add task");
    },
  });

  const activeLeads = useMemo(
    () =>
      (leadsQuery.data ?? []).filter(
        (l) => (l.business_status || "").toLowerCase() !== "deleted",
      ),
    [leadsQuery.data],
  );

  const dueCalls = useMemo(
    () => activeLeads.filter((l) => dueFollowup(l, today)),
    [activeLeads, today],
  );

  const newlyAssignedLeads = useMemo(
    () =>
      activeLeads
        .filter((l) => {
          const st = (l.stage || "").toLowerCase();
          const status = (l.status || "").toLowerCase();
          if (st === "converted" || st === "lost" || status === "converted" || status === "lost") {
            return false;
          }
          const assignedToday = toIstDateKey(l.assign_date) === today;
          const isUnworkedNew = (st === "new" || st === "") && !l.next_call_date;
          return assignedToday || isUnworkedNew;
        })
        .sort((a, b) =>
          (b.assign_date || b.created_at || "").localeCompare(a.assign_date || a.created_at || ""),
        ),
    [activeLeads, today],
  );

  const hotLeads = useMemo(
    () =>
      activeLeads.filter(
        (l) => l.temperature === "hot" && l.stage !== "converted" && l.stage !== "lost",
      ),
    [activeLeads],
  );

  const convertedCount = useMemo(
    () => activeLeads.filter((l) => l.stage === "converted" || l.status === "converted").length,
    [activeLeads],
  );

  const isSalesUser = useMemo(
    () =>
      isSalesMember({
        department: myProfileMetaQuery.data?.department,
        jobTitle: myProfileMetaQuery.data?.job_title,
        roles: userRoles,
      }),
    [myProfileMetaQuery.data, userRoles],
  );

  const showLeadsSection = isSalesUser || activeLeads.length > 0;
  const allProjectTasks = projectTasksQuery.data ?? [];
  const allCrmTasks = activitiesQuery.data ?? [];
  const projectTasks = useMemo(
    () => allProjectTasks.filter((t) => (t.status || "").trim().toLowerCase() !== "completed"),
    [allProjectTasks],
  );
  const crmTasks = useMemo(
    () => allCrmTasks.filter((t) => !t.completed),
    [allCrmTasks],
  );

  const ownerDisplayName =
    myProfile?.display_name?.trim() ||
    (user?.user_metadata as { full_name?: string } | undefined)?.full_name?.trim() ||
    user?.email?.split("@")[0] ||
    "Me";

  const profileNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of allProfiles) {
      if (p.user_id) {
        const name = p.display_name?.trim() || p.email?.split("@")[0] || "Employee";
        map.set(p.user_id, name);
      }
    }
    return map;
  }, [allProfiles]);

  const assigneeOptions = useMemo(() => {
    return allProfiles
      .filter((p) => p.user_id && p.user_id !== user?.id)
      .map((p) => ({
        user_id: p.user_id,
        label: p.display_name?.trim() || p.email?.split("@")[0] || p.email || "Employee",
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allProfiles, user?.id]);

  const unifiedTasks = useMemo(() => {
    const rows = [
      ...allProjectTasks.map((pt) => {
        const isCompleted = (pt.status || "").trim().toLowerCase() === "completed";
        return {
          id: pt.id,
          kind: "project" as const,
          title: pt.task_name,
          subtitle: pt.projects?.name || "Project",
          linkTo: `/projects/${pt.project_id}/tasks`,
          priority: pt.priority || "medium",
          owner: pt.assigned_to_name || ownerDisplayName,
          department: pt.department || myProfileMetaQuery.data?.department || "Project",
          assignedBy: pt.assigned_by_email ? pt.assigned_by_email.split("@")[0] : "Admin",
          assignedDate: pt.assigned_at || pt.created_at || "",
          dueDate: pt.due_date ? pt.due_date.slice(0, 10) : "",
          completed: isCompleted,
          completedDate: pt.completion_date || "",
        };
      }),
      ...allCrmTasks.map((act) => {
        const isAssignedToMe = !act.assigned_to || act.assigned_to === user?.id;
        const ownerName = isAssignedToMe
          ? ownerDisplayName
          : profileNameByUserId.get(act.assigned_to!) || "Employee";
        const assignedByName =
          act.user_id === act.assigned_to
            ? "Self"
            : act.user_id === user?.id
              ? ownerDisplayName
              : profileNameByUserId.get(act.user_id) || "Owner";
        return {
          id: act.id,
          kind: "activity" as const,
          title: act.title,
          subtitle: act.contact_name || "",
          linkTo: null as string | null,
          priority: act.task_status || "medium",
          owner: ownerName,
          department: act.type || myProfileMetaQuery.data?.department || "General",
          assignedBy: assignedByName,
          assignedDate: act.created_at || "",
          dueDate: act.due_date ? act.due_date.slice(0, 10) : "",
          completed: Boolean(act.completed),
          completedDate: act.completed_at || "",
        };
      }),
    ];

    const q = taskSearch.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (statusFilter === "pending" && row.completed) return false;
        if (statusFilter === "completed" && !row.completed) return false;
        if (deptTab !== "all" && row.department.toLowerCase() !== deptTab.toLowerCase()) {
          return false;
        }
        if (priorityFilter !== "all") {
          const p = getPriorityPill(row.priority).code;
          if (p !== priorityFilter) return false;
        }
        if (q) {
          return (
            row.title.toLowerCase().includes(q) ||
            row.subtitle.toLowerCase().includes(q) ||
            row.department.toLowerCase().includes(q) ||
            row.owner.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "priority") {
          return getPriorityPill(a.priority).rank - getPriorityPill(b.priority).rank;
        }
        if (sortBy === "title") {
          return a.title.localeCompare(b.title);
        }
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return 0;
      });
  }, [allProjectTasks, allCrmTasks, ownerDisplayName, profileNameByUserId, user?.id, myProfileMetaQuery.data?.department, statusFilter, deptTab, priorityFilter, taskSearch, sortBy]);

  const myDepartments = useMemo(
    () => parseDepartments(myProfileMetaQuery.data?.department),
    [myProfileMetaQuery.data?.department],
  );

  const departmentTabs = useMemo(() => {
    const set = new Set<string>(isAdmin ? employeeDepartments : myDepartments);
    for (const pt of projectTasks) {
      if (pt.department?.trim()) set.add(pt.department.trim());
    }
    for (const act of crmTasks) {
      if (act.type?.trim()) set.add(act.type.trim());
    }
    if (!isAdmin && set.size === 0) {
      return isSalesUser ? ["Sales"] : [];
    }
    return Array.from(set);
  }, [isAdmin, myDepartments, projectTasks, crmTasks, isSalesUser]);

  const quickDeptOptions = useMemo(() => {
    if (isAdmin) return [...employeeDepartments];
    if (myDepartments.length > 0) return myDepartments;
    return isSalesUser ? ["Sales"] : [...employeeDepartments];
  }, [isAdmin, myDepartments, isSalesUser]);

  const effectiveQuickDept = quickDeptOptions.includes(quickDept)
    ? quickDept
    : quickDeptOptions[0] || "Operations";

  const isLoading = leadsQuery.isLoading || activitiesQuery.isLoading || projectTasksQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Day</h1>
          <p className="text-sm text-muted-foreground">
            {showLeadsSection
              ? `Your leads, follow-ups, and assigned tasks for ${today}`
              : `Your assigned project tasks and to-dos for ${today}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {showLeadsSection && (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to="/leads?section=followups">
                  <PhoneCall className="mr-1.5 h-4 w-4" />
                  Follow-up Queue ({dueCalls.length})
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/leads">
                  Open Leads <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
            </>
          )}
          <Button asChild variant={showLeadsSection ? "outline" : "default"} size="sm">
            <Link to="/projects">
              <FolderKanban className="mr-1.5 h-4 w-4" />
              Open Projects
            </Link>
          </Button>
        </div>
      </div>

      {showLeadsSection ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <StatCard title="New Assigned" value={String(newlyAssignedLeads.length)} icon={Sparkles} />
          <StatCard title="Follow-ups Due" value={String(dueCalls.length)} icon={CalendarClock} />
          <StatCard title="Hot Active Leads" value={String(hotLeads.length)} icon={Flame} />
          <StatCard title="Project Tasks" value={String(projectTasks.length)} icon={FolderKanban} />
          <StatCard title="Open CRM Tasks" value={String(crmTasks.length)} icon={ListTodo} />
          <StatCard title="Converted Leads" value={String(convertedCount)} icon={CheckCircle2} />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard title="My Project Tasks" value={String(projectTasks.length)} icon={FolderKanban} />
          <StatCard title="My Assigned Tasks" value={String(crmTasks.length)} icon={ListTodo} />
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Lark / Airtable-style Unified Task Sheet */}
          <Card className="overflow-hidden shadow-sm">
            <div className="border-b bg-muted/30 px-4 pt-3 pb-2 flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setDeptTab("all")}
                className={`px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
                  deptTab === "all"
                    ? "border-primary text-primary bg-card"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                All Tasks ({projectTasks.length + crmTasks.length})
              </button>
              {departmentTabs.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setDeptTab(dept)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
                    deptTab.toLowerCase() === dept.toLowerCase()
                      ? "border-primary text-primary bg-card"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>

            <div className="border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-card">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                <div className="relative w-56">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    placeholder="Search task..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                  <SelectTrigger className="h-8 w-[140px] text-xs">
                    <SelectValue placeholder="Priority" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Priorities</SelectItem>
                    <SelectItem value="P0">P0 · Urgent</SelectItem>
                    <SelectItem value="P1">P1 · High</SelectItem>
                    <SelectItem value="P2">P2 · Medium</SelectItem>
                    <SelectItem value="P3">P3 · Low</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
                  <SelectTrigger className="h-8 w-[125px] text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="all">All Tasks</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                  <SelectTrigger className="h-8 w-[135px] text-xs">
                    <SelectValue placeholder="Sort" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="due_date">Sort: Due Date</SelectItem>
                    <SelectItem value="priority">Sort: Priority</SelectItem>
                    <SelectItem value="title">Sort: Name</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {isOwner && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => quickInputRef.current?.focus()}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add Record
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/20 hover:bg-muted/20">
                    <TableHead className="w-10 text-center text-xs">#</TableHead>
                    <TableHead className="min-w-[220px] text-xs">Task Description</TableHead>
                    <TableHead className="w-[85px] text-xs">Priority</TableHead>
                    <TableHead className="w-[140px] text-xs">Owner</TableHead>
                    <TableHead className="w-[125px] text-xs">Department</TableHead>
                    <TableHead className="w-[125px] text-xs">Assigned By</TableHead>
                    <TableHead className="w-[125px] text-xs">Assigned Date</TableHead>
                    <TableHead className="w-[110px] text-xs">Due Date</TableHead>
                    <TableHead className="w-[125px] text-xs">Completed Date</TableHead>
                    <TableHead className="w-[80px] text-center text-xs">Complete</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unifiedTasks.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="py-8 text-center text-sm text-muted-foreground">
                        {statusFilter === "completed"
                          ? "No completed tasks yet."
                          : "No pending tasks here. Add a record below or check another tab."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    unifiedTasks.map((row, idx) => {
                      const prio = getPriorityPill(row.priority);
                      const overdue = Boolean(!row.completed && row.dueDate && row.dueDate < today);
                      const initials = row.owner
                        .split(" ")
                        .map((p) => p[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase();
                      return (
                        <TableRow key={`${row.kind}-${row.id}`} className="hover:bg-muted/30">
                          <TableCell className="text-center text-xs text-muted-foreground font-mono">
                            {idx + 1}
                          </TableCell>
                          <TableCell>
                            {row.linkTo ? (
                              <Link
                                to={row.linkTo}
                                className={`font-medium text-sm hover:underline block ${
                                  row.completed ? "line-through text-muted-foreground" : ""
                                }`}
                              >
                                {row.title}
                              </Link>
                            ) : (
                              <span
                                className={`font-medium text-sm block ${
                                  row.completed ? "line-through text-muted-foreground" : ""
                                }`}
                              >
                                {row.title}
                              </span>
                            )}
                            {row.subtitle && (
                              <span className="text-[11px] text-muted-foreground">{row.subtitle}</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`text-[11px] font-semibold ${prio.cls}`}>
                              {prio.code}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-6 w-6 rounded-full text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0 ${getOwnerColorClass(row.owner)}`}
                              >
                                {initials || "ME"}
                              </span>
                              <span className="text-xs font-medium truncate max-w-[120px]">
                                {row.owner}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="text-[11px] bg-violet-100 text-violet-800 border-violet-200">
                              {row.department}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground capitalize">
                            {row.assignedBy}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.assignedDate ? safeFormatDate(row.assignedDate, "dd MMM yyyy") : "—"}
                          </TableCell>
                          <TableCell className={`text-xs ${overdue ? "text-red-600 font-semibold" : "text-muted-foreground"}`}>
                            {row.dueDate ? (overdue ? `${row.dueDate} (Late)` : row.dueDate) : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.completed && row.completedDate
                              ? safeFormatDate(row.completedDate, "dd MMM yyyy")
                              : "—"}
                          </TableCell>
                          <TableCell className="text-center">
                            <Checkbox
                              checked={row.completed}
                              aria-label={`Complete ${row.title}`}
                              disabled={row.completed || completeProjectTask.isPending || toggleActivity.isPending}
                              onCheckedChange={() => {
                                if (row.completed) return;
                                if (row.kind === "project") {
                                  completeProjectTask.mutate(row.id);
                                } else {
                                  toggleActivity.mutate(row.id);
                                }
                              }}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}

                  {/* Inline Quick-Add Row (Owner only) */}
                  {isOwner && (
                  <TableRow className="bg-muted/10 hover:bg-muted/20">
                    <TableCell className="text-center text-muted-foreground">
                      <Plus className="h-3.5 w-3.5 mx-auto" />
                    </TableCell>
                    <TableCell>
                      <Input
                        ref={quickInputRef}
                        value={quickTitle}
                        onChange={(e) => setQuickTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && quickTitle.trim()) {
                            e.preventDefault();
                            addQuickTask.mutate();
                          }
                        }}
                        placeholder="Add a task and press Enter..."
                        className="h-8 text-xs border-dashed"
                      />
                    </TableCell>
                    <TableCell>
                      <Select value={quickPriority} onValueChange={setQuickPriority}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="urgent">P0</SelectItem>
                          <SelectItem value="high">P1</SelectItem>
                          <SelectItem value="medium">P2</SelectItem>
                          <SelectItem value="low">P3</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Select value={quickAssignee} onValueChange={setQuickAssignee}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="self">{ownerDisplayName} (Self)</SelectItem>
                          {assigneeOptions.map((emp) => (
                            <SelectItem key={emp.user_id} value={emp.user_id}>
                              {emp.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Select value={effectiveQuickDept} onValueChange={setQuickDept}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {quickDeptOptions.map((d) => (
                            <SelectItem key={d} value={d}>
                              {d}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {quickAssignee === "self" ? "Self" : ownerDisplayName}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{today}</TableCell>
                    <TableCell>
                      <Input
                        type="date"
                        value={quickDueDate}
                        onChange={(e) => setQuickDueDate(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">—</TableCell>
                    <TableCell className="text-center">
                      <Button
                        size="sm"
                        className="h-8 px-2.5 text-xs"
                        disabled={!quickTitle.trim() || addQuickTask.isPending}
                        onClick={() => addQuickTask.mutate()}
                      >
                        Add
                      </Button>
                    </TableCell>
                  </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>

          {showLeadsSection && (
            <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Newly Assigned Leads
                <Badge variant="secondary">{newlyAssignedLeads.length}</Badge>
              </CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                <Link to="/leads">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {newlyAssignedLeads.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No new unworked leads assigned to you right now.
                </p>
              ) : (
                newlyAssignedLeads.slice(0, 12).map((lead) => {
                  const isAssignedToday = toIstDateKey(lead.assign_date) === today;
                  return (
                    <div
                      key={lead.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/leads?leadId=${lead.id}`}
                            className="font-medium text-sm hover:underline truncate"
                          >
                            {lead.name}
                          </Link>
                          <Badge variant={isAssignedToday ? "default" : "secondary"} className="text-[10px]">
                            {isAssignedToday ? "Assigned Today" : "New"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {lead.company || "No company"} · {formatStageLabel(lead.stage || "new")}
                          {lead.assign_date ? ` · ${safeFormatDate(lead.assign_date, "dd MMM, hh:mm a")}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {lead.phone && (
                          <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                            <a href={`tel:${lead.phone}`} aria-label={`Call ${lead.name}`}>
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" className="h-8 text-xs" asChild>
                          <Link to={`/leads?leadId=${lead.id}`}>Open</Link>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <PhoneCall className="h-4 w-4 text-primary" />
                Due & Overdue Calls
                <Badge variant="secondary">{dueCalls.length}</Badge>
              </CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                <Link to="/leads?section=followups">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {dueCalls.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  All caught up! No overdue or due follow-up calls right now.
                </p>
              ) : (
                dueCalls.slice(0, 10).map((lead) => {
                  const dateOnly = lead.next_call_date?.slice(0, 10) ?? "";
                  const overdue = dateOnly && dateOnly < today;
                  return (
                    <div
                      key={lead.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/leads?leadId=${lead.id}`}
                            className="font-medium text-sm hover:underline truncate"
                          >
                            {lead.name}
                          </Link>
                          <Badge variant={overdue ? "destructive" : "secondary"} className="text-[10px]">
                            {overdue ? `Overdue (${dateOnly})` : "Today"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {lead.company || "No company"} · {formatStageLabel(lead.stage)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {lead.phone && (
                          <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                            <a href={`tel:${lead.phone}`} aria-label={`Call ${lead.name}`}>
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" className="h-8 text-xs" asChild>
                          <Link to={`/leads?leadId=${lead.id}`}>Open</Link>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
          )}
        </div>
      )}
    </div>
  );
}

