import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useAdmin";
import { useMyProfile } from "@/hooks/useMyProfile";
import { supabase } from "@/integrations/supabase/client";
import { isProjectVisibleToUser } from "@/lib/projectAccess";

export interface ProjectAccessScope {
  isAdmin: boolean;
  isLoading: boolean;
  assignedTaskProjectIds: Set<string>;
  assignedDeptProjectIds: Set<string>;
  userNames: string[];
  canViewProject: (project: { id: string; project_manager: string | null | undefined }) => boolean;
}

export function useMyProjectAccessScope(): ProjectAccessScope {
  const { user } = useAuth();
  const { data: isAdmin = false, isLoading: roleLoading } = useIsAdmin();
  const { data: myProfile } = useMyProfile();

  const scopeQuery = useQuery({
    queryKey: ["my-project-access-scope", user?.id, user?.email],
    enabled: !!user && !roleLoading && !isAdmin,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const taskFilters: string[] = [];
      if (user?.id) taskFilters.push(`assigned_to.eq.${user.id}`);
      if (user?.email) taskFilters.push(`assigned_to_email.ilike.${user.email}`);

      const [tasksRes, deptsRes] = await Promise.all([
        taskFilters.length > 0
          ? supabase
              .from("project_tasks")
              .select("project_id")
              .or(taskFilters.join(","))
              .abortSignal(signal)
          : Promise.resolve({ data: [] as { project_id: string }[], error: null }),
        user?.email
          ? supabase
              .from("project_departments")
              .select("project_id")
              .ilike("manager_email", user.email)
              .abortSignal(signal)
          : Promise.resolve({ data: [] as { project_id: string }[], error: null }),
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (deptsRes.error) throw deptsRes.error;

      return {
        taskProjectIds: (tasksRes.data ?? []).map((r) => r.project_id).filter(Boolean),
        deptProjectIds: (deptsRes.data ?? []).map((r) => r.project_id).filter(Boolean),
      };
    },
  });

  const assignedTaskProjectIds = new Set(scopeQuery.data?.taskProjectIds ?? []);
  const assignedDeptProjectIds = new Set(scopeQuery.data?.deptProjectIds ?? []);

  const userNames = [
    myProfile?.display_name,
    (user?.user_metadata as { full_name?: string } | undefined)?.full_name,
    user?.email,
  ].filter((v): v is string => Boolean(v && v.trim()));

  const canViewProject = (project: { id: string; project_manager: string | null | undefined }) =>
    isProjectVisibleToUser({
      isAdmin,
      projectId: project.id,
      projectManagerRaw: project.project_manager,
      userId: user?.id,
      userEmail: user?.email,
      userNames,
      assignedTaskProjectIds,
      assignedDeptProjectIds,
    });

  return {
    isAdmin,
    isLoading: roleLoading || (!isAdmin && scopeQuery.isLoading),
    assignedTaskProjectIds,
    assignedDeptProjectIds,
    userNames,
    canViewProject,
  };
}

