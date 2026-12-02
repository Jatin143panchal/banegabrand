import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { crmToday, dueFollowup } from "@/lib/followups";
import { toIstDateKey } from "@/lib/dayWiseAssignments";
import { formatStageLabel, safeFormatDate } from "@/lib/leadConstants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { StatCard } from "@/components/StatCard";
import {
  CalendarClock,
  CheckCircle2,
  Flame,
  FolderKanban,
  Loader2,
  Phone,
  PhoneCall,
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
  task_status: string | null;
  contact_name: string | null;
}

interface MyProjectTaskRow {
  id: string;
  project_id: string;
  task_name: string;
  status: string | null;
  due_date: string | null;
  priority: string | null;
  projects: { id: string; name: string; project_id: string | null } | null;
}

export default function MyDay() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const today = crmToday();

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
    queryKey: ["my-day", "activities", user?.id],
    enabled: !!user?.id,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activities")
        .select("id,title,type,description,due_date,completed,task_status,contact_name")
        .eq("assigned_to", user!.id)
        .eq("completed", false)
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as MyActivityRow[];
    },
  });

  const projectTasksQuery = useQuery({
    queryKey: ["my-day", "project-tasks", user?.email],
    enabled: !!user?.email,
    refetchInterval: 45_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_tasks")
        .select("id,project_id,task_name,status,due_date,priority,projects(id,name,project_id)")
        .ilike("assigned_to_email", user!.email!)
        .neq("status", "completed")
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as MyProjectTaskRow[];
    },
  });

  const toggleActivity = useMutation({
    mutationFn: async (activityId: string) => {
      const { error } = await supabase
        .from("activities")
        .update({ completed: true, task_status: "completed" })
        .eq("id", activityId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Task marked completed");
      void queryClient.invalidateQueries({ queryKey: ["my-day", "activities"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard-summary"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update task");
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

  const isLoading = leadsQuery.isLoading || activitiesQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Day</h1>
          <p className="text-sm text-muted-foreground">
            Your priority calls, follow-ups, and assigned project tasks for {today}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard title="New Assigned" value={String(newlyAssignedLeads.length)} icon={Sparkles} />
        <StatCard title="Follow-ups Due" value={String(dueCalls.length)} icon={CalendarClock} />
        <StatCard title="Hot Active Leads" value={String(hotLeads.length)} icon={Flame} />
        <StatCard
          title="Open CRM Tasks"
          value={String((activitiesQuery.data ?? []).length)}
          icon={ListTodo}
        />
        <StatCard title="Converted Leads" value={String(convertedCount)} icon={CheckCircle2} />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (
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

          <Card>
            <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ListTodo className="h-4 w-4 text-primary" />
                  My Assigned Tasks
                  <Badge variant="secondary">{(activitiesQuery.data ?? []).length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {(activitiesQuery.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    No pending tasks assigned to you.
                  </p>
                ) : (
                  (activitiesQuery.data ?? []).slice(0, 8).map((task) => (
                    <div
                      key={task.id}
                      className="flex items-start gap-3 rounded-lg border p-2.5 hover:bg-muted/30"
                    >
                      <Checkbox
                        aria-label={`Complete ${task.title}`}
                        onCheckedChange={() => toggleActivity.mutate(task.id)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-tight">{task.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {task.contact_name ? `${task.contact_name} · ` : ""}
                          {task.due_date ? `Due ${task.due_date.slice(0, 10)}` : "No due date"}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {task.task_status || task.type}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FolderKanban className="h-4 w-4 text-primary" />
                  My Project Deliverables
                  <Badge variant="secondary">{(projectTasksQuery.data ?? []).length}</Badge>
                </CardTitle>
                <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                  <Link to="/projects">Projects</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {(projectTasksQuery.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    No pending project tasks matched to your email.
                  </p>
                ) : (
                  (projectTasksQuery.data ?? []).slice(0, 8).map((pt) => (
                    <Link
                      key={pt.id}
                      to={`/projects/${pt.project_id}/tasks`}
                      className="flex items-center justify-between gap-2 rounded-lg border p-2.5 hover:bg-muted/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{pt.task_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {pt.projects?.name || "Project"}
                          {pt.due_date ? ` · Due ${pt.due_date.slice(0, 10)}` : ""}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {pt.priority || "normal"}
                      </Badge>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
        </div>
      )}
    </div>
  );
}

