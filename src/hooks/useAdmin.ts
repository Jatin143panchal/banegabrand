// hooks/useAdmin.ts

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

import { isAdminOrOwnerRole, isOwnerRole, type AppRole } from "@/lib/roles";
export type { AppRole } from "@/lib/roles";

/** Keep legacy leadership roles compatible with admin screens. */
export function normalizeRole(role: string): AppRole {
  const r = (role || "").toLowerCase().trim();
  if (r === "admin" || r === "owner" || r === "tl" || r === "hr_manager" || r === "manager") {
    return "admin";
  }
  return "employee";
}

export function useUserRoles() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["user_roles", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map(row => row.role);
    },
  });
}

export function useIsAdmin() {
  const { data: roles = [], isLoading } = useUserRoles();
  return { data: roles.some(role => normalizeRole(role) === "admin"), isLoading };
}

export function useIsOwner() {
  const { data: roles = [], isLoading } = useUserRoles();
  return { data: isOwnerRole(roles), isLoading };
}

export function useIsOwnerOrAdmin() {
  const { data: roles = [], isLoading } = useUserRoles();
  return { data: isAdminOrOwnerRole(roles), isLoading };
}

export const useIsManager = useIsAdmin;
export const useCanAssignTasks = useIsAdmin;

export function useHasRole(...allowed: string[]) {
  const { data: roles = [], isLoading } = useUserRoles();
  return { data: roles.some(role => allowed.includes(normalizeRole(role)) || normalizeRole(role) === "admin"), isLoading };
}

type DirectoryProfile = { id: string; user_id: string; display_name: string | null; email: string | null };

export function useAllProfiles() {
  const { user } = useAuth();
  const storageKey = "directory_profiles_" + user?.id;
  return useQuery<DirectoryProfile[]>({
    queryKey: ["all_profiles", user?.id, "directory"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id,user_id,display_name,email");
      if (error) throw error;
      if (typeof window !== "undefined" && data) {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(data));
        } catch { /* Storage is optional. */ }
      }
      return data;
    },
    staleTime: 5 * 60 * 1000,
    initialDataUpdatedAt: 0,
    initialData: () => {
      if (typeof window !== "undefined") {
        try {
          const cached = sessionStorage.getItem(storageKey);
          if (cached) {
            const rows = JSON.parse(cached);
            if (Array.isArray(rows)) return rows;
          }
        } catch { /* Ignore an unavailable or malformed profile cache. */ }
      }
      return undefined;
    },
  });
}

export function useAdminQuery<T>(
  table: "leads" | "deals" | "activities" | "profiles" | "attendance"
) {
  return useQuery({
    queryKey: ["admin", table],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data as T[];
    },
  });
}
