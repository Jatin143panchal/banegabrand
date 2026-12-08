import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMyProjectAccessScope } from "@/hooks/useProjectAccess";
import { loadMergedProjectSchedules, type ProjectScheduleLoadResult } from "@/lib/projectScheduleStore";

const empty: ProjectScheduleLoadResult = { schedules: [], projects: [], projectStatusById: new Map() };

export function useProjectSchedules(enabled = true, poll = false) {
  const { user } = useAuth();
  const projectAccess = useMyProjectAccessScope();
  const query = useQuery({
    queryKey: ["project-schedules", user?.id],
    enabled: enabled && !!user,
    queryFn: () => loadMergedProjectSchedules(user!.id, user!.email),
    staleTime: 60_000,
    refetchInterval: poll && enabled ? 60_000 : false,
  });

  const filteredData = useMemo(() => {
    const raw = query.data;
    if (!raw) return empty;
    if (projectAccess.isAdmin) return raw;

    const visibleProjects = raw.projects.filter((p) =>
      projectAccess.canViewProject({ id: p.id, project_manager: p.project_manager ?? null }),
    );
    const visibleIds = new Set(visibleProjects.map((p) => p.id));
    const visibleSchedules = raw.schedules.filter((s) => visibleIds.has(s.projectId));
    const visibleStatusById = new Map<string, string | null>();
    visibleIds.forEach((id) => {
      if (raw.projectStatusById.has(id)) {
        visibleStatusById.set(id, raw.projectStatusById.get(id) ?? null);
      }
    });

    return {
      schedules: visibleSchedules,
      projects: visibleProjects,
      projectStatusById: visibleStatusById,
    };
  }, [query.data, projectAccess]);

  return {
    ...query,
    isLoading: query.isLoading || projectAccess.isLoading,
    data: filteredData,
  };
}
