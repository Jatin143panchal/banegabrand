import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAllProfiles, useCanAssignTasks } from "@/hooks/useAdmin";
import { DayWiseAssignmentsTab } from "@/components/DayWiseAssignmentsTab";
import { Button } from "@/components/ui/button";
import { CalendarDays, Loader2, RefreshCw } from "lucide-react";
import type { DbLead } from "@/lib/leadConstants";

async function fetchAllAssignedLeads(signal?: AbortSignal): Promise<DbLead[]> {
  const PAGE_SIZE = 500;
  const allRows: DbLead[] = [];
  let offset = 0;
  let totalCount: number | null = null;

  while (true) {
    let q = supabase
      .from("leads")
      .select("*", { count: offset === 0 ? "exact" : undefined })
      .not("assigned_to", "is", null)
      .order("assign_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + PAGE_SIZE - 1);

    if (signal) {
      q = q.abortSignal(signal);
    }

    const { data, count, error } = await q;
    if (error) throw error;
    if (offset === 0 && typeof count === "number") {
      totalCount = count;
    }

    const batch = (data as DbLead[]) || [];
    if (batch.length === 0) break;
    allRows.push(...batch);
    offset += batch.length;

    if (totalCount !== null) {
      if (offset >= totalCount) break;
    } else if (batch.length < PAGE_SIZE) {
      break;
    }
  }

  const seen = new Set<string>();
  return allRows.filter((row) => {
    if (!row?.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

export default function DayWiseAssigned() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: canAssign = false } = useCanAssignTasks();
  const { data: profiles = [] } = useAllProfiles();

  const cachedTeamLeads = queryClient.getQueryData<DbLead[]>(["global_leads_cache", user?.id, true]);

  const leadsQuery = useQuery({
    queryKey: ["day-wise-assigned-leads", user?.id],
    enabled: !!user?.id && canAssign,
    refetchInterval: 30_000,
    initialData: cachedTeamLeads?.length ? cachedTeamLeads : undefined,
    initialDataUpdatedAt: 0,
    queryFn: ({ signal }) => fetchAllAssignedLeads(signal),
  });

  const typedProfiles = profiles as { user_id: string; display_name: string | null; email?: string | null }[];

  const profileNames = useMemo(
    () =>
      new Map<string, string>(
        typedProfiles.map((p) => [p.user_id, p.display_name?.trim() || p.email?.trim() || "Unnamed User"]),
      ),
    [typedProfiles],
  );

  const getProfileName = (id: string | null) =>
    id ? profileNames.get(id) ?? "Unknown" : "Unassigned";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
            <CalendarDays size={22} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Day-Wise Assigned</h1>
            <p className="text-muted-foreground text-sm">
              Track daily lead assignments by employee and drill down into assigned leads.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={leadsQuery.isFetching}
          onClick={() => void leadsQuery.refetch()}
        >
          <RefreshCw className={`mr-1.5 h-4 w-4 ${leadsQuery.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {leadsQuery.isLoading && !leadsQuery.data ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : leadsQuery.isError ? (
        <div role="alert" className="rounded-lg border p-4 text-sm text-destructive flex items-center justify-between">
          <span>Could not load assigned leads.</span>
          <Button variant="outline" size="sm" onClick={() => void leadsQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <DayWiseAssignmentsTab
          leads={leadsQuery.data ?? []}
          profiles={typedProfiles}
          getProfileName={getProfileName}
          onOpenLead={(lead) => navigate(`/leads?leadId=${lead.id}`)}
          onFilterEmployeeLeads={(empId) => navigate(`/leads?employee=${empId}`)}
        />
      )}
    </div>
  );
}
