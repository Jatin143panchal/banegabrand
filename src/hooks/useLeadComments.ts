import type { TablesUpdate } from "@/integrations/supabase/types";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { checkLeadRecipient } from "@/lib/followups";
import { logLeadActivity } from "@/hooks/useLeadActivity";
import { parseCallTimeFromText, upsertCallTimeInRemark } from "@/lib/callScheduler";

export interface LeadComment {
  id: string;
  lead_id: string;
  user_id: string | null;
  comment: string;
  call_outcome: string | null;
  next_call_date: string | null;
  created_at: string;
}

export function useLeadComments(leadId: string | null) {
  return useQuery({
    queryKey: ["lead_comments", leadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lead_comments")
        .select("*")
        .eq("lead_id", leadId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as LeadComment[];
    },
    enabled: !!leadId,
  });
}

export function useAddLeadComment() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      leadId,
      comment,
      callOutcome,
      nextCallDate,
      nextCallTime,
      dueDate,
    }: {
      leadId: string;
      comment: string;
      callOutcome?: string;
      nextCallDate?: string;
      nextCallTime?: string;
      dueDate?: string;
    }) => {
      const parsedFromComment = parseCallTimeFromText(comment);
      const effectiveTime24 = nextCallTime || parsedFromComment?.time24;

      if (dueDate) {
        const { error } = await supabase.rpc("finish_followup_call", {
          _lead_id: leadId, _expected_date: dueDate, _outcome: callOutcome ?? "", _note: comment, _next_date: nextCallDate ?? null,
        });
        if (!error) {
          if (effectiveTime24) {
            await supabase.from("leads").update({ remark: upsertCallTimeInRemark(comment, effectiveTime24) }).eq("id", leadId);
          }
          window.dispatchEvent(new CustomEvent("crm:leads-updated"));
          return;
        }
        // Older installations can still record a call before changing its schedule.
        if (error.code !== "PGRST202") throw new Error(error.message);
        const { data: current, error: readError } = await supabase.from("leads").select("id,assign_date")
          .eq("id", leadId).eq("assigned_to", user!.id).eq("next_call_date", dueDate).maybeSingle();
        if (readError || !current) throw new Error(readError?.message || "Follow-up changed. Refresh the lead.");
        const since = Math.max(Date.parse(dueDate + "T00:00:00+05:30"), current.assign_date ? Date.parse(current.assign_date) : 0);
        const attempt = await supabase.from("lead_activity_log").select("id").eq("lead_id", leadId)
          .eq("user_id", user!.id).eq("action", "called").gte("created_at", new Date(since).toISOString()).limit(1);
        if (attempt.error || !attempt.data?.length) throw new Error(attempt.error?.message || "Use Call on this lead before saving the outcome.");
      }
      const { data, error } = await supabase
        .from("lead_comments")
        .insert({
          lead_id: leadId,
          user_id: user!.id,
          comment,
          call_outcome: callOutcome || null,
          next_call_date: nextCallDate || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (nextCallDate || dueDate || effectiveTime24) {
        const patch: Pick<TablesUpdate<"leads">, "next_call_date" | "remark"> = {};
        if (nextCallDate || dueDate) patch.next_call_date = nextCallDate ?? null;
        if (effectiveTime24) patch.remark = upsertCallTimeInRemark(comment, effectiveTime24);
        let update = supabase.from("leads").update(patch).eq("id", leadId);
        if (dueDate) update = update.eq("assigned_to", user!.id).eq("next_call_date", dueDate);
        const result = await update.select("id").maybeSingle();
        if (result.error || !result.data) throw new Error("Call note saved. Schedule was not updated: " + (result.error?.message || "lead changed"));
        window.dispatchEvent(new CustomEvent("crm:leads-updated"));
      }

      await logLeadActivity(leadId, user!.id, "note", comment);
      return data;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["lead_comments", vars.leadId] });
      queryClient.invalidateQueries({ queryKey: ["crm", "leads"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
      queryClient.invalidateQueries({ queryKey: ["lead_activity_log"] });
    },
  });
}

export function useBulkAssignLeads() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ leadIds, assignedTo }: { leadIds: string[]; assignedTo: string }) => {
      await checkLeadRecipient(assignedTo);
      const { error } = await supabase
        .from("leads")
        .update({ assigned_to: assignedTo })
        .in("id", leadIds);
      if (error) throw error;
      return leadIds.length;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm", "leads"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
    },
  });
}
