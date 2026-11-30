import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type SettingsTable = "lead_sources" | "categories" | "expense_heads" | "templates" | "terms_conditions" | "custom_fields" | "services" | "modules" | "email_settings" | "dashboard_columns";

export function useSettingsQuery<T>(table: SettingsTable) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["settings", table, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data as T[];
    },
    enabled: !!user,
  });
}

export function useSettingsInsert(table: SettingsTable) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const { error } = await supabase.from(table).insert<TablesInsert<SettingsTable>>({ ...values, user_id: user!.id } as TablesInsert<SettingsTable>);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings", table] }); toast.success("Added successfully"); },
    onError: e => toast.error(e.message),
  });
}

export function useSettingsUpdate(table: SettingsTable) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...values }: { id: string } & Record<string, unknown>) => {
      const { error } = await supabase.from(table).update(values as TablesUpdate<SettingsTable>).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings", table] }); toast.success("Updated successfully"); },
    onError: e => toast.error(e.message),
  });
}

export function useSettingsDelete(table: SettingsTable) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings", table] }); toast.success("Deleted successfully"); },
    onError: e => toast.error(e.message),
  });
}
