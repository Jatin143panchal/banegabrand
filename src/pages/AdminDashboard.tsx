import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/StatCard";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAllProfiles } from "@/hooks/useAdmin";
import { formatStatusLabel } from "@/lib/roles";
import { fetchDashboardSummaryWithFallback } from "@/lib/supabaseFallbacks";
import { Users, Handshake, TrendingUp, IndianRupee, Target, Ban, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";
import LeadActivityFeed from "@/components/LeadActivityFeed";

const chartColors = ["hsl(210, 90%, 45%)", "hsl(170, 60%, 42%)", "hsl(38, 92%, 50%)"];

function LeadStatusChart({ data }: { data: { name: string; value: number }[] }) {
  const [highlight, setHighlight] = useState<string | null>(null);
  const total = data.reduce((sum, item) => sum + item.value, 0);
  let angle = -Math.PI / 2;
  const active = data.find(item => item.name === highlight);
  return <svg viewBox="0 0 200 200" className="mx-auto h-[200px] w-[200px]" aria-label="Lead business status">
    {data.map((item, i) => {
      const from = angle;
      const fraction = item.value / total;
      angle += fraction * 2 * Math.PI;
      const arc = [
        "M", 100 + 65 * Math.cos(from), 100 + 65 * Math.sin(from),
        "A", 65, 65, 0, fraction > 0.5 ? 1 : 0, 1, 100 + 65 * Math.cos(angle), 100 + 65 * Math.sin(angle),
      ].join(" ");
      const label = item.name + " " + item.value;
      return <g key={item.name} tabIndex={0} role="img" aria-label={label} fill="none" stroke={chartColors[i]} strokeWidth={30}
        onMouseEnter={() => setHighlight(item.name)} onMouseLeave={() => setHighlight(null)}
        onFocus={() => setHighlight(item.name)} onBlur={() => setHighlight(null)}>
        <title>{label}</title>
        {data.length === 1 ? <circle cx={100} cy={100} r={65} /> : <path d={arc} />}
      </g>;
    })}
    {active && <text x={100} y={104} textAnchor="middle" className="fill-foreground text-xs">{active.name} {active.value}</text>}
  </svg>;
}

const formatCurrency = (val: number) => `₹${(val / 100000).toFixed(1)}L`;

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const summary = useQuery({
    queryKey: ["admin", "dashboard-summary", user?.id],
    refetchInterval: 30_000,
    queryFn: () => fetchDashboardSummaryWithFallback(),
  });
  const recent = useQuery({
    queryKey: ["admin", "leads", "recent", user?.id],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id,name,status,value,business_status,assigned_to")
        .order("created_at", { ascending: false }).order("id").limit(10);
      if (error) throw error;
      return data;
    },
  });
  const { data: profiles = [], isLoading: pl } = useAllProfiles();

  if (summary.isError || recent.isError) return <div role="alert">Could not load dashboard. <button className="underline" onClick={() => { void summary.refetch(); void recent.refetch(); }}>Retry</button></div>;
  if (!summary.data || !recent.data || pl) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const { pipeline: totalPipeline, won_revenue: wonRevenue, no_go_leads: noGoLeads,
    done_leads: doneLeads, assigned_leads: assignedLeads, completed_tasks: completedActivities,
    total_tasks: totalActivities, active_leads: activeLeads } = summary.data;
  const workPercentage = totalActivities ? Math.round(completedActivities / totalActivities * 100) : 0;

  const getProfileName = (userId: string | null) => {
    if (!userId) return "Unassigned";
    const p = (profiles as Profile[]).find(p => p.user_id === userId);
    return p?.display_name || "Unknown";
  };

  const businessStatusData = [
    { 
      name: "Active", 
      value: activeLeads 
    },
    { name: "No-Go", value: noGoLeads },
    { name: "Done", value: doneLeads },
  ].filter(d => d.value > 0);

  const userStats = (profiles as Profile[])
    .map(p => {
      const { total, completed } = summary.data.by_employee[p.user_id] ?? { total: 0, completed: 0 };
      return {
        name: p.display_name || "Unknown",
        total,
        completed,
        percentage: total > 0 ? Math.round((completed / total) * 100) : 0,
      };
    })
    .filter(u => u.total > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
        <p className="text-muted-foreground">Overall business overview for BanegaBrand</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard 
          title="Total Pipeline" 
          value={formatCurrency(totalPipeline)} 
          icon={IndianRupee} 
        />
        <StatCard 
          title="Revenue Won" 
          value={formatCurrency(wonRevenue)} 
          icon={TrendingUp} 
        />
        <StatCard 
          title="Team Members" 
          value={String(profiles.length)} 
          icon={Users} 
        />
        <StatCard 
          title="Leads Assigned" 
          value={`${assignedLeads}/${summary.data.total_leads}`} 
          icon={Target} 
        />
        <StatCard 
          title="Open Deals" 
          value={String(summary.data.open_deals)} 
          icon={Handshake} 
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Overall Work Progress</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                Tasks completed: {completedActivities} / {totalActivities}
              </span>
              <span className="font-semibold">{workPercentage}%</span>
            </div>
            <Progress value={workPercentage} className="h-3" />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lead Business Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4 mb-4">
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <Target className="h-5 w-5 mx-auto mb-1 text-primary" />
                <p className="text-lg font-bold">
                  {activeLeads}
                </p>
                <p className="text-xs text-muted-foreground">Active</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <Ban className="h-5 w-5 mx-auto mb-1 text-destructive" />
                <p className="text-lg font-bold">{noGoLeads}</p>
                <p className="text-xs text-muted-foreground">No-Go</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-primary" />
                <p className="text-lg font-bold">{doneLeads}</p>
                <p className="text-xs text-muted-foreground">Done</p>
              </div>
            </div>
            {businessStatusData.length > 0 && (
              <LeadStatusChart data={businessStatusData} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Team Work Completion</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {userStats.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No assigned tasks yet
              </p>
            )}
            {userStats.map(u => (
              <div key={u.name} className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{u.name}</span>
                  <span className="text-muted-foreground">
                    {u.completed}/{u.total} ({u.percentage}%)
                  </span>
                </div>
                <Progress value={u.percentage} className="h-2" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All Leads Overview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {recent.data.map(lead => (
            <div
              key={lead.id}
              className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
            >
              <div>
                <p className="text-sm font-medium">{lead.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatCurrency(lead.value || 0)} · {getProfileName(lead.assigned_to)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    lead.status === "qualified"
                      ? "default"
                      : lead.status === "lost"
                      ? "destructive"
                      : "outline"
                  }
                >
                  {formatStatusLabel(lead.status)}
                </Badge>
                <Badge
                  variant={
                    lead.business_status === "no-go"
                      ? "destructive"
                      : lead.business_status === "done"
                      ? "secondary"
                      : "outline"
                  }
                >
                  {formatStatusLabel(lead.business_status || "active")}
                </Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <LeadActivityFeed />
    </div>
  );
}
