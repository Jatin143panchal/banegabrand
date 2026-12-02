import { Constants, type Database } from "@/integrations/supabase/types";
import { crmToday } from "@/lib/followups";
import { format } from "date-fns";

export type LeadStatus = Database["public"]["Enums"]["lead_status"];

export interface DbLead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: string | null;
  status: string;
  value: number | null;
  assigned_to: string | null;
  assign_date?: string | null;
  business_status: string | null;
  created_at: string;
  lead_type: string | null;
  address: string | null;
  cx_comment: string | null;
  budget: string | null;
  stage: string | null;
  sub_stage: string | null;
  remark: string | null;
  temperature?: string | null;
  next_call_date: string | null;
  lost_reason?: string | null;
  lost_date?: string | null;
  leegality_document_id?: string | null;
  leegality_status?: string | null;
  leegality_signed_at?: string | null;
  in_shared_pool?: boolean | null;
  claimed_from_pool?: boolean | null;
}

export const DEFAULT_LEAD_STAGE = "new";

export const LEAD_STAGES = [
  { value: "new",       label: "New",       color: "#3b82f6", bg: "#eff6ff", icon: "✨" },
  { value: "ringing",   label: "Ringing",   color: "#f97316", bg: "#fff7ed", icon: "📞" },
  { value: "callback",  label: "Callback",  color: "#3b82f6", bg: "#eff6ff", icon: "🔔" },
  { value: "dp",        label: "DP",        color: "#8b5cf6", bg: "#f5f3ff", icon: "📋" },
  { value: "vms",       label: "VMS",       color: "#06b6d4", bg: "#ecfeff", icon: "🎙" },
  { value: "pg",        label: "PG",        color: "#ec4899", bg: "#fdf2f8", icon: "👥" },
  { value: "converted", label: "Converted", color: "#10b981", bg: "#ecfdf5", icon: "✅" },
  { value: "lost",      label: "Lost",      color: "#ef4444", bg: "#fef2f2", icon: "❌" },
] as const;

export const LEAD_TEMPERATURE = [
  { value: "hot",  label: "🔥 Hot",  color: "#ef4444", bg: "#fef2f2" },
  { value: "warm", label: "☀️ Warm", color: "#f97316", bg: "#fff7ed" },
  { value: "cold", label: "❄️ Cold", color: "#3b82f6", bg: "#eff6ff" },
] as const;

export const LEAD_STATUSES = Constants.public.Enums.lead_status.map((value) => ({
  value,
  label: value.replace(/_/g, " ").replace(/^./, (char) => char.toUpperCase()),
}));

export const SUB_STAGES: Record<string, { value: string; label: string }[]> = {
  ringing: [
    { value: "ringing_1st", label: "1st Ring" },
    { value: "ringing_2nd", label: "2nd Ring" },
    { value: "ringing_3rd", label: "3rd Ring" },
  ],
  callback: [
    { value: "callback_scheduled", label: "Callback Scheduled" },
    { value: "callback_done",      label: "Callback Done" },
  ],
  dp: [
    { value: "dp_sent",     label: "DP Sent" },
    { value: "dp_reviewed", label: "DP Reviewed" },
  ],
  vms: [
    { value: "vms_left",    label: "VMS Left" },
    { value: "vms_replied", label: "VMS Replied" },
  ],
  pg: [
    { value: "pg_initiated", label: "PG Initiated" },
    { value: "pg_confirmed", label: "PG Confirmed" },
  ],
  converted: [
    { value: "meeting_booked",     label: "Meeting Booked" },
    { value: "business_generated", label: "Business Generated" },
  ],
  lost: [
    { value: "not_interested", label: "Not Interested" },
    { value: "no_response",    label: "No Response" },
    { value: "budget_issue",   label: "Budget Issue" },
    { value: "competitor",     label: "Competitor" },
    { value: "wrong_number",   label: "Wrong Number" },
  ],
};

export const FOLLOWUP_BUCKETS = [
  { value: "overdue",  label: "Overdue",  color: "#ef4444", bg: "#fef2f2", icon: "⏰" },
  { value: "today",    label: "Today",    color: "#f97316", bg: "#fff7ed", icon: "📅" },
  { value: "upcoming", label: "Upcoming", color: "#3b82f6", bg: "#eff6ff", icon: "🔜" },
] as const;

export const LEAD_TYPES = [
  "Herbal & Ayurvedic",
  "Cosmetics",
  "Food & Beverage",
  "Pharma",
  "Perfume",
  "Nutraceutical",
  "Other",
];

export const BUDGETS = ["₹5l+", "₹50k - ₹1l", "₹1l - ₹3l", "₹3l - ₹5l", "Below ₹50k"];

export function getSubStagesForStage(stage: string | null | undefined) {
  return SUB_STAGES[stage || ""] || [];
}

export function formatStageLabel(value: string | null | undefined): string {
  if (!value) return "-";
  for (const s of LEAD_STAGES) if (s.value === value) return s.label;
  for (const arr of Object.values(SUB_STAGES)) for (const s of arr) if (s.value === value) return s.label;
  for (const s of LEAD_STATUSES) if (s.value === value) return s.label;
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getStageConfig(stage: string | null | undefined) {
  return LEAD_STAGES.find((s) => s.value === stage) || null;
}

export function getTemperatureConfig(temp: string | null | undefined) {
  return LEAD_TEMPERATURE.find((t) => t.value === temp) || null;
}

export function getFollowupBucketConfig(bucket: string | null) {
  return FOLLOWUP_BUCKETS.find((b) => b.value === bucket) || null;
}

export function parseSafeDate(dateInput: unknown): Date | null {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime()) ? null : dateInput;
  }
  if (typeof dateInput === "number") {
    const d = new Date(dateInput);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof dateInput === "string") {
    const str = dateInput.trim();
    if (!str) return null;
    const normalized = str.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:)/, "$1T$2");
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) return d;
    const fallback = new Date(str);
    if (!isNaN(fallback.getTime())) return fallback;
  }
  return null;
}

export function safeFormatDate(dateInput: unknown, fmt = "dd MMM yyyy", fallback = "-"): string {
  const d = parseSafeDate(dateInput);
  if (!d) return fallback;
  try {
    return format(d, fmt);
  } catch {
    return fallback;
  }
}

export function getFollowupBucket(nextCallDate: string | null | undefined): "overdue" | "today" | "upcoming" | null {
  if (!nextCallDate) return null;
  const parsed = parseSafeDate(nextCallDate);
  if (!parsed) return null;
  const scheduled = nextCallDate.slice(0, 10);
  const today = crmToday();
  if (scheduled < today) return "overdue";
  return scheduled === today ? "today" : "upcoming";
}

export const formatCurrency = (val: number) => `₹${(val / 100000).toFixed(1)}L`;

export function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

const AVATAR_COLORS = [
  "#3b82f6", "#8b5cf6", "#ec4899", "#f97316", "#10b981", "#06b6d4", "#f59e0b", "#ef4444",
];

export function avatarColor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

export function getLeadScore(lead: DbLead): number {
  let score = 0;
  if (lead.name) score += 10;
  if (lead.email) score += 15;
  if (lead.phone) score += 15;
  if (lead.company) score += 10;
  if (lead.source) score += 10;
  if ((lead.value || 0) > 0) score += 15;
  if (lead.status === "converted") score += 30;
  else if (lead.status === "qualified") score += 25;
  else if (lead.status === "answered") score += 20;
  else if (lead.status === "contacted") score += 15;
  else if (lead.status === "new") score += 5;
  else if (lead.status === "lost") score = 0;
  if (lead.sub_stage === "meeting_booked" || lead.sub_stage === "business_generated") score += 10;
  if (lead.temperature === "hot") score += 15;
  else if (lead.temperature === "warm") score += 8;
  return Math.min(score, 100);
}
