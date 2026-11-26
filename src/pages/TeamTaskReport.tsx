import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAllProfiles } from "@/hooks/useAdmin";
import { formatStatusLabel } from "@/lib/roles";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";

export default function TeamTaskReport() {
  const { data: profiles = [] } = useAllProfiles();
  const { data: tasks = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["team_tasks_all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("activities").select("id,title,description,assigned_to,task_status,completed,due_date,employee_remarks").order("created_at", { ascending: false });
      if (error) throw error;
      return data as any[];
    },
  });

  if (isLoading) return <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (isError) return (
    <div role="alert" className="p-6 text-sm text-destructive flex items-center gap-3">
      <span>Could not load team tasks{error instanceof Error ? `: ${error.message}` : "."}</span>
      <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
    </div>
  );

  const names = new Map(profiles.map(p => [p.user_id, p.display_name]));
  const nameOf = (uid: string | null) => (uid && names.get(uid)) || "Unassigned";
  const totals = new Map<string, { total: number; completed: number; inProgress: number; pending: number; blocked: number }>();
  for (const task of tasks) {
    if (!task.assigned_to) continue;
    const row = totals.get(task.assigned_to) ?? { total: 0, completed: 0, inProgress: 0, pending: 0, blocked: 0 };
    row.total++;
    if ((task.task_status || (task.completed ? "completed" : "pending")) === "completed") row.completed++;
    if (task.task_status === "in_progress") row.inProgress++;
    if (!task.task_status || task.task_status === "pending") row.pending++;
    if (task.task_status === "blocked") row.blocked++;
    totals.set(task.assigned_to, row);
  }
  const perUser = profiles.flatMap(p => {
    const row = totals.get(p.user_id);
    return row ? [{ ...p, ...row, pct: Math.round(row.completed / row.total * 100) }] : [];
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Team Task Report</h1>
        <p className="text-muted-foreground">Owner / HR / TL view of every team member's tasks</p>
      </div>

      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">Team Summary</TabsTrigger>
          <TabsTrigger value="all">All Tasks</TabsTrigger>
        </TabsList>

        <TabsContent value="summary">
          <Card>
            <CardHeader><CardTitle className="text-base">Per-Employee Performance</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Done</TableHead>
                    <TableHead>In Progress</TableHead>
                    <TableHead>Pending</TableHead>
                    <TableHead>Blocked</TableHead>
                    <TableHead className="w-[180px]">Completion</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {perUser.map(u => (
                    <TableRow key={u.user_id}>
                      <TableCell className="font-medium">{u.display_name || "—"}</TableCell>
                      <TableCell>{u.total}</TableCell>
                      <TableCell><Badge variant="secondary">{u.completed}</Badge></TableCell>
                      <TableCell>{u.inProgress}</TableCell>
                      <TableCell>{u.pending}</TableCell>
                      <TableCell>{u.blocked > 0 ? <Badge variant="destructive">{u.blocked}</Badge> : 0}</TableCell>
                      <TableCell><div className="flex items-center gap-2"><Progress value={u.pct} className="flex-1" /><span className="text-xs">{u.pct}%</span></div></TableCell>
                    </TableRow>
                  ))}
                  {perUser.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-8 text-sm text-muted-foreground">No tasks yet</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="all">
          <Card>
            <CardHeader><CardTitle className="text-base">All Tasks ({tasks.length})</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead>Assignee</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead>Remarks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tasks.map(t => (
                    <TableRow key={t.id}>
                      <TableCell><p className="font-medium text-sm">{t.title}</p><p className="text-xs text-muted-foreground">{t.description}</p></TableCell>
                      <TableCell className="text-sm">{nameOf(t.assigned_to)}</TableCell>
                      <TableCell><Badge variant="outline">{formatStatusLabel(t.task_status || (t.completed ? "completed" : "pending"))}</Badge></TableCell>
                      <TableCell className="text-sm">{t.due_date || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-xs">{t.employee_remarks || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
