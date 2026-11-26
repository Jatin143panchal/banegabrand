import { supabase } from "@/integrations/supabase/client";

// India Standard Time has a fixed UTC offset.
let cachedDay = -1;
let cachedDate = "";
export function crmToday(now = Date.now()) {
  const day = Math.floor((now + 330 * 60_000) / 86_400_000);
  if (day !== cachedDay) {
    cachedDay = day;
    cachedDate = new Date(day * 86_400_000).toISOString().slice(0, 10);
  }
  return cachedDate;
}

export function dueFollowup(lead: { next_call_date?: string | null; stage?: string | null; status?: string | null }, today: string) {
  return !!lead.next_call_date && lead.next_call_date.slice(0, 10) <= today &&
    ![lead.stage, lead.status].some(value => ["converted", "lost"].includes(value?.toLowerCase() ?? ""));
}

export async function checkLeadRecipient(userId: string) {
  const { data, error } = await supabase.from("leads").select("id")
    .eq("assigned_to", userId).lte("next_call_date", crmToday())
    .or("stage.is.null,stage.not.in.(lost,converted)").not("status", "in", "(lost,converted)").limit(1);
  if (error) throw new Error(error.message);
  if (data?.length) throw new Error("Assignment blocked. The employee must log a call for every due follow-up and complete it or set a future date.");
}
