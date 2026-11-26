import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

const orderBy = {
  project_departments: "created_at",
  project_stages: "stage_order",
  project_tasks: "due_date",
  payments: "due_date",
  manufacturing_tracker: "stage",
  project_documents: "created_at",
  client_communications: "communication_date",
  project_notes: "created_at",
} as const;

export type ProjectDetailTable = keyof typeof orderBy;

export function useProjectRows<T extends ProjectDetailTable>(table: T, projectId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["project-detail", projectId, table],
    enabled: !!projectId && enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<Tables<T>[]> => {
      const ascending = !["project_documents", "client_communications", "project_notes"].includes(table);
      const { data, error } = await supabase.from(table as ProjectDetailTable).select("*")
        .eq("project_id", projectId!).order(orderBy[table], { ascending }).abortSignal(signal);
      if (error) throw error;
      return data as Tables<T>[];
    },
  });
}
