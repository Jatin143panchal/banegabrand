import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { loadMergedProjectSchedules, type ProjectScheduleLoadResult } from "@/lib/projectScheduleStore";

const empty: ProjectScheduleLoadResult = { schedules: [], projects: [], projectStatusById: new Map() };

export function useProjectSchedules(enabled = true, poll = false) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["project-schedules", user?.id],
    enabled: enabled && !!user,
    queryFn: () => loadMergedProjectSchedules(user!.id, user!.email),
    staleTime: 60_000,
    refetchInterval: poll && enabled ? 60_000 : false,
  });
  return { ...query, data: query.data ?? empty };
}
