import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { errorMessage } from "@/lib/errorMessage";
import { mergeLeadChanges, type LeadChange } from "@/lib/mergeLeadChanges";
import {
  type LeadSection,
  isConvertedLead,
  isDeletedLead,
  isLostLead,
  isMeetingBookedLead,
  matchesLeadSection,
  restoredBusinessStatus,
} from "@/lib/leadViews";
import { LeadAssignmentReview, type AssignmentRequest } from "@/components/LeadAssignmentReview";
import { useConfirm } from "@/components/ConfirmDialog";
import { checkLeadRecipient, crmToday, dueFollowup } from "@/lib/followups";
import { parseCallTimeFromText, upsertCallTimeInRemark } from "@/lib/callScheduler";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { useCanAssignTasks, useAllProfiles } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import { useLeadActivityLogger } from "@/hooks/useLeadActivity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Plus, Search, Loader2, Upload, FileSpreadsheet, Trash2, Edit, Eye,
  Download, X, UserCheck, CheckSquare, Users, Phone, Mail,
  MessageCircle, Calendar, Flag, XCircle,
  Flame, Snowflake, Sun, ChevronLeft, ChevronRight,
  AlertTriangle, CheckCircle2, ShieldCheck,
  PhoneCall, Layers, SlidersHorizontal, ChevronDown, ChevronUp, RotateCcw
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import LeadCommentsPanel from "@/components/LeadCommentsPanel";
import { Constants, type Database } from "@/integrations/supabase/types";
import { isToday, subDays, format } from "date-fns";
import { toast } from "sonner";

// ── Stages config ─────────────────────────────────────────────────────────────
const DEFAULT_LEAD_STAGE = "new";

const LEAD_STAGES = [
  { value: "new",       label: "New",       color: "#3b82f6", bg: "#eff6ff", icon: "✨" },
  { value: "ringing",   label: "Ringing",   color: "#f97316", bg: "#fff7ed", icon: "📞" },
  { value: "callback",  label: "Callback",  color: "#3b82f6", bg: "#eff6ff", icon: "🔔" },
  { value: "dp",        label: "DP",        color: "#8b5cf6", bg: "#f5f3ff", icon: "📋" },
  { value: "vms",       label: "VMS",       color: "#06b6d4", bg: "#ecfeff", icon: "🎙" },
  { value: "pg",        label: "PG",        color: "#ec4899", bg: "#fdf2f8", icon: "👥" },
  { value: "converted", label: "Converted", color: "#10b981", bg: "#ecfdf5", icon: "✅" },
  { value: "lost",      label: "Lost",      color: "#ef4444", bg: "#fef2f2", icon: "❌" },
];

const LEAD_TEMPERATURE = [
  { value: "hot",   label: "🔥 Hot",   color: "#ef4444", bg: "#fef2f2" },
  { value: "warm",  label: "☀️ Warm",  color: "#f97316", bg: "#fff7ed" },
  { value: "cold",  label: "❄️ Cold",  color: "#3b82f6", bg: "#eff6ff" },
];

type LeadStatus = Database["public"]["Enums"]["lead_status"];
const LEAD_STATUSES = Constants.public.Enums.lead_status.map(value => ({
  value, label: value.replace(/_/g, " ").replace(/^./, char => char.toUpperCase()),
}));

const SUB_STAGES: Record<string, { value: string; label: string }[]> = {
  ringing:  [
    { value: "ringing_1st", label: "1st Ring" },
    { value: "ringing_2nd", label: "2nd Ring" },
    { value: "ringing_3rd", label: "3rd Ring" },
  ],
  callback: [
    { value: "callback_scheduled", label: "Callback Scheduled" },
    { value: "callback_done",      label: "Callback Done"      },
  ],
  dp:       [
    { value: "dp_sent",     label: "DP Sent"     },
    { value: "dp_reviewed", label: "DP Reviewed" },
  ],
  vms:      [
    { value: "vms_left",    label: "VMS Left"    },
    { value: "vms_replied", label: "VMS Replied" },
  ],
  pg:       [
    { value: "pg_initiated", label: "PG Initiated" },
    { value: "pg_confirmed", label: "PG Confirmed" },
  ],
  converted:[
    { value: "meeting_booked",      label: "Meeting Booked"      },
    { value: "business_generated",  label: "Business Generated"  },
  ],
  lost: [
    { value: "not_interested",  label: "Not Interested" },
    { value: "no_response",     label: "No Response" },
    { value: "budget_issue",    label: "Budget Issue" },
    { value: "competitor",      label: "Competitor" },
    { value: "wrong_number",    label: "Wrong Number" },
  ],
};

function getSubStagesForStage(stage: string | null | undefined) {
  return SUB_STAGES[stage || ""] || [];
}

function formatStageLabel(value: string | null | undefined): string {
  if (!value) return "-";
  for (const s of LEAD_STAGES)  if (s.value === value) return s.label;
  for (const arr of Object.values(SUB_STAGES)) for (const s of arr) if (s.value === value) return s.label;
  for (const s of LEAD_STATUSES) if (s.value === value) return s.label;
  return value.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function getStageConfig(stage: string | null | undefined) {
  return LEAD_STAGES.find(s => s.value === stage) || null;
}

function getTemperatureConfig(temp: string | null | undefined) {
  return LEAD_TEMPERATURE.find(t => t.value === temp) || null;
}

interface DbLead {
  id: string; name: string; email: string | null; phone: string | null; company: string | null;
  source: string | null; status: string; value: number | null; business_status: string | null;
  assigned_to: string | null; created_at: string; next_call_date: string | null;
  lead_type: string | null; address: string | null; cx_comment: string | null;
  budget: string | null; stage: string | null; sub_stage: string | null; remark: string | null;
  assign_date?: string | null;
  lost_reason?: string | null;
  lost_date?: string | null;
  leegality_document_id?: string | null;
  leegality_status?: string | null;
  leegality_signed_at?: string | null;
  temperature?: string | null;
  /** true = admin put this lead in Shared Pool (visible to employees until claimed) */
  in_shared_pool?: boolean | null;
  /** true = employee claimed this lead from Shared Pool (counts toward the 10 pool limit) */
  claimed_from_pool?: boolean | null;
}

// ── Follow-up urgency config ──
const FOLLOWUP_BUCKETS = [
  { value: "overdue", label: "Overdue",   color: "#ef4444", bg: "#fef2f2", icon: "⏰" },
  { value: "today",   label: "Today",     color: "#f97316", bg: "#fff7ed", icon: "📅" },
  { value: "upcoming",label: "Upcoming",  color: "#3b82f6", bg: "#eff6ff", icon: "🔜" },
] as const;

/** Safari/WebKit & cross-browser safe date parser */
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
    // Fix Safari ISO string parsing where space is used instead of T
    // e.g. "2024-10-24 16:00:00" -> "2024-10-24T16:00:00"
    const normalized = str.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:)/, "$1T$2");
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) return d;
    const fallback = new Date(str);
    if (!isNaN(fallback.getTime())) return fallback;
  }
  return null;
}

/** Formats dates safely without throwing RangeError in Safari/WebKit */
export function safeFormatDate(dateInput: unknown, fmt = "dd MMM yyyy", fallback = "-"): string {
  const d = parseSafeDate(dateInput);
  if (!d) return fallback;
  try {
    return format(d, fmt);
  } catch {
    return fallback;
  }
}

function getFollowupBucket(nextCallDate: string | null | undefined): "overdue" | "today" | "upcoming" | null {
  if (!nextCallDate) return null;
  const parsed = parseSafeDate(nextCallDate);
  if (!parsed) return null;
  const scheduled = nextCallDate.slice(0, 10);
  const today = crmToday();
  if (scheduled < today) return "overdue";
  return scheduled === today ? "today" : "upcoming";
}

/** Safe merge: never keep two rows with same id */
function dedupeLeads(rows: DbLead[]): DbLead[] {
  const seen = new Set<string>();
  const out: DbLead[] = [];
  for (const l of rows) {
    if (!l?.id || seen.has(l.id)) continue;
    seen.add(l.id);
    out.push(l.stage === "New" ? { ...l, stage: "new" } : l);
  }
  return out;
}

/** Employee ko sirf apni assigned leads dikhne chahiye */
function isLeadVisibleToEmployee(lead: DbLead, userId: string): boolean {
  return lead.assigned_to === userId;
}

function getFollowupBucketConfig(bucket: string | null) {
  return FOLLOWUP_BUCKETS.find(b => b.value === bucket) || null;
}

const LEAD_TYPES = ["Herbal & Ayurvedic", "Cosmetics", "Food & Beverage", "Pharma","Perfume", "Nutraceutical", "Other"];
const BUDGETS    = ["₹5l+", "₹50k - ₹1l", "₹1l - ₹3l", "₹3l - ₹5l", "Below ₹50k"];

const formatCurrency = (val: number) => `₹${(val / 100000).toFixed(1)}L`;

function getInitials(name: string) {
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

const AVATAR_COLORS = [
  "#3b82f6","#8b5cf6","#ec4899","#f97316","#10b981","#06b6d4","#f59e0b","#ef4444",
];
function avatarColor(name: string) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

function getLeadScore(lead: DbLead): number {
  let score = 0;
  if (lead.name)    score += 10;
  if (lead.email)   score += 15;
  if (lead.phone)   score += 15;
  if (lead.company) score += 10;
  if (lead.source)  score += 10;
  if ((lead.value || 0) > 0) score += 15;
  if      (lead.status === "converted")  score += 30;
  else if (lead.status === "qualified")  score += 25;
  else if (lead.status === "answered")   score += 20;
  else if (lead.status === "contacted")  score += 15;
  else if (lead.status === "new")        score += 5;
  else if (lead.status === "lost")       score = 0;
  if (lead.sub_stage === "meeting_booked" || lead.sub_stage === "business_generated") score += 10;
  
  if (lead.temperature === "hot") score += 15;
  else if (lead.temperature === "warm") score += 8;
  
  return Math.min(score, 100);
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 70 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";
  return (
    <div className="flex items-center gap-1">
      <div className="w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-semibold" style={{ borderColor: color, color }}>
        {score}
      </div>
    </div>
  );
}

function TemperatureBadge({ temperature }: { temperature: string | null | undefined }) {
  const config = getTemperatureConfig(temperature);
  if (!config) return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border" style={{ color: config.color, background: config.bg, borderColor: `${config.color}30` }}>
      {config.label}
    </span>
  );
}

function StagePill({ stage, subStage }: { stage: string | null; subStage: string | null }) {
  const cfg = getStageConfig(stage);
  if (!cfg) return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="inline-block px-2 py-0.5 rounded-full text-xs font-semibold border" style={{ color: cfg.color, background: cfg.bg, borderColor: `${cfg.color}30` }}>
        {cfg.label}
      </span>
      {subStage && (
        <span className="text-[10px] text-muted-foreground">{formatStageLabel(subStage)}</span>
      )}
    </div>
  );
}

function FollowupPill({ nextCallDate }: { nextCallDate: string | null | undefined }) {
  const bucket = getFollowupBucket(nextCallDate);
  const cfg = getFollowupBucketConfig(bucket);
  if (!cfg || !nextCallDate) return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border" style={{ color: cfg.color, background: cfg.bg, borderColor: `${cfg.color}30` }}>
        <span>{cfg.icon}</span>{cfg.label}
      </span>
      <span className="text-[10px] text-muted-foreground">{safeFormatDate(nextCallDate, "dd MMM yyyy")}</span>
    </div>
  );
}

// ── Follow-up Section ──────────────────────────────────────────────────────
function LeadSearch({ initialValue, onSearch }: { initialValue: string; onSearch: (value: string) => void }) {
  const [value, setValue] = useState(initialValue);
  useEffect(() => {
    const timer = window.setTimeout(() => onSearch(value), 150);
    return () => window.clearTimeout(timer);
  }, [value, onSearch]);
  return <Input aria-label="Search leads" placeholder="Search by name, company, phone or email" value={value} onChange={event => setValue(event.target.value)} className="pl-9" />;
}

function FollowUpSection({
  leads,
  onOpenLead,
}: {
  leads: DbLead[];
  onOpenLead: (lead: DbLead) => void;
}) {
  const logCallActivity = useLeadActivityLogger();
  const [bucketFilter, setBucketFilter] = useState<"all" | "overdue" | "today" | "upcoming">("all");
  const [fuDateFrom, setFuDateFrom] = useState("");
  const [fuDateTo, setFuDateTo] = useState("");
  const [page, setPage] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  const followupLeads = useMemo(() => {
    return leads
      .filter(l => !!l.next_call_date)
      .filter(l => l.stage !== "converted" && l.stage !== "lost" && l.status !== "converted" && l.status !== "lost")
      .filter(l => {
        const bucket = getFollowupBucket(l.next_call_date);
        if (!bucket) return false;
        if (bucketFilter !== "all" && bucket !== bucketFilter) return false;
        if (fuDateFrom) {
          const from = parseSafeDate(fuDateFrom);
          const current = parseSafeDate(l.next_call_date);
          if (from && current && current < from) return false;
        }
        if (fuDateTo) {
          const to = parseSafeDate(fuDateTo + "T23:59:59") || parseSafeDate(fuDateTo);
          const current = parseSafeDate(l.next_call_date);
          if (to && current && current > to) return false;
        }
        return true;
      })
      .sort((a, b) => (parseSafeDate(a.next_call_date)?.getTime() ?? 0) - (parseSafeDate(b.next_call_date)?.getTime() ?? 0));
  }, [leads, bucketFilter, fuDateFrom, fuDateTo]);

  const lastPage = Math.max(0, Math.ceil(followupLeads.length / 25) - 1);
  const visiblePage = Math.min(page, lastPage);
  useEffect(() => setPage(0), [bucketFilter, fuDateFrom, fuDateTo]);

  const counts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    for (const l of leads) {
      if (!l.next_call_date || l.stage === "converted" || l.stage === "lost" || l.status === "converted" || l.status === "lost") continue;
      const b = getFollowupBucket(l.next_call_date);
      if (b === "overdue") overdue++;
      else if (b === "today") today++;
      else if (b === "upcoming") upcoming++;
    }
    return { overdue, today, upcoming };
  }, [leads]);

  return (
    <Card className="border-orange-200 shadow-md">
      <CardHeader className="pb-3 bg-gradient-to-r from-orange-50 to-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <PhoneCall className="h-5 w-5" style={{ color: "#f97316" }} />
              Follow-ups
              <Badge className="ml-2 bg-orange-500 text-white">
                {counts.overdue + counts.today} Due Today/Overdue
              </Badge>
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {counts.overdue + counts.today} leads need attention today - filter by status or date
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCollapsed(c => !c)}>
              {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          <button
            onClick={() => setBucketFilter("all")}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border-2 transition-all text-sm"
            style={{ borderColor: bucketFilter === "all" ? "#64748b" : "#e2e8f0", background: bucketFilter === "all" ? "#f8fafc" : "white" }}
          >
            <span style={{ color: bucketFilter === "all" ? "#334155" : "#374151" }}>All</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full text-white" style={{ background: "#64748b" }}>
              {counts.overdue + counts.today + counts.upcoming}
            </span>
          </button>
          {FOLLOWUP_BUCKETS.map(b => {
            const active = bucketFilter === b.value;
            const isUrgent = b.value === "today" || b.value === "overdue";
            return (
              <button
                key={b.value}
                onClick={() => setBucketFilter(active ? "all" : b.value)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border-2 transition-all text-sm"
                style={{ 
                  borderColor: active ? b.color : (isUrgent ? "#f97316" : "#e2e8f0"), 
                  background: active ? b.bg : (isUrgent ? "#fff7ed" : "white"),
                }}
              >
                <span>{b.icon}</span>
                <span style={{ color: active ? b.color : (isUrgent ? "#f97316" : "#374151") }}>{b.label}</span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full text-white" style={{ background: b.color }}>
                  {counts[b.value as keyof typeof counts]}
                </span>
                {isUrgent && !active && counts[b.value as keyof typeof counts] > 0 && (
                  <span className="text-[10px] text-orange-500 animate-pulse">●</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap mt-3">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Input type="date" value={fuDateFrom} onChange={e => setFuDateFrom(e.target.value)} className="w-36 text-sm" />
          <span className="text-xs text-muted-foreground">to</span>
          <Input type="date" value={fuDateTo} onChange={e => setFuDateTo(e.target.value)} className="w-36 text-sm" />
          {(fuDateFrom || fuDateTo || bucketFilter !== "all") && (
            <Button variant="ghost" size="sm" onClick={() => { setFuDateFrom(""); setFuDateTo(""); setBucketFilter("all"); }}>
              <X className="h-3 w-3 mr-1" />Clear
            </Button>
          )}
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className="max-h-[400px] overflow-y-auto">
          {followupLeads.length === 0 ? (
            <div className="text-center py-6">
              <PhoneCall className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">No follow-ups match this filter.</p>
              <p className="text-xs text-muted-foreground mt-1">All caught up! 🎉</p>
            </div>
          ) : (
            <div className="space-y-2">
              {followupLeads.slice(visiblePage * 25, (visiblePage + 1) * 25).map(lead => {
                const bucket = getFollowupBucket(lead.next_call_date);
                const cfg = getFollowupBucketConfig(bucket);
                const isUrgent = bucket === "today" || bucket === "overdue";
                return (
                  <div
                    key={lead.id}
                    onClick={() => onOpenLead(lead)}
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-muted/30 transition-colors relative ${isUrgent ? 'bg-orange-50/50 border-orange-200' : ''}`}
                    style={{ borderLeftWidth: 4, borderLeftColor: cfg?.color || "#e2e8f0" }}
                  >
                    {isUrgent && (
                      <div className="absolute -top-1 -right-1">
                        <span className="text-[10px] bg-orange-500 text-white px-2 py-0.5 rounded-full">Urgent</span>
                      </div>
                    )}
                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs flex-shrink-0" style={{ background: avatarColor(lead.name) }}>
                      {getInitials(lead.name)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold truncate">{lead.name}</p>
                        <StagePill stage={lead.stage} subStage={null} />
                        <TemperatureBadge temperature={lead.temperature} />
                        {isUrgent && (
                          <Badge variant="destructive" className="text-[10px]">Due {bucket === "overdue" ? 'Overdue' : 'Today'}</Badge>
                        )}
                      </div>
                      {lead.remark && <p className="text-xs text-muted-foreground mt-0.5 truncate">{lead.remark}</p>}
                    </div>
                    <div className="text-right flex-shrink-0">
                      {cfg && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border" style={{ color: cfg.color, background: cfg.bg, borderColor: `${cfg.color}30` }}>
                          {cfg.icon} {cfg.label}
                        </span>
                      )}
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {safeFormatDate(lead.next_call_date, "dd MMM yyyy")}
                      </p>
                    </div>
                    {lead.phone && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 flex-shrink-0" asChild onClick={e => e.stopPropagation()}>
                        <a href={`tel:${lead.phone}`} onClick={() => logCallActivity(lead.id, "called", lead.phone || undefined)}><Phone className="h-3.5 w-3.5" /></a>
                      </Button>
                    )}
                  </div>
                );
              })}
              {lastPage > 0 && <div className="flex items-center justify-between gap-2 pt-2"><Button size="sm" variant="outline" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Previous</Button><span className="text-xs text-muted-foreground">Page {visiblePage + 1} of {lastPage + 1}</span><Button size="sm" variant="outline" disabled={visiblePage === lastPage} onClick={() => setPage(visiblePage + 1)}>Next</Button></div>}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ── Bulk Delete Confirmation Dialog ──
function BulkDeleteDialog({ 
  open, 
  onClose, 
  onConfirm, 
  count,
  permanent = false,
}: { 
  open: boolean; 
  onClose: () => void; 
  onConfirm: () => void; 
  count: number;
  permanent?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <AlertTriangle className="h-5 w-5" />
            {permanent ? "Permanently Delete Leads" : "Move Leads to Deleted"}
          </DialogTitle>
        </DialogHeader>
        <div className="py-4">
          <p className="text-sm mb-2">
            {permanent
              ? <>Are you sure you want to permanently delete <strong>{count}</strong> selected lead{count > 1 ? 's' : ''}?</>
              : <>Move <strong>{count}</strong> selected lead{count > 1 ? 's' : ''} to the Deleted Leads tab?</>}
          </p>
          <p className="text-xs text-muted-foreground">
            {permanent
              ? "This action cannot be undone. All lead data including comments and history will be permanently removed."
              : "You can restore these leads later from the Deleted Leads tab."}
          </p>
          {permanent && (
            <div className="mt-4 p-3 bg-red-50 rounded-lg border border-red-200">
              <p className="text-xs text-red-600 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Warning: This will permanently delete all selected leads
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={onConfirm}>
            <Trash2 className="mr-2 h-4 w-4" />
            {permanent ? `Delete Permanently (${count})` : `Move ${count} Lead${count > 1 ? 's' : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Bulk Stage Change Dialog ──
function BulkStageChangeDialog({ 
  open, 
  onClose, 
  onConfirm, 
  count,
  currentStage
}: { 
  open: boolean; 
  onClose: () => void; 
  onConfirm: (stage: string, subStage: string) => void; 
  count: number;
  currentStage: string | null;
}) {
  const [selectedStage, setSelectedStage] = useState("");
  const [selectedSubStage, setSelectedSubStage] = useState("");

  useEffect(() => {
    if (open) {
      setSelectedStage("");
      setSelectedSubStage("");
    }
  }, [open]);

  const subStages = getSubStagesForStage(selectedStage);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-blue-600">
            <Layers className="h-5 w-5" />
            Bulk Change Stage
          </DialogTitle>
        </DialogHeader>
        <div className="py-4 space-y-4">
          <p className="text-sm">
            Change stage for <strong>{count}</strong> selected lead{count > 1 ? 's' : ''}.
            {currentStage && (
              <span className="text-muted-foreground block mt-1">
                Current stage: <Badge variant="outline">{formatStageLabel(currentStage)}</Badge>
              </span>
            )}
          </p>
          
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>New Stage</Label>
              <Select value={selectedStage} onValueChange={(v) => {
                setSelectedStage(v);
                setSelectedSubStage("");
              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select stage..." />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_STAGES.map(s => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.icon} {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {subStages.length > 0 && (
              <div className="space-y-2">
                <Label>Sub Stage (Optional)</Label>
                <Select value={selectedSubStage || "none"} onValueChange={value => setSelectedSubStage(value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select sub stage..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {subStages.map(s => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-xs text-blue-600 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              This will update the stage for all selected leads
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button 
            onClick={() => onConfirm(selectedStage, selectedSubStage)}
            disabled={!selectedStage}
            className="bg-blue-600 hover:bg-blue-700"
          >
            <Layers className="mr-2 h-4 w-4" />
            Update {count} Lead{count > 1 ? 's' : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────
const EMPTY_LEAD_FORM = {
  name: "", email: "", phone: "", company: "", source: "Website", value: "",
  lead_type: "Herbal & Ayurvedic", address: "", cx_comment: "",
  budget: "₹50k - ₹1l", stage: DEFAULT_LEAD_STAGE, sub_stage: "", remark: "",
  temperature: "warm",
};

export default function Leads() {
  const { user } = useAuth();
  const { data: canAssign, isLoading: rolesLoading } = useCanAssignTasks();
  const { data: profiles = [] } = useAllProfiles();
  const logActivity = useLeadActivityLogger();
  const confirmAction = useConfirm();
  
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["global_leads_cache", user?.id, canAssign], [user?.id, canAssign]);
  
  const syncKey = useMemo(() => ["leads-last-full-sync", user?.id, canAssign], [user?.id, canAssign]);
  const [leads, _setLeads] = useState<DbLead[]>(() => {
    const memory = queryClient.getQueryData<DbLead[]>(queryKey);
    if (memory) return memory;
    if (typeof window !== "undefined") {
      try {
        if (!user?.id) return [];
        const stored = localStorage.getItem(`banega_leads_cache_${user.id}_${canAssign ? "team" : "assigned"}`);
        if (stored) {
          const rows = JSON.parse(stored);
          if (Array.isArray(rows)) return rows;
        }
      } catch { /* Fetch fresh data if storage is unavailable. */ }
    }
    return [];
  });
  
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  
  const setLeads = _setLeads;
  useEffect(() => {
    queryClient.setQueryData(queryKey, leads);
    if (!user?.id) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(`banega_leads_cache_${user.id}_${canAssign ? "team" : "assigned"}`, JSON.stringify(leads.slice(0, 50)));
      } catch { /* Storage can be unavailable in private browsing. */ }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [leads, queryClient, queryKey, user?.id, canAssign]);

  const [syncState, setSyncState] = useState<"loading" | "ready" | "error">(() =>
    queryClient.getQueryData(queryKey) && Date.now() - (queryClient.getQueryData<number>(syncKey) ?? 0) < 30_000 ? "ready" : "loading");
  const [isLoading, setIsLoading] = useState(leads.length === 0 && syncState !== "ready");
  const changesDuringFetch = useRef<LeadChange<DbLead>[] | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(50);
  const [showAllLeads, setShowAllLeads] = useState(true);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [bulkStageDialogOpen, setBulkStageDialogOpen] = useState(false);

  const [searchReset, setSearchReset] = useState(0);
  const [search, setSearch] = useState("");

  const canAssignRef = useRef(canAssign);
  canAssignRef.current = canAssign;
  const userRef = useRef(user);
  userRef.current = user;

  const activeFetch = useRef(0);
  const fetchController = useRef<AbortController | null>(null);
  const fetchLeads = useCallback(async (silent = false) => {
    const request = ++activeFetch.current;
    fetchController.current?.abort();
    const controller = new AbortController();
    fetchController.current = controller;
    changesDuringFetch.current = [];
    setSyncState("loading");
    try {
      const hasCachedData = leadsRef.current.length > 0 || !!queryClient.getQueryData(queryKey);
      
      // If we don't have any cached data and not a silent background sync, show loader
      if (!silent && !hasCachedData) {
        setIsLoading(true);
      }
      
      const isAdmin = !!canAssignRef.current;
      
      const firstPageSize = 50;
      const BATCH_SIZE = 1000;
      let firstQuery = supabase
        .from("leads")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false }).order("id")
        .range(0, firstPageSize - 1);

      // Only restrict query if we are certain the user is a non-admin employee and roles are not loading
      if (!isAdmin && userRef.current?.id) {
        firstQuery = firstQuery.eq("assigned_to", userRef.current.id);
      }

      const { data: firstData, count: totalCount, error: firstError } = await firstQuery.abortSignal(controller.signal);
      if (request !== activeFetch.current) return [];
      if (firstError) {
        console.error("❌ Supabase error on first batch:", firstError);
        throw firstError;
      }

      const firstRows = (firstData as DbLead[]) || [];
      
      if (!leadsRef.current.length) setLeads(mergeLeadChanges(firstRows, changesDuringFetch.current));
      setIsLoading(false);

      // If database has fewer than BATCH_SIZE or totalCount is known and <= BATCH_SIZE, all leads are already loaded!
      if (firstRows.length < firstPageSize || (typeof totalCount === "number" && totalCount <= firstPageSize)) {
        const rows = mergeLeadChanges(firstRows, changesDuringFetch.current);
        setLeads(rows);
        queryClient.setQueryData(syncKey, Date.now());
        setSyncState("ready");
        return rows;
      }

      // ⚡ STEP 2: Concurrently fetch ALL remaining leads in fast parallel waves (4,000 leads per wave)
      // No 4,000 lead limit — dynamically fetches every single lead up to totalCount (or end of table)
      const allRows: DbLead[] = [...firstRows];
      let currentOffset = firstPageSize;
      const PARALLEL_WAVE_SIZE = 4; // 4 concurrent requests per wave
      let hasMore = true;

      while (hasMore) {
        const waveRanges: { from: number; to: number }[] = [];
        for (let i = 0; i < PARALLEL_WAVE_SIZE; i++) {
          const from = currentOffset + (i * BATCH_SIZE);
          if (typeof totalCount === "number" && from >= totalCount) {
            break;
          }
          waveRanges.push({ from, to: from + BATCH_SIZE - 1 });
        }

        if (waveRanges.length === 0) {
          break;
        }

        const wavePromises = waveRanges.map(async ({ from, to }) => {
          let q = supabase
            .from("leads")
            .select("*")
            .order("created_at", { ascending: false }).order("id")
            .range(from, to);

          if (!isAdmin && userRef.current?.id) {
            q = q.eq("assigned_to", userRef.current.id);
          }

          const { data, error } = await q.abortSignal(controller.signal);
          if (error) throw error;
          return (data as DbLead[]) || [];
        });

        const waveResults = await Promise.all(wavePromises);
        if (request !== activeFetch.current) return [];
        let hitLastBatch = false;

        for (const batch of waveResults) {
          if (batch.length > 0) {
            allRows.push(...batch);
          }
          if (batch.length < BATCH_SIZE) {
            hitLastBatch = true;
          }
        }

        // Increment offset by total rows requested in this wave
        currentOffset += waveRanges.length * BATCH_SIZE;

        if (hitLastBatch || (typeof totalCount === "number" && currentOffset >= totalCount)) {
          hasMore = false;
        }
      }

      const finalRows = mergeLeadChanges(dedupeLeads(allRows), changesDuringFetch.current);
      queryClient.setQueryData(syncKey, Date.now());
      setLeads(finalRows);
      setSyncState("ready");
      return finalRows;
    } catch (error) {
      if (request !== activeFetch.current) return [];
      console.error("Error fetching leads:", error);
      setSyncState("error");
      toast.error("Failed to fetch leads");
      return [];
    } finally {
      if (request === activeFetch.current) {
        changesDuringFetch.current = null;
        setIsLoading(false);
      }
    }
  }, [queryClient, queryKey, setLeads, syncKey]);

  useEffect(() => {
    if (!user?.id || rolesLoading) return;
    const completed = queryClient.getQueryData<number>(syncKey) ?? 0;
    const remaining = completed + 30_000 - Date.now();
    const refresh = () => { void fetchLeads(leadsRef.current.length > 0); };
    let timer: number | undefined;
    if (remaining > 0 && queryClient.getQueryData(queryKey)) timer = window.setTimeout(refresh, remaining);
    else refresh();
    return () => {
      window.clearTimeout(timer);
      activeFetch.current = activeFetch.current + 1;
      fetchController.current?.abort();
    };
  }, [user?.id, rolesLoading, queryClient, queryKey, syncKey, fetchLeads]);

  // ⚡ ROCK-SOLID REALTIME: Stays connected without dropping on role changes
  useEffect(() => {
    if (!user?.id) return;

    const channelName = `leads-changes-${user.id}`;
    let cancelled = false;
    let pending: LeadChange<DbLead>[] = [];
    let flushTimer: number | undefined;

    // Clean up leftover duplicate channels
    supabase
      .getChannels()
      .filter((c) => c.topic === `realtime:${channelName}`)
      .forEach((c) => {
        supabase.removeChannel(c);
      });

    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "leads",
        },
        (payload) => {
          if (cancelled) return;

          const currentIsAdmin = !!canAssignRef.current;
          const currentUserId = userRef.current?.id;

          if (payload.eventType === "DELETE") {
            if (payload.old.id) pending.push({ kind: "remove", id: payload.old.id });
          } else {
            const row = payload.new as DbLead;
            if (!row?.id) return;
            if (!currentIsAdmin && currentUserId && !isLeadVisibleToEmployee(row, currentUserId)) {
              if (payload.eventType === "UPDATE") pending.push({ kind: "remove", id: row.id });
            } else {
              pending.push({
                kind: payload.eventType === "INSERT" ? "insert" : "update",
                row: row.stage === "New" ? { ...row, stage: "new" } : row,
              });
            }
          }
          if (pending.length && flushTimer === undefined) {
            flushTimer = window.setTimeout(() => {
              const changes = pending;
              pending = [];
              flushTimer = undefined;
              changesDuringFetch.current?.push(...changes);
              setLeads(prev => mergeLeadChanges(prev, changes));
            }, 32);
          }
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Leads realtime connection issue:", status);
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(flushTimer);
      supabase.removeChannel(channel);
    };
  }, [user?.id, setLeads]);

  const [filterStatus, setFilterStatus]     = useState("all");
  const [filterStage, setFilterStage]       = useState("all");
  const [filterAssignment, setFilterAssignment] = useState("all");
  const [filterLeadType, setFilterLeadType] = useState("all");
  const [filterBudget, setFilterBudget]     = useState("all");
  const [filterTemperature, setFilterTemperature] = useState("all");
  const [dateFrom, setDateFrom]             = useState("");
  const [dateTo, setDateTo]                 = useState("");
  const [dialogOpen, setDialogOpen]         = useState(false);
  const [uploadOpen, setUploadOpen]         = useState(false);
  const [detailLead, setDetailLead]         = useState<DbLead | null>(null);
  const [editLead, setEditLead]             = useState<DbLead | null>(null);
  const [filterPreset, setFilterPreset]     = useState("all");
  const [selectedIds, setSelectedIds]       = useState<Set<string>>(new Set());
  const [bulkAssignTo, setBulkAssignTo]     = useState("");
  const [empModalOpen, setEmpModalOpen]     = useState(false);
  const [uploadPreview, setUploadPreview]   = useState<Omit<TablesInsert<"leads">, "user_id">[]>([]);
  const [uploading, setUploading]           = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  
  const [lostLeadDialog, setLostLeadDialog] = useState<DbLead | null>(null);

  const [employeeFilter, setEmployeeFilter] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailed, setDetailed] = useState(false);
  const [section, setSection] = useState<LeadSection>("directory");
  const [assignment, setAssignment] = useState<AssignmentRequest | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [exportStage, setExportStage] = useState("all");
  const [importSummary, setImportSummary] = useState<{ imported: number } | null>(null);

  type StatsFilter = "all" | "today" | "followup" | "hot" | "warm" | "cold" | "converted";
  const [statsFilter, setStatsFilter] = useState<StatsFilter>("all");

  const statsFilterLabels: Record<StatsFilter, string> = {
    all: "All Leads",
    today: "Today's Leads",
    followup: "Follow-ups Due",
    hot: "🔥 Hot Leads",
    warm: "☀️ Warm Leads",
    cold: "❄️ Cold Leads",
    converted: "✅ Converted Leads",
  };

  const [form, setForm] = useState(EMPTY_LEAD_FORM);

  const invalidateDashboardCounts = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
  }, [queryClient]);

  const markLeadAsLost = useCallback(async (leadId: string, reason: string) => {
    const target = leadsRef.current.find(l => l.id === leadId);
    if (target?.assigned_to && dueFollowup(target, crmToday())) { toast.error("Log the due follow-up call before closing the lead."); return; }
    const lostDate = new Date().toISOString();
    const patch = {
      stage: "lost",
      status: "lost" as const,
      lost_reason: reason,
      lost_date: lostDate,
      business_status: "no-go",
    };

    setLeads(prev => prev.map(l => (l.id === leadId ? { ...l, ...patch } : l)));
    if (detailLead && detailLead.id === leadId) {
      setDetailLead(null);
    }
    setLostLeadDialog(null);

    try {
      const { error } = await supabase
        .from("leads")
        .update(patch)
        .eq("id", leadId);

      if (error) throw error;

      logActivity(leadId, "updated", `Marked as lost - Reason: ${reason}`);
      invalidateDashboardCounts();
      toast.success("Lead marked as lost");
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Failed to mark lead as lost"));
      await fetchLeads(true);
    }
  }, [detailLead, logActivity, fetchLeads, invalidateDashboardCounts, setLeads]);

  const assignLead = useMutation({
    mutationFn: async ({ id, assigned_to }: { id: string; assigned_to: string }) => {
      const finalAssignedTo = assigned_to === "unassigned" ? null : assigned_to;
      if (finalAssignedTo && leadsRef.current.find(l => l.id === id)?.assigned_to !== finalAssignedTo) await checkLeadRecipient(finalAssignedTo);
      const assign_date = finalAssignedTo ? new Date().toISOString() : null;

      const patch = {
        assigned_to: finalAssignedTo,
        assign_date,
        in_shared_pool: false,
        claimed_from_pool: false,
      };

      const { error } = await supabase
        .from("leads")
        .update(patch)
        .eq("id", id);
        
      if (error) throw error;
      
      setLeads(prev => prev.map(l => (l.id === id ? { ...l, ...patch } : l)));
      if (detailLead && detailLead.id === id) {
        setDetailLead(prev => (prev ? { ...prev, ...patch } : prev));
      }

      return { id, assigned_to: finalAssignedTo };
    },
    onSuccess: () => {
      invalidateDashboardCounts();
      toast.success("Lead assigned successfully");
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to assign lead");
      fetchLeads(true);
    },
  });

  const profileNames = useMemo(() => new Map<string, string>(
    (profiles as { user_id: string; display_name?: string; email?: string }[])
      .map(p => [p.user_id, p.display_name?.trim() || p.email?.trim() || "Unnamed User"]),
  ), [profiles]);
  const getProfileName = useCallback((id: string | null) =>
    id ? profileNames.get(id) ?? "Unknown" : "Unassigned", [profileNames]);

  const handleUpdateStageFromDetail = useCallback(async (id: string, stage: string, subStage: string) => {
    const updateData: Pick<TablesUpdate<"leads">, "stage" | "sub_stage" | "status" | "business_status"> = { 
      stage, 
      sub_stage: subStage,
    };
    
    const existingLead = leads.find(l => l.id === id);
    if (existingLead?.assigned_to && dueFollowup(existingLead, crmToday()) && ["converted","lost"].includes(stage)) { toast.error("Log the due follow-up call before closing the lead."); return; }
    
    if (stage === "converted") {
      updateData.status = "converted";
      updateData.business_status = "done";
    } else if (stage === "lost") {
      updateData.status = "lost";
      updateData.business_status = "no-go";
    } else if (existingLead) {
      if (!isDeletedLead(existingLead)) updateData.business_status = "active";
    }

    setLeads(prev => prev.map(l => (l.id === id ? { ...l, ...updateData } : l)));
    if (detailLead && detailLead.id === id) {
      setDetailLead(prev => (prev ? { ...prev, ...updateData } : prev));
    }

    try {
      const { error } = await supabase
        .from("leads")
        .update(updateData)
        .eq("id", id);
      
      if (error) throw error;
      
      toast.success(`Stage updated to ${formatStageLabel(stage)}`);
      logActivity(id, "updated", `Stage: ${stage}${subStage ? `, Sub-Stage: ${subStage}` : ''}`);
      invalidateDashboardCounts();
    } catch (error: unknown) {
      console.error("Stage update error:", error);
      toast.error(errorMessage(error, "Failed to update stage"));
      await fetchLeads(true);
    }
  }, [leads, detailLead, logActivity, fetchLeads, invalidateDashboardCounts, setLeads]);

  const openLeadDetail = useCallback((lead: DbLead) => {
    setDetailLead(lead);
    logActivity(lead.id, "viewed", `Opened ${lead.name}`);
  }, [logActivity]);

  const handleAddLead = useCallback(async () => {
    if (!form.name || !form.email) { 
      toast.error("Name and Email are required"); 
      return; 
    }
    
    try {
      if (!user?.id) throw new Error("Sign in to add a lead.");
      const assign_date = new Date().toISOString();

      await checkLeadRecipient(user.id);
      const payload = {
        user_id: user.id,
        name: form.name, 
        email: form.email, 
        phone: form.phone || null, 
        company: form.company || null,
        source: form.source, 
        value: Number(form.value) || 0, 
        status: "new" as const,
        lead_type: form.lead_type, 
        address: form.address || null, 
        cx_comment: form.cx_comment || null,
        budget: form.budget, 
        stage: form.stage, 
        sub_stage: form.sub_stage || null, 
        remark: form.remark || null,
        temperature: form.temperature,
        assigned_to: user?.id || null,
        assign_date,
      };

      const { data, error } = await supabase
        .from("leads")
        .insert(payload)
        .select("*")
        .single();
      
      if (error) throw error;

      // Instant UI update (no full reload)
      if (data) {
        setLeads(prev => dedupeLeads([{ ...data, stage: data.stage === "New" ? "new" : data.stage }, ...prev]));
      }
      
      setForm(EMPTY_LEAD_FORM);
      setDialogOpen(false);
      invalidateDashboardCounts();
      toast.success("Lead added & assigned to you");
    } catch (error: unknown) {
      console.error("Add lead error:", error);
      toast.error(errorMessage(error, "Failed to add lead"));
      await fetchLeads(true);
    }
  }, [form, fetchLeads, user?.id, invalidateDashboardCounts, setLeads]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const permanent = section === "deleted";

    setBulkDeleteDialogOpen(false);
    const previousLeads = leads;

    if (permanent) {
      setLeads(prev => prev.filter(l => !selectedIds.has(l.id)));
    } else {
      setLeads(prev => prev.map(l => (selectedIds.has(l.id) ? { ...l, business_status: "deleted" } : l)));
    }
    setSelectedIds(new Set());

    try {
      const { error } = permanent
        ? await supabase.from("leads").delete().in("id", ids)
        : await supabase.from("leads").update({ business_status: "deleted" }).in("id", ids);

      if (error) throw error;

      invalidateDashboardCounts();
      toast.success(
        permanent
          ? `${ids.length} lead${ids.length > 1 ? "s" : ""} permanently deleted`
          : `${ids.length} lead${ids.length > 1 ? "s" : ""} moved to Deleted Leads`
      );
    } catch (error: unknown) {
      setLeads(previousLeads);
      console.error("Bulk delete error:", error);
      toast.error(errorMessage(error, "Failed to delete leads"));
      await fetchLeads(true);
    }
  }, [selectedIds, leads, section, fetchLeads, setLeads, invalidateDashboardCounts]);

  const handleBulkRestore = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const previousLeads = leads;
    const targets = leads.filter(l => selectedIds.has(l.id));
    const statusById = new Map(targets.map(l => [l.id, restoredBusinessStatus(l)]));

    setLeads(prev => prev.map(l => (statusById.has(l.id) ? { ...l, business_status: statusById.get(l.id)! } : l)));
    setSelectedIds(new Set());

    try {
      for (const statusValue of ["active", "done", "no-go"] as const) {
        const groupIds = targets.filter(l => statusById.get(l.id) === statusValue).map(l => l.id);
        if (!groupIds.length) continue;
        const { error } = await supabase.from("leads").update({ business_status: statusValue }).in("id", groupIds);
        if (error) throw error;
      }
      invalidateDashboardCounts();
      toast.success(`${ids.length} lead${ids.length > 1 ? "s" : ""} restored`);
    } catch (error: unknown) {
      setLeads(previousLeads);
      toast.error(errorMessage(error, "Failed to restore leads"));
      await fetchLeads(true);
    }
  }, [selectedIds, leads, fetchLeads, setLeads, invalidateDashboardCounts]);

  const handleBulkStageChange = useCallback(async (stage: string, subStage: string) => {
    if (selectedIds.size === 0 || !stage) return;
    const ids = Array.from(selectedIds);
    
    if (["converted", "lost"].includes(stage) && leadsRef.current.some(l => selectedIds.has(l.id) && l.assigned_to && dueFollowup(l, crmToday()))) { toast.error("Selected leads include a pending follow-up. Log the call first."); return; }
    setBulkStageDialogOpen(false);
    
    const updateData: Pick<TablesUpdate<"leads">, "stage" | "sub_stage" | "status" | "business_status"> = { 
      stage: stage,
      sub_stage: subStage || null,
    };
    
    if (stage === "converted") {
      updateData.status = "converted";
      updateData.business_status = "done";
    } else if (stage === "lost") {
      updateData.status = "lost";
      updateData.business_status = "no-go";
    }
    
    setLeads(prev => prev.map(l => {
      if (selectedIds.has(l.id)) {
        const updated = { ...l, ...updateData };
        if (stage === "converted") {
          updated.status = "converted";
          updated.business_status = "done";
        } else if (stage === "lost") {
          updated.status = "lost";
          updated.business_status = "no-go";
        }
        return updated;
      }
      return l;
    }));
    
    setSelectedIds(new Set());
    
    try {
      const { error } = await supabase
        .from("leads")
        .update(updateData)
        .in("id", ids);
      
      if (error) throw error;
      
      toast.success(`${ids.length} lead${ids.length > 1 ? 's' : ''} stage updated to ${formatStageLabel(stage)}`);
      invalidateDashboardCounts();
      
      ids.forEach(id => {
        logActivity(id, "updated", `Bulk stage changed to: ${stage}${subStage ? `, Sub-Stage: ${subStage}` : ''}`);
      });
    } catch (error: unknown) {
      console.error("Bulk stage change error:", error);
      toast.error(errorMessage(error, "Failed to update stages"));
      await fetchLeads(true);
    }
  }, [selectedIds, logActivity, fetchLeads, invalidateDashboardCounts, setLeads]);

  const filterPresetOptions = useMemo(() => ({
    all: () => true,
    today: (l: DbLead) => {
      const d = parseSafeDate(l.created_at);
      return d ? isToday(d) : false;
    },
    fresh: (l: DbLead) => {
      const d = parseSafeDate(l.created_at);
      return (l.status === "new" || l.stage === "ringing") && !!d && d >= subDays(new Date(), 3);
    },
    followup: (l: DbLead) => dueFollowup(l, crmToday())
  }), []);

  const filtered = useMemo(() => {
    const presetFn = filterPresetOptions[filterPreset as keyof typeof filterPresetOptions] || (() => true);
    const searchLower = search.trim().toLowerCase();
    const fromTime = dateFrom ? (parseSafeDate(dateFrom)?.getTime() ?? null) : null;
    const toTime = dateTo ? (parseSafeDate(dateTo + "T23:59:59")?.getTime() ?? parseSafeDate(dateTo)?.getTime() ?? null) : null;
    
    return leads.filter(l => {
      if (!matchesLeadSection(l, section)) return false;

      const matchSearch =
        !searchLower ||
        l.name.toLowerCase().includes(searchLower) ||
        (l.company && l.company.toLowerCase().includes(searchLower)) ||
        (l.phone && l.phone.includes(searchLower)) ||
        (l.email && l.email.toLowerCase().includes(searchLower));
      if (!matchSearch) return false;

      if (filterStatus !== "all" && l.status !== filterStatus) return false;
      if (filterStage !== "all" && l.stage !== filterStage) return false;
      if (filterLeadType !== "all" && l.lead_type !== filterLeadType) return false;
      if (filterBudget !== "all" && l.budget !== filterBudget) return false;
      if (filterTemperature !== "all" && l.temperature !== filterTemperature) return false;

      if (filterAssignment !== "all") {
        if (filterAssignment === "mine" && l.assigned_to !== user?.id) return false;
        if (filterAssignment === "unassigned" && l.assigned_to) return false;
      }

      if (employeeFilter !== null) {
        if (employeeFilter === "unassigned" && l.assigned_to) return false;
        if (employeeFilter !== "unassigned" && l.assigned_to !== employeeFilter) return false;
      }

      if (fromTime !== null || toTime !== null) {
        const createdTime = parseSafeDate(l.created_at)?.getTime() ?? null;
        if (fromTime !== null && createdTime !== null && createdTime < fromTime) return false;
        if (toTime !== null && createdTime !== null && createdTime > toTime) return false;
      }

      return presetFn(l);
    });
  }, [leads, section, search, filterStatus, filterStage, filterAssignment, 
      filterLeadType, filterBudget, filterTemperature, dateFrom, dateTo, 
      filterPreset, employeeFilter, user?.id, filterPresetOptions]);

  const dashboardLeads = useMemo(() => {
    let base: DbLead[];
    const effectiveStatsFilter = section === "directory" ? statsFilter : "all";
    switch (effectiveStatsFilter) {
      case "today":
        base = filtered.filter(l => {
          const d = parseSafeDate(l.created_at);
          return d ? isToday(d) : false;
        });
        break;
      case "followup":
        base = filtered.filter(l => dueFollowup(l, crmToday()));
        break;
      case "hot":
      case "warm":
      case "cold":
        base = filtered.filter(l => l.temperature === effectiveStatsFilter);
        break;
      case "converted":
        base = filtered.filter(l => l.stage === "converted");
        break;
      case "all":
      default:
        base = filtered;
        break;
    }

    // Employees: table shows only their assigned leads (pool is a separate section)
    // Only restrict if roles are completely loaded and user is confirmed NOT an admin
    if (!rolesLoading && !canAssign && user?.id) {
      base = base.filter(l => l.assigned_to === user.id);
    }

    if (section === "directory" && !showAllLeads && effectiveStatsFilter === "all") {
      return base.filter(l => {
        const d = parseSafeDate(l.created_at);
        const isTodayLead = d ? isToday(d) : false;
        const bucket = getFollowupBucket(l.next_call_date);
        const isActiveFollowup =
          !!bucket && l.stage !== "converted" && l.stage !== "lost" && l.status !== "converted" && l.status !== "lost";
        return isTodayLead || isActiveFollowup;
      });
    }
    return base;
  }, [filtered, section, statsFilter, showAllLeads, canAssign, rolesLoading, user?.id]);

  const totalPages = Math.ceil(dashboardLeads.length / itemsPerPage);
  const currentItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    return dashboardLeads.slice(start, end);
  }, [dashboardLeads, currentPage, itemsPerPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [dashboardLeads.length]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleBulkAssign = () => {
    if (selectedIds.size && bulkAssignTo) setAssignment({ recipient: bulkAssignTo, ids: Array.from(selectedIds) });
  };

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportSummary(null);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import("xlsx");
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: "binary" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet);
        const mapped = jsonData.map(cells => {
          const row = Object.fromEntries(Object.entries(cells).map(([key, value]) => [key, String(value ?? "").trim()]));
          return {
            name:       row.Name || row.name || row["Full Name"] || row["Lead Name"] || "",
            email:      row.Email || row.email || row["Email Address"] || "",
            phone:      String(row.Number || row.Phone || row.phone || row["Mobile"] || row["Phone Number"] || ""),
            company:    row.Company || row.company || row["Company Name"] || row["Organization"] || "",
            source:     row.Source || row.source || row["Lead Source"] || "Excel Import",
            value:      Number(row.Value || row.value || row["Deal Value"] || 0),
            lead_type:  row["Lead Type"] || row["Lead type"] || row.lead_type || "",
            address:    row.Address || row.address || "",
            cx_comment: row["CX Comment"] || row.cx_comment || row.Comment || "",
            budget:     row.Budget || row.budget || "",
            stage:      "new",
            sub_stage:  "",
            remark:     row.Remark || row.remark || row.Remarks || "",
            temperature: row.Temperature || row.temperature || row["Lead Temperature"] || "warm",
          };
        }).filter(r => r.name);
        setUploadPreview(mapped);
        if (mapped.length === 0)
          toast.error("No valid leads found");
      } catch (error) {
        toast.error("Failed to parse file");
      }
    };
    reader.readAsBinaryString(file);
  }, []);

  const handleBulkImport = useCallback(async () => {
    if (!user?.id || uploadPreview.length === 0) return;
    setUploading(true);
    let success = 0;
    let skipped = 0;

    // No duplicate check — DB mein pehle se same email/phone ho to bhi naya lead add hoga
    const toInsert: TablesInsert<"leads">[] = [];

    for (const lead of uploadPreview) {
      const leadName = String(lead.name ?? "").trim();
      if (!leadName) {
        skipped++;
        continue;
      }

      const rawEmail = String(lead.email ?? "").trim();
      const email =
        !rawEmail ||
        ["no mail", "nomail", "n/a", "na", "none", "-", "null", "undefined"].includes(
          rawEmail.toLowerCase()
        )
          ? null
          : rawEmail;

      toInsert.push({
        user_id: user.id,
        name: leadName,
        email,
        phone: lead.phone || null,
        company: lead.company || null,
        source: lead.source || "Excel Import",
        value: Number(lead.value) || 0,
        status: "new",
        lead_type: lead.lead_type || null,
        address: lead.address || null,
        cx_comment: lead.cx_comment || null,
        budget: lead.budget || null,
        stage: "new",
        sub_stage: "",
        remark: lead.remark || null,
        temperature: lead.temperature || "warm",
        assigned_to: null,
        assign_date: null,
        in_shared_pool: false,
        claimed_from_pool: false,
      });
    }

    // Batch insert in chunks of 50
    const CHUNK = 50;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const chunk = toInsert.slice(i, i + CHUNK);
      try {
        const { error, data } = await supabase.from("leads").insert(chunk).select("id");
        if (error) {
          console.error("Batch insert error:", error.message);
          for (const row of chunk) {
            try {
              const { error: e2 } = await supabase.from("leads").insert(row);
              if (e2) {
                skipped++;
              } else {
                success++;
              }
            } catch {
              skipped++;
            }
          }
        } else {
          success += data?.length ?? chunk.length;
        }
      } catch (err) {
        console.error("Batch import error:", err);
        skipped += chunk.length;
      }
    }

    setUploading(false);
    setUploadPreview([]);
    if (fileRef.current) fileRef.current.value = "";

    await fetchLeads(true);
    invalidateDashboardCounts();

    setImportSummary({ imported: success });

    if (skipped > 0) {
      toast.success(`${success} leads imported · ${skipped} rows skipped (empty name / error)`);
    } else {
      toast.success(`${success} leads imported`);
    }
    setUploadOpen(false);
  }, [user?.id, uploadPreview, fetchLeads, invalidateDashboardCounts]);

  const handleUpdate = useCallback(async () => {
    if (!editLead) return;
    const previous = leads.find(l => l.id === editLead.id);
    const updated = { ...editLead };
    if (previous?.assigned_to && dueFollowup(previous, crmToday()) && (previous.next_call_date !== updated.next_call_date || !dueFollowup(updated, crmToday()))) { toast.error("Log the due follow-up call before changing its schedule or closing the lead."); return; }

    // Instant UI update and close modal (0ms delay)
    setLeads(prev => prev.map(l => (l.id === updated.id ? updated : l)));
    if (detailLead && detailLead.id === updated.id) {
      setDetailLead(updated);
    }
    setEditLead(null);

    try {
      const { error } = await supabase
        .from("leads")
        .update({
          name: updated.name, 
          email: updated.email, 
          phone: updated.phone,
          company: updated.company, 
          source: updated.source, 
          value: updated.value,
          ...(updated.status !== previous?.status && { status: updated.status as LeadStatus }), 
          business_status: updated.business_status,
          lead_type: updated.lead_type, 
          address: updated.address, 
          cx_comment: updated.cx_comment,
          budget: updated.budget, 
          stage: updated.stage, 
          sub_stage: updated.sub_stage,
          remark: updated.remark, 
          temperature: updated.temperature,
          next_call_date: updated.next_call_date,
        })
        .eq("id", updated.id);
      
      if (error) throw error;
      invalidateDashboardCounts();
      toast.success("Lead updated");
      logActivity(updated.id, "updated", `Updated lead details`);
    } catch (error: unknown) {
      if (previous) {
        setLeads(prev => prev.map(l => (l.id === previous.id ? previous : l)));
      }
      console.error("Update error:", error);
      toast.error(errorMessage(error, "Failed to update lead"));
    }
  }, [editLead, leads, detailLead, logActivity, setLeads, invalidateDashboardCounts]);

  const handleDelete = useCallback(async (id: string) => {
    const target = leads.find(l => l.id === id);
    if (!target) return;
    const permanent = section === "deleted" || isDeletedLead(target);
    const confirmed = await confirmAction({
      title: permanent ? `Permanently delete "${target.name}"?` : `Move "${target.name}" to Deleted Leads?`,
      description: permanent
        ? "This cannot be undone. All lead details and history will be removed."
        : "You can restore this lead anytime from the Deleted Leads tab.",
      confirmLabel: permanent ? "Delete Permanently" : "Move to Deleted",
      destructive: true,
    });
    if (!confirmed) return;

    if (permanent) {
      setLeads(prev => prev.filter(l => l.id !== id));
    } else {
      setLeads(prev => prev.map(l => (l.id === id ? { ...l, business_status: "deleted" } : l)));
    }
    if (detailLead && detailLead.id === id) {
      setDetailLead(null);
    }
    toast.success(permanent ? "Lead permanently deleted" : "Lead moved to Deleted Leads");

    try {
      const { error } = permanent
        ? await supabase.from("leads").delete().eq("id", id)
        : await supabase.from("leads").update({ business_status: "deleted" }).eq("id", id);

      if (error) throw error;
      invalidateDashboardCounts();
      if (!permanent) logActivity(id, "updated", "Moved lead to Deleted Leads");
    } catch (error: unknown) {
      setLeads(prev => (permanent ? [target, ...prev] : prev.map(l => (l.id === id ? target : l))));
      toast.error(errorMessage(error, "Failed to delete lead"));
    }
  }, [leads, detailLead, section, logActivity, setLeads, confirmAction, invalidateDashboardCounts]);

  const handleRestoreLead = useCallback(async (id: string) => {
    const target = leads.find(l => l.id === id);
    if (!target) return;
    const nextBusinessStatus = restoredBusinessStatus(target);

    setLeads(prev => prev.map(l => (l.id === id ? { ...l, business_status: nextBusinessStatus } : l)));
    if (detailLead && detailLead.id === id) {
      setDetailLead(prev => (prev ? { ...prev, business_status: nextBusinessStatus } : prev));
    }
    toast.success("Lead restored");

    try {
      const { error } = await supabase
        .from("leads")
        .update({ business_status: nextBusinessStatus })
        .eq("id", id);

      if (error) throw error;
      invalidateDashboardCounts();
      logActivity(id, "updated", "Restored lead from Deleted Leads");
    } catch (error: unknown) {
      setLeads(prev => prev.map(l => (l.id === id ? target : l)));
      toast.error(errorMessage(error, "Failed to restore lead"));
    }
  }, [leads, detailLead, logActivity, setLeads, invalidateDashboardCounts]);

  const buildExportRows = useCallback((rows: DbLead[]) => {
    return rows.map(l => ({
      Name: l.name, Email: l.email, Number: l.phone, Company: l.company,
      "Lead Type": l.lead_type, Address: l.address, "CX Comment": l.cx_comment,
      Budget: l.budget, Stage: formatStageLabel(l.stage), "Sub Stage": formatStageLabel(l.sub_stage), Remark: l.remark,
      Source: l.source, Status: l.status, Value: l.value,
      "Business Status": l.business_status,
      "Assigned To": getProfileName(l.assigned_to),
      "Assign Date": safeFormatDate(l.assign_date, "dd MMM yyyy", ""),
      "Created At": safeFormatDate(l.created_at, "dd MMM yyyy", ""),
      "Lost Reason": l.lost_reason || "",
      "Lost Date": safeFormatDate(l.lost_date, "dd MMM yyyy", ""),
      "Temperature": l.temperature || "Warm",
    }));
  }, [getProfileName]);

  const handleExportByStage = useCallback(async (stage: string, visibleRows?: DbLead[]) => {
    const XLSX = await import("xlsx");
    const activeRows = leads.filter(l => !isDeletedLead(l));
    const source = visibleRows ?? (stage === "all" ? activeRows : activeRows.filter(l => l.stage === stage));
    if (source.length === 0) {
      toast.error(`No leads found for stage "${stage === "all" ? "All" : formatStageLabel(stage)}"`);
      return;
    }
    const exportData = buildExportRows(source);
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    const stageLabel = stage === "all" ? "All Leads" : formatStageLabel(stage);
    XLSX.utils.book_append_sheet(wb, ws, stageLabel.slice(0, 31));
    XLSX.writeFile(wb, `leads_export_${stage === "all" ? "all" : stage}.xlsx`);
    toast.success(`${source.length} ${stageLabel} lead(s) exported!`);
  }, [leads, buildExportRows]);

  const clearFilters = useCallback(() => {
    setSearch(""); setSearchReset(key => key + 1); setFilterStatus("all"); setFilterStage("all");
    setFilterAssignment("all");
    setFilterLeadType("all"); setFilterBudget("all");
    setFilterTemperature("all");
    setDateFrom(""); setDateTo(""); setFilterPreset("all");
    setEmployeeFilter(null);
    setCurrentPage(1);
  }, []);

  const handleTemperatureUpdate = useCallback(async (leadId: string, temperature: string) => {
    setLeads(prev => prev.map(l => (l.id === leadId ? { ...l, temperature } : l)));
    if (detailLead && detailLead.id === leadId) {
      setDetailLead(prev => (prev ? { ...prev, temperature } : prev));
    }

    try {
      const { error } = await supabase
        .from("leads")
        .update({ temperature })
        .eq("id", leadId);
      
      if (error) throw error;
      
      logActivity(leadId, "updated", `Temperature changed to: ${temperature}`);
      toast.success(`Temperature updated to ${temperature.toUpperCase()}`);
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Failed to update temperature"));
      await fetchLeads(true);
    }
  }, [detailLead, logActivity, fetchLeads, setLeads]);

  const matchesEmployeeScope = useCallback(
    (lead: DbLead) => {
      const isEmp = !rolesLoading && !canAssign && !!user?.id;
      if (isEmp && lead.assigned_to !== user?.id) return false;
      if (employeeFilter === "unassigned") return !lead.assigned_to;
      if (employeeFilter) return lead.assigned_to === employeeFilter;
      return true;
    },
    [canAssign, rolesLoading, user?.id, employeeFilter]
  );

  const stats = useMemo(() => {
    let activeLeadCount = 0;
    let totalLeads = 0;
    let totalValue = 0;
    let convertedCount = 0;
    let lostCount = 0;
    let hotCount = 0;
    let warmCount = 0;
    let coldCount = 0;
    let todayCount = 0;
    let followupCount = 0;

    const todayDateStr = new Date().toDateString();

    for (const l of leads) {
      if (isDeletedLead(l)) continue;
      activeLeadCount++;
      if (!matchesEmployeeScope(l)) continue;
      totalLeads++;
      if (l.value) totalValue += l.value;
      if (l.status === "converted" || l.stage === "converted") convertedCount++;
      if (l.stage === "lost") lostCount++;
      if (l.temperature === "hot") hotCount++;
      else if (l.temperature === "warm") warmCount++;
      else if (l.temperature === "cold") coldCount++;

      const lDate = parseSafeDate(l.created_at);
      if (lDate && lDate.toDateString() === todayDateStr) {
        todayCount++;
      }

      if (l.next_call_date && l.stage !== "converted" && l.stage !== "lost" && l.status !== "converted" && l.status !== "lost") {
        const b = getFollowupBucket(l.next_call_date);
        if (b === "overdue" || b === "today") followupCount++;
      }
    }

    return { activeLeadCount, totalLeads, totalValue, convertedCount, lostCount, hotCount, warmCount, coldCount, todayCount, followupCount };
  }, [leads, matchesEmployeeScope]);

  // Pre-computed employee lead counts (single pass)
  const employeeLeadStats = useMemo(() => {
    const assignedCounts = new Map<string, number>();
    const convertedCounts = new Map<string, number>();
    const pendingCounts = new Map<string, number>();
    let assignedTotal = 0;
    let unassignedTotal = 0;

    for (const l of leads) {
      if (isDeletedLead(l)) continue;
      if (l.assigned_to) {
        assignedTotal++;
        if (dueFollowup(l, crmToday())) pendingCounts.set(l.assigned_to, (pendingCounts.get(l.assigned_to) ?? 0) + 1);
        assignedCounts.set(l.assigned_to, (assignedCounts.get(l.assigned_to) || 0) + 1);
        if (l.stage === "converted") {
          convertedCounts.set(l.assigned_to, (convertedCounts.get(l.assigned_to) || 0) + 1);
        }
      } else {
        unassignedTotal++;
      }
    }

    return { assignedCounts, convertedCounts, pendingCounts, assignedTotal, unassignedTotal };
  }, [leads]);

  // Pre-computed stage counts
  const stageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leads) {
      if (isDeletedLead(l)) continue;
      if (!matchesEmployeeScope(l)) continue;
      const stage = l.stage || "";
      counts.set(stage, (counts.get(stage) || 0) + 1);
    }
    return counts;
  }, [leads, matchesEmployeeScope]);

  const tabCounts = useMemo(() => {
    let meetingsBooked = 0;
    let converted = 0;
    let lost = 0;
    let deleted = 0;
    for (const l of leads) {
      if (!matchesEmployeeScope(l)) continue;
      if (isDeletedLead(l)) {
        deleted++;
        continue;
      }
      if (isMeetingBookedLead(l)) meetingsBooked++;
      if (isConvertedLead(l)) converted++;
      if (isLostLead(l)) lost++;
    }
    return { meetingsBooked, converted, lost, deleted };
  }, [leads, matchesEmployeeScope]);

  // Pre-sorted employee list with counts
  const sortedEmployees = useMemo(() => {
    return (profiles as { user_id: string; display_name: string | null; email?: string | null }[])
      .map(emp => ({
        ...emp,
        count: employeeLeadStats.assignedCounts.get(emp.user_id) || 0,
        converted: employeeLeadStats.convertedCounts.get(emp.user_id) || 0,
      }))
      .sort((a, b) => b.count - a.count);
  }, [profiles, employeeLeadStats]);

  const focusEmployee = (id: string | null) => {
    setEmployeeFilter(id);
    setSelectedIds(new Set());
    setSection("directory");
  };
  const switchSection = (next: LeadSection) => {
    setSection(next);
    setSelectedIds(new Set());
    if (next !== "directory") setStatsFilter("all");
  };
  const isLeadTableSection =
    section === "directory" ||
    section === "meetings_booked" ||
    section === "converted" ||
    section === "lost" ||
    section === "deleted";
  const sectionTitles: Record<Exclude<LeadSection, "followups" | "overview">, string> = {
    directory: "Total Leads",
    meetings_booked: "Meetings Booked",
    converted: "Converted Leads",
    lost: "Lost Leads",
    deleted: "Deleted Leads",
  };
  const sectionEmptyMessages: Record<Exclude<LeadSection, "followups" | "overview">, string> = {
    directory: showAllLeads ? "Try adjusting your filters." : "No leads created today or due for follow-up. Click \"Show All Leads\" to see everything.",
    meetings_booked: "No leads with Meeting Booked stage yet.",
    converted: "No converted leads yet.",
    lost: "No lost leads found.",
    deleted: "No deleted leads.",
  };
  const filterCount = [filterAssignment, filterTemperature, filterLeadType, filterBudget, filterStage, filterPreset].filter(value => value !== "all").length + Number(!!dateFrom) + Number(!!dateTo) + Number(!!employeeFilter);
  const typedProfiles = profiles as { user_id: string; display_name: string | null; email?: string | null }[];
  const formatProfileOption = (p: { display_name?: string | null; email?: string | null }) => {
    const name = p.display_name?.trim();
    const email = p.email?.trim();
    if (name && email && name.toLowerCase() !== email.toLowerCase()) return `${name} (${email})`;
    return name || email || "Unknown";
  };

  return (
    <div className="space-y-5">
      {canAssign && <LeadAssignmentReview request={assignment} profiles={typedProfiles} showCounts={false}
        onClose={() => setAssignment(null)} onSaved={assigned => {
          if (assigned) {
            setSelectedIds(new Set());
            setBulkAssignTo("");
            void fetchLeads(true);
          }
        }} />}
      <LostLeadDialog
        lead={lostLeadDialog}
        open={!!lostLeadDialog}
        onClose={() => setLostLeadDialog(null)}
        onConfirm={markLeadAsLost}
      />

      <BulkDeleteDialog
        open={bulkDeleteDialogOpen}
        onClose={() => setBulkDeleteDialogOpen(false)}
        onConfirm={handleBulkDelete}
        count={selectedIds.size}
        permanent={section === "deleted"}
      />

      <BulkStageChangeDialog
        open={bulkStageDialogOpen}
        onClose={() => setBulkStageDialogOpen(false)}
        onConfirm={handleBulkStageChange}
        count={selectedIds.size}
        currentStage={selectedIds.size === 1 ? leads.find(l => l.id === Array.from(selectedIds)[0])?.stage || null : null}
      />

      {/* ── Header ── */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Users size={22} aria-hidden="true" /></span>
          <div><h1 className="text-2xl font-bold tracking-tight">Leads</h1>
          <p className="text-muted-foreground text-sm">Track conversations, assignments and follow-ups.</p></div>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5">
            <Select value={exportStage} onValueChange={setExportStage}>
              <SelectTrigger aria-label="Stage to export" className="w-36 h-9"><SelectValue placeholder="Export Stage" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stages</SelectItem>
                {LEAD_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.icon} {s.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" disabled={syncState !== "ready"} onClick={() => handleExportByStage(exportStage)}>
              <Download className="mr-2 h-4 w-4" />
              Export {exportStage === "all" ? "All" : formatStageLabel(exportStage)}
            </Button>
          </div>
          <Dialog open={uploadOpen} onOpenChange={(open) => { setUploadOpen(open); if (!open) { setUploadPreview([]); setImportSummary(null); if (fileRef.current) fileRef.current.value = ""; } }}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="flex-1 sm:flex-none"><Upload className="mr-2 h-4 w-4" />Import Excel</Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="h-5 w-5" />
                    Import Leads from Excel/CSV
                  </span>
                  <Button variant="outline" size="sm" onClick={downloadExcelTemplate}>
                    <Download className="mr-2 h-3 w-3" />
                    Download Template
                  </Button>
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="border-2 border-dashed rounded-lg p-6 text-center">
                  <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground mb-1">Upload Excel (.xlsx, .xls) or CSV file</p>
                  <p className="text-xs text-muted-foreground mb-3">
                    Required columns: Name, Email, Phone, Company, Source, Value, Lead Type, Budget, Remark, Temperature
                  </p>
                  <p className="text-xs text-violet-600 mb-2 flex items-center justify-center gap-1">
                    <ShieldCheck className="h-3 w-3" />
                    Imported leads are added as unassigned New leads
                  </p>
                  <Input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="max-w-xs mx-auto" />
                </div>

                {uploadPreview.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                        {uploadPreview.length} leads found in file
                      </p>
                      <Button variant="ghost" size="sm" onClick={() => { setUploadPreview([]); if (fileRef.current) fileRef.current.value = ""; }}><X className="h-4 w-4" /></Button>
                    </div>
                    <div className="max-h-60 overflow-auto rounded border">
                      <Table>
                        <TableHeader>
                          <TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead>{detailed && <TableHead>Company</TableHead>}<TableHead>Temperature</TableHead></TableRow>
                        </TableHeader>
                        <TableBody>
                          {uploadPreview.slice(0, 10).map((r, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-sm">{r.name}</TableCell>
                              <TableCell className="text-sm">{r.email}</TableCell>
                              <TableCell className="text-sm">{r.phone}</TableCell>
                              <TableCell className="text-sm">{r.company}</TableCell>
                              <TableCell className="text-sm">{r.temperature || "Warm"}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {uploadPreview.length > 10 && <p className="text-xs text-muted-foreground text-center py-2">...and {uploadPreview.length - 10} more</p>}
                    </div>
                  </div>
                )}

                {importSummary && (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-3">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-green-700">
                      <CheckCircle2 className="h-4 w-4" /> {importSummary.imported} imported
                    </span>
                  </div>
                )}
              </div>
              <DialogFooter>
                {uploadPreview.length > 0 && (
                  <Button onClick={handleBulkImport} disabled={uploading || uploadPreview.length === 0}>
                    {uploading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Importing...</> : `Import ${uploadPreview.length} Leads`}
                  </Button>
                )}
                {uploadPreview.length === 0 && importSummary && (
                  <Button variant="outline" onClick={() => { setUploadOpen(false); }}>Done</Button>
                )}
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="flex-1 sm:flex-none"><Plus className="mr-2 h-4 w-4" />Add Lead</Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Add New Lead</DialogTitle></DialogHeader>
              <div className="grid gap-4 py-4 sm:grid-cols-2">
                {[
                  { label: "Name *",    key: "name"    },
                  { label: "Email *",   key: "email"   },
                  { label: "Number",    key: "phone"   },
                  { label: "Company",   key: "company" },
                  { label: "Address",   key: "address" },
                  { label: "Value (₹)", key: "value"   },
                ].map(f => (
                  <div key={f.key} className="grid gap-2">
                    <Label>{f.label}</Label>
                    <Input value={form[f.key as keyof typeof form]} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
                  </div>
                ))}
                <div className="grid gap-2">
                  <Label>Lead Type</Label>
                  <Select value={form.lead_type} onValueChange={v => setForm({ ...form, lead_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{LEAD_TYPES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Budget</Label>
                  <Select value={form.budget} onValueChange={v => setForm({ ...form, budget: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{BUDGETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Lead Temperature</Label>
                  <Select value={form.temperature} onValueChange={v => setForm({ ...form, temperature: v })}>
                    <SelectTrigger><SelectValue placeholder="Select temperature" /></SelectTrigger>
                    <SelectContent>
                      {LEAD_TEMPERATURE.map(t => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Brand Stage</Label>
                  <Select value={form.stage} onValueChange={v => setForm({ ...form, stage: v, sub_stage: "" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{LEAD_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Sub Stage</Label>
                  <Select value={form.sub_stage || "none"} onValueChange={v => setForm({ ...form, sub_stage: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue placeholder="Select sub stage" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-- None --</SelectItem>
                      {getSubStagesForStage(form.stage).map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Source</Label>
                  <Select value={form.source} onValueChange={v => setForm({ ...form, source: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["Website","Referral","LinkedIn","Cold Call","Trade Show","Excel Import","WhatsApp","Facebook Ads","Google Ads"].map(s =>
                        <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label>Remark (for call scheduling, e.g., "call at 2:30 PM")</Label>
                  <Textarea 
                    value={form.remark} 
                    onChange={e => setForm({ ...form, remark: e.target.value })} 
                    placeholder="Add remarks or schedule calls (e.g., call at 2:30 PM)..." 
                  />
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label>CX Comment</Label>
                  <Textarea value={form.cx_comment} onChange={e => setForm({ ...form, cx_comment: e.target.value })} placeholder="Customer interaction notes..." />
                </div>
                <Button onClick={handleAddLead} className="mt-2 sm:col-span-2">Add Lead</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* ── Stats Cards ── */}
      {syncState !== "ready" && <div role="status" className="text-sm text-muted-foreground">{syncState === "loading" ? "Updating lead totals..." : <>Could not refresh the full list. <button className="text-primary underline" onClick={() => fetchLeads(true)}>Retry</button></>}</div>}
      <section aria-labelledby="leads-summary" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 id="leads-summary" className="text-lg font-semibold">Lead overview</h2><p className="text-xs text-muted-foreground">Select a total to filter the lead list.</p></div>
        <div className="lead-metrics">
        {([
          ["all", "Total leads", stats.totalLeads, Users],
          ["today", "New today", stats.todayCount, Calendar],
          ["followup", "Follow-ups due", stats.followupCount, PhoneCall],
          ["hot", "Hot leads", stats.hotCount, Flame],
          ["warm", "Warm leads", stats.warmCount, Sun],
          ["cold", "Cold leads", stats.coldCount, Snowflake],
          ["converted", "Converted", stats.convertedCount, CheckCircle2],
        ] as const).map(([key, label, value, Icon]) => (
          <button key={key} aria-pressed={statsFilter === key} onClick={() => {
            setStatsFilter(statsFilter === key ? "all" : key); setSection("directory");
          }} className="lead-metric" data-metric={key}>
            <Icon size={16} aria-hidden="true" /><span>{label}</span><strong>{value.toLocaleString()}</strong>
          </button>
        ))}
      </div>

      </section>

      <nav className="lead-sections" aria-label="Lead views">
        {([
          ["directory", "Lead list", Users, null],
          ["followups", "Follow-ups", PhoneCall, null],
          ["meetings_booked", "Meetings Booked", Calendar, tabCounts.meetingsBooked],
          ["converted", "Converted", CheckCircle2, tabCounts.converted],
          ["lost", "Lost Leads", XCircle, tabCounts.lost],
          ["deleted", "Deleted Leads", Trash2, tabCounts.deleted],
          ["overview", "Pipeline", Layers, null],
        ] as const).map(([key, label, Icon, badgeCount]) => (
          <button key={key} aria-pressed={section === key} onClick={() => switchSection(key)}>
            <Icon size={15} />
            <span>{label}</span>
            {badgeCount !== null && (
              <Badge variant={section === key ? "default" : "secondary"} className="h-5 px-1.5 text-[11px] tabular-nums">
                {badgeCount}
              </Badge>
            )}
          </button>
        ))}
      </nav>

      {statsFilter !== "all" && (
        <div className="flex items-center gap-2 -mt-2">
          <Badge className="bg-primary/10 text-primary border border-primary/30">
            Filtering by: {statsFilterLabels[statsFilter]}
          </Badge>
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setStatsFilter("all")}>
            <X className="h-3 w-3 mr-1" />Clear
          </Button>
        </div>
      )}

      {section === "overview" && <>
      {canAssign && typedProfiles.length > 0 && (
        <Card className="mb-4 border-primary/20 bg-gradient-to-r from-primary/5 to-transparent">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Users className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Employee Leads</h2>
                <Badge variant="outline" className="text-sm">
                  Total: {stats.totalLeads}
                </Badge>
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Realtime Live" />
                {employeeFilter && (
                  <Badge 
                    variant="default" 
                    className="bg-primary/10 text-primary border-primary/30 cursor-pointer hover:bg-primary/20"
                    onClick={() => setEmployeeFilter(null)}
                  >
                    {employeeFilter === "unassigned" 
                      ? "Unassigned" 
                      : getProfileName(employeeFilter)}
                    <X className="h-3 w-3 ml-1" />
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1">
                  {sortedEmployees
                    .slice(0, 4)
                    .map(emp => {
                      if (emp.count === 0) return null;
                      const isActive = employeeFilter === emp.user_id;
                      return (
                        <Button
                          key={emp.user_id}
                          variant={isActive ? "default" : "outline"}
                          size="sm"
                          className={`text-xs h-7 ${isActive ? "bg-primary" : ""}`}
                          onClick={() => focusEmployee(isActive ? null : emp.user_id)}
                        >
                          <span className="truncate max-w-[60px]">{emp.display_name || "Unknown"}</span>
                          <Badge variant={isActive ? "secondary" : "outline"} className="ml-1 text-[9px] h-4 px-1">
                            {emp.count}
                          </Badge>
                        </Button>
                      );
                    })}
                </div>
                
                {employeeLeadStats.unassignedTotal > 0 && (
                  <Button
                    variant={employeeFilter === "unassigned" ? "default" : "outline"}
                    size="sm"
                    className={`text-xs h-7 ${employeeFilter === "unassigned" ? "bg-primary" : ""}`}
                    onClick={() => focusEmployee(employeeFilter === "unassigned" ? null : "unassigned")}
                  >
                    Unassigned
                    <Badge variant={employeeFilter === "unassigned" ? "secondary" : "outline"} className="ml-1 text-[9px] h-4 px-1">
                      {employeeLeadStats.unassignedTotal}
                    </Badge>
                  </Button>
                )}
                
                <Select 
                  value={employeeFilter || "all"} 
                  onValueChange={(v) => focusEmployee(v === "all" ? null : v)}
                >
                  <SelectTrigger className="w-44 h-7 text-xs">
                    <SelectValue placeholder="All Employees" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">📋 All Employees</SelectItem>
                    <SelectItem value="unassigned">❓ Unassigned ({employeeLeadStats.unassignedTotal})</SelectItem>
                    {sortedEmployees.map(emp => (
                      <SelectItem key={emp.user_id} value={emp.user_id}>
                        <span className="flex items-center justify-between w-full gap-4">
                          <span className="truncate">{formatProfileOption(emp)}</span>
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span>{emp.count} leads</span>
                            {emp.converted > 0 && <span className="text-green-600">✓{emp.converted}</span>}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-1 border-t">
              {(!employeeFilter || employeeFilter !== "unassigned") && (
                <span className="flex items-center gap-1">
                  <span className="font-medium text-foreground">
                    {employeeFilter ? stats.totalLeads : employeeLeadStats.assignedTotal}
                  </span>{" "}
                  Assigned
                </span>
              )}
              {(!employeeFilter || employeeFilter === "unassigned") && (
                <span className="flex items-center gap-1">
                  <span className="font-medium text-foreground">
                    {employeeFilter === "unassigned" ? stats.totalLeads : employeeLeadStats.unassignedTotal}
                  </span>{" "}
                  Unassigned
                </span>
              )}
              <span className="flex items-center gap-1">
                <span className="font-medium text-foreground">{stats.convertedCount}</span> Converted
              </span>
              <span className="flex items-center gap-1">
                <span className="font-medium text-foreground">{stats.hotCount}</span> 🔥 Hot
              </span>
              <span className="flex items-center gap-1">
                <span className="font-medium text-foreground">{stats.warmCount}</span> ☀️ Warm
              </span>
              <span className="flex items-center gap-1">
                <span className="font-medium text-foreground">{stats.coldCount}</span> ❄️ Cold
              </span>
              {employeeFilter && (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setEmployeeFilter(null)}
                  className="h-6 text-xs text-primary hover:text-primary/80"
                >
                  <X className="h-3 w-3 mr-1" />
                  Clear Filter
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4">
          <p className="font-semibold text-sm mb-3 text-foreground">Leads by stage</p>
          <div className="flex flex-wrap gap-2">
            {LEAD_STAGES.map(s => {
              const count = stageCounts.get(s.value) || 0;
              const active = filterStage === s.value;
              return (
                <button
                  key={s.value}
                  aria-pressed={active}
                  onClick={() => { setFilterStage(active ? "all" : s.value); setSection("directory"); }}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg border-2 transition-all text-sm"
                  style={{
                    borderColor: active ? s.color : "#e2e8f0",
                    background: active ? s.bg : "white",
                  }}
                >
                  <span>{s.icon}</span>
                  <span style={{ color: active ? s.color : "#374151" }}>{s.label}</span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full text-white" style={{ background: s.color }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      </>}
      {section === "followups" && <FollowUpSection leads={leads.filter(l => !isDeletedLead(l) && (canAssign || l.assigned_to === user?.id))} onOpenLead={openLeadDetail} />}

      {isLeadTableSection && <Card>
        <CardHeader className="gap-2 border-b bg-muted/20 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">{section === "directory" ? "Lead list" : sectionTitles[section as keyof typeof sectionTitles]}</h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <LeadSearch key={searchReset} initialValue={search} onSearch={setSearch} />
            </div>
            <Button variant="outline" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(v => !v)}><SlidersHorizontal className="mr-1.5 h-4 w-4" />Filters{filterCount > 0 && <Badge variant="secondary">{filterCount}</Badge>}</Button>
            <Button variant="outline" aria-pressed={detailed} onClick={() => setDetailed(v => !v)}><Layers className="mr-1.5 h-4 w-4" />{detailed ? "Show compact view" : "Show all columns"}</Button>
          </div>
          {filtersOpen && <div className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5">
              <Label htmlFor="leads-filterAssignment">Assignment</Label>
              <Select value={filterAssignment} onValueChange={setFilterAssignment}>
                <SelectTrigger id="leads-filterAssignment"><SelectValue placeholder="Assigned To" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Employees</SelectItem>
                  <SelectItem value="mine">Assigned to Me</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leads-filterTemperature">Temperature</Label>
              <Select value={filterTemperature} onValueChange={setFilterTemperature}>
                <SelectTrigger id="leads-filterTemperature"><SelectValue placeholder="Temperature" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Temperatures</SelectItem>
                  {LEAD_TEMPERATURE.map(t => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leads-filterLeadType">Lead type</Label>
              <Select value={filterLeadType} onValueChange={setFilterLeadType}>
                <SelectTrigger id="leads-filterLeadType"><SelectValue placeholder="Lead Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {LEAD_TYPES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leads-filterBudget">Budget</Label>
              <Select value={filterBudget} onValueChange={setFilterBudget}>
                <SelectTrigger id="leads-filterBudget"><SelectValue placeholder="Budget" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Budgets</SelectItem>
                  {BUDGETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="leads-created-From">Created from</Label>
              <Input id="leads-created-From" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="leads-created-To">Created through</Label>
              <Input id="leads-created-To" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leads-filterPreset">Quick filter</Label>
              <Select value={filterPreset} onValueChange={setFilterPreset}>
                <SelectTrigger id="leads-filterPreset"><SelectValue placeholder="Quick Filter" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Time</SelectItem>
                  <SelectItem value="today">Today's Leads</SelectItem>
                  <SelectItem value="fresh">Fresh Leads</SelectItem>
                  <SelectItem value="followup">Follow-up Due</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button variant="ghost" size="sm" className="self-end justify-self-start" onClick={clearFilters}>Clear filters</Button>
          </div>}

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 mt-3 p-3 rounded-lg border bg-primary/5">
              <Badge variant="default"><CheckSquare className="h-3 w-3 mr-1" />{selectedIds.size} selected</Badge>
              {section === "deleted" ? (
                <>
                  <Button size="sm" variant="outline" onClick={handleBulkRestore}>
                    <RotateCcw className="mr-1 h-4 w-4" />Restore Selected
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setBulkDeleteDialogOpen(true)}
                  >
                    <Trash2 className="mr-1 h-4 w-4" />Delete Permanently
                  </Button>
                </>
              ) : (
                <>
                  {canAssign && <><Select value={bulkAssignTo} onValueChange={setBulkAssignTo}>
                    <SelectTrigger className="w-44 h-9"><SelectValue placeholder="Assign to..." /></SelectTrigger>
                    <SelectContent>
                      {typedProfiles.map(p => (
                        <SelectItem key={p.user_id} value={p.user_id}>{formatProfileOption(p)} {employeeLeadStats.pendingCounts.has(p.user_id) && ` • ${employeeLeadStats.pendingCounts.get(p.user_id)} due`}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" onClick={handleBulkAssign}>
                    <UserCheck className="mr-1 h-4 w-4" />Bulk Assign
                  </Button></>}
                  <Button 
                    size="sm" 
                    variant="default"
                    className="bg-blue-600 hover:bg-blue-700"
                    onClick={() => setBulkStageDialogOpen(true)}
                    disabled={selectedIds.size === 0}
                  >
                    <Layers className="mr-1 h-4 w-4" />Bulk Stage
                  </Button>
                  <Button 
                    size="sm" 
                    variant="destructive" 
                    onClick={() => setBulkDeleteDialogOpen(true)}
                    disabled={selectedIds.size === 0}
                  >
                    <Trash2 className="mr-1 h-4 w-4" />Delete Selected
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>Clear</Button>
            </div>
          )}

          {(filterCount > 0 || !!search.trim()) && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs">
              <span className="text-muted-foreground mr-1">Active filters:</span>
              {search.trim() && (
                <Badge variant="secondary" className="gap-1">
                  Search: {search.trim()}
                  <button type="button" aria-label="Clear search" onClick={() => { setSearch(""); setSearchReset(k => k + 1); }}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterStage !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Stage: {formatStageLabel(filterStage)}
                  <button type="button" aria-label="Clear stage filter" onClick={() => setFilterStage("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterTemperature !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Temp: {filterTemperature}
                  <button type="button" aria-label="Clear temperature filter" onClick={() => setFilterTemperature("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterAssignment !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Assignment: {filterAssignment}
                  <button type="button" aria-label="Clear assignment filter" onClick={() => setFilterAssignment("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {employeeFilter && (
                <Badge variant="secondary" className="gap-1">
                  Employee: {employeeFilter === "unassigned" ? "Unassigned" : getProfileName(employeeFilter)}
                  <button type="button" aria-label="Clear employee filter" onClick={() => setEmployeeFilter(null)}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterLeadType !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Type: {filterLeadType}
                  <button type="button" aria-label="Clear lead type filter" onClick={() => setFilterLeadType("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterBudget !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Budget: {filterBudget}
                  <button type="button" aria-label="Clear budget filter" onClick={() => setFilterBudget("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {filterPreset !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Quick: {filterPreset}
                  <button type="button" aria-label="Clear quick filter" onClick={() => setFilterPreset("all")}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              {(dateFrom || dateTo) && (
                <Badge variant="secondary" className="gap-1">
                  Dates: {dateFrom || "..."} to {dateTo || "..."}
                  <button type="button" aria-label="Clear date range" onClick={() => { setDateFrom(""); setDateTo(""); }}><X className="h-3 w-3" /></button>
                </Badge>
              )}
              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={clearFilters}>
                Clear all
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap justify-between items-center mb-3 gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">
                {section !== "directory" ? (
                  <>{sectionTitles[section as Exclude<LeadSection, "followups" | "overview">]}: <span className="text-primary">{dashboardLeads.length}</span></>
                ) : showAllLeads ? (
                  <>Total Leads: <span className="text-primary">{dashboardLeads.length}</span></>
                ) : (
                  <>Showing <span style={{ color: "#f97316" }}>Today's + Follow-up</span> leads: <span className="text-primary">{dashboardLeads.length}</span></>
                )}
                {section === "directory" && dashboardLeads.length !== stats.activeLeadCount && showAllLeads && (
                  <span className="text-muted-foreground font-normal"> (filtered from {stats.activeLeadCount})</span>
                )}
              </p>
              {section === "directory" && (
                <Button
                  variant={showAllLeads ? "outline" : "default"}
                  size="sm"
                  onClick={() => setShowAllLeads(s => !s)}
                  className={!showAllLeads ? "bg-orange-500 hover:bg-orange-600" : ""}
                >
                  <Layers className="mr-2 h-3.5 w-3.5" />
                  {showAllLeads ? "Show Today + Follow-ups Only" : "Show All Leads"}
                </Button>
              )}
              {employeeFilter && (
                <Badge
                  variant="secondary"
                  className="bg-primary/10 text-primary border border-primary/30 cursor-pointer hover:bg-primary/20"
                  onClick={() => setEmployeeFilter(null)}
                  title="Click to clear employee filter"
                >
                  <Users className="h-3 w-3 mr-1" />
                  {employeeFilter === "unassigned" ? "Unassigned" : getProfileName(employeeFilter)}
                  <X className="h-3 w-3 ml-1" />
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={syncState !== "ready"} onClick={() => handleExportByStage(filterStage, dashboardLeads)}>
                <Download className="mr-2 h-3 w-3" />
                Export {filterStage === "all" ? "Current View" : formatStageLabel(filterStage)}
              </Button>
            </div>
          </div>

          {dashboardLeads.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm text-muted-foreground">{isLoading ? "Loading leads…" : syncState === "error" ? "Lead data is unavailable." : "No leads found."}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {syncState === "ready" && sectionEmptyMessages[section as Exclude<LeadSection, "followups" | "overview">]}
              </p>
            </div>
          ) : (
            <>
              <div className={detailed ? "lead-table expanded" : "lead-table compact"}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10"><Checkbox disabled={syncState !== "ready"} aria-label="Select all matching leads" checked={dashboardLeads.length > 0 && dashboardLeads.every(l => selectedIds.has(l.id))} onCheckedChange={() => { const all = dashboardLeads.every(l => selectedIds.has(l.id)); setSelectedIds(prev => { const next = new Set(prev); dashboardLeads.forEach(l => all ? next.delete(l.id) : next.add(l.id)); return next; }); }} /></TableHead>
                      <TableHead>Lead Name</TableHead>{detailed && <TableHead>Company</TableHead>}<TableHead>Phone</TableHead>
                      {detailed && <TableHead className="hidden lg:table-cell">Email</TableHead>}<TableHead>Stage / Sub Stage</TableHead>
                      <TableHead>Temperature</TableHead><TableHead>Follow-up</TableHead><TableHead>Assigned To</TableHead>
                      {detailed && <><TableHead className="hidden lg:table-cell">Lead Type</TableHead>
                      <TableHead className="hidden lg:table-cell">Budget</TableHead><TableHead>Lead Score</TableHead>
                      <TableHead>Created At</TableHead><TableHead className="hidden xl:table-cell">Assign Date</TableHead></>}<TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {currentItems.map(lead => {
                      const score = detailed ? getLeadScore(lead) : 0;
                      const assignee = getProfileName(lead.assigned_to);
                      const assigneeColor = lead.assigned_to ? avatarColor(assignee) : "#94a3b8";
                      return (
                        <TableRow key={lead.id}>
                          <TableCell><Checkbox aria-label={`Select ${lead.name}`} checked={selectedIds.has(lead.id)} onCheckedChange={() => toggleSelect(lead.id)} /></TableCell>
                          <TableCell><div className="flex items-center gap-1.5"><Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => openLeadDetail(lead)} title="View Details" aria-label={`View ${lead.name}`}><Eye className="h-3.5 w-3.5" /></Button><button className="lead-contact" onClick={() => openLeadDetail(lead)}><span className="lead-initials" aria-hidden="true">{getInitials(lead.name)}</span><span><strong>{lead.name}</strong>{lead.company && <small>{lead.company}</small>}</span></button></div></TableCell>
                          {detailed && <TableCell className="text-sm text-foreground">{lead.company || "-"}</TableCell>}
                          <TableCell>{lead.phone ? <a href={`tel:${lead.phone}`} onClick={() => logActivity(lead.id, "called", lead.phone || undefined)} className="text-sm text-primary hover:underline">{lead.phone}</a> : <span className="text-sm text-muted-foreground">-</span>}</TableCell>
                          {detailed && <TableCell className="hidden lg:table-cell">{lead.email ? <a href={`mailto:${lead.email}`} className="text-xs text-muted-foreground hover:underline">{lead.email}</a> : <span className="text-xs text-muted-foreground">-</span>}</TableCell>}
                          <TableCell>
                            <StagePill stage={lead.stage} subStage={lead.sub_stage} />
                            {section === "lost" && lead.lost_reason && (
                              <p className="text-[11px] text-red-600 mt-0.5">{formatStageLabel(lead.lost_reason)}</p>
                            )}
                          </TableCell>
                          <TableCell><TemperatureBadge temperature={lead.temperature} /></TableCell>
                          <TableCell><FollowupPill nextCallDate={lead.next_call_date} /></TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2 min-w-[140px]">
                              {lead.assigned_to && (
                                <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[9px] font-bold flex-shrink-0" style={{ background: assigneeColor }}>
                                  {getInitials(assignee)}
                                </div>
                              )}
                              {assigningId !== lead.id || !canAssign ? (
                                canAssign ? <button className="flex items-center gap-1 rounded px-1 py-1 text-xs hover:bg-muted" aria-label={`Assign ${lead.name}`} onClick={() => setAssigningId(lead.id)}>{assignee}<ChevronDown size={12} /></button> : <span className="text-xs">{assignee}</span>
                              ) : <Select defaultOpen onOpenChange={open => { if (!open) setAssigningId(null); }}
                                value={lead.assigned_to || "unassigned"} 
                                onValueChange={(v) => {
                                  if (v === "unassigned") assignLead.mutate({ id: lead.id, assigned_to: v });
                                  else setAssignment({ recipient: v, ids: [lead.id] });
                                }}
                                disabled={!canAssign}
                              >
                                <SelectTrigger className="w-[120px] h-7 text-xs">
                                  <SelectValue placeholder={lead.assigned_to ? "Change" : "Assign..."}>
                                    {lead.assigned_to ? getProfileName(lead.assigned_to) : "Assign..."}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="unassigned">Unassigned {syncState === "ready" && `(${employeeLeadStats.unassignedTotal})`}</SelectItem>
                                  {typedProfiles.filter(p => !!p?.user_id).map(p => (
                                    <SelectItem key={p.user_id} value={p.user_id}>
                                      {getProfileName(p.user_id)} {syncState === "ready" && `(${employeeLeadStats.assignedCounts.get(p.user_id) ?? 0})`} {employeeLeadStats.pendingCounts.has(p.user_id) && ` - ${employeeLeadStats.pendingCounts.get(p.user_id)} follow-ups due`}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>}
                            </div>
                          </TableCell>
                          {detailed && <><TableCell className="hidden lg:table-cell">{lead.lead_type ? (<span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium">{lead.lead_type}</span>) : "-"}</TableCell>
                          <TableCell className="hidden lg:table-cell text-sm text-foreground">{lead.budget || "-"}</TableCell>
                          <TableCell><ScoreBadge score={score} /></TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{safeFormatDate(lead.created_at, "dd MMM yyyy")}</TableCell>
                          <TableCell className="hidden xl:table-cell text-xs text-muted-foreground whitespace-nowrap">{safeFormatDate(lead.assign_date, "dd MMM yyyy", "-")}</TableCell></>}
                          <TableCell><div className="flex gap-1">
                            {section === "deleted" ? (
                              <>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-emerald-600" onClick={() => handleRestoreLead(lead.id)} title="Restore lead" aria-label={`Restore ${lead.name}`}><RotateCcw className="h-3.5 w-3.5" /></Button>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(lead.id)} title="Delete permanently" aria-label={`Delete ${lead.name} permanently`}><Trash2 className="h-3.5 w-3.5" /></Button>
                              </>
                            ) : (
                              <>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditLead(lead)} title="Edit" aria-label={`Edit ${lead.name}`}><Edit className="h-3.5 w-3.5" /></Button>
                                {lead.stage !== "lost" && lead.stage !== "converted" && (<Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setLostLeadDialog(lead)} title="Mark as Lost" aria-label={`Mark ${lead.name} as lost`}><Flag className="h-3.5 w-3.5" /></Button>)}
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(lead.id)} title="Move to Deleted Leads" aria-label={`Move ${lead.name} to deleted`}><Trash2 className="h-3.5 w-3.5" /></Button>
                              </>
                            )}
                          </div></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between mt-4 gap-2">
                  <p className="text-sm text-muted-foreground">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, dashboardLeads.length)} of {dashboardLeads.length} leads
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm font-medium">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                      disabled={currentPage === totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      }
      {empModalOpen && (
        <EmployeeLeadCountModal leads={leads} profiles={typedProfiles} open={empModalOpen} onClose={() => setEmpModalOpen(false)} onFilterByEmployee={(userId) => { setEmployeeFilter(userId); setFilterAssignment("all"); setSection("directory"); }} />
      )}

      <Dialog open={!!detailLead} onOpenChange={() => setDetailLead(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2">
              <span>Lead Details</span>
              <div className="flex items-center gap-2">
                <TemperatureBadge temperature={detailLead?.temperature} />
                <ScoreBadge score={detailLead ? getLeadScore(detailLead) : 0} />
              </div>
            </DialogTitle>
          </DialogHeader>
          {detailLead && (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-bold text-base" style={{ background: avatarColor(detailLead.name) }}>{getInitials(detailLead.name)}</div>
                  <div><h3 className="font-bold text-base">{detailLead.name}</h3>{detailLead.company && <p className="text-sm text-muted-foreground">{detailLead.company}</p>}</div>
                </div>
              </div>
              <Progress value={getLeadScore(detailLead)} className="h-2" />
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-muted-foreground text-xs">Email</p><p className="font-medium break-all">{detailLead.email || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Phone</p><p className="font-medium">{detailLead.phone || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Company</p><p className="font-medium">{detailLead.company || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Address</p><p className="font-medium">{detailLead.address || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Lead Type</p><p className="font-medium">{detailLead.lead_type || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Budget</p><p className="font-medium">{detailLead.budget || "-"}</p></div>
                <div className="col-span-2 grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-2.5">
                  <div className="grid gap-1">
                    <Label className="text-muted-foreground text-xs">Next Call Date</Label>
                    <Input
                      type="date"
                      className="h-8 text-xs"
                      value={detailLead.next_call_date ? detailLead.next_call_date.slice(0, 10) : ""}
                      onChange={async (e) => {
                        const nextDate = e.target.value || null;
                        const { error } = await supabase
                          .from("leads")
                          .update({ next_call_date: nextDate })
                          .eq("id", detailLead.id);
                        if (error) {
                          toast.error(error.message);
                          return;
                        }
                        setDetailLead({ ...detailLead, next_call_date: nextDate });
                        setLeads((prev) => prev.map((l) => (l.id === detailLead.id ? { ...l, next_call_date: nextDate } : l)));
                        window.dispatchEvent(new CustomEvent("crm:leads-updated"));
                        toast.success("Next call date updated");
                      }}
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-muted-foreground text-xs">Next Call Time (Popup)</Label>
                    <Input
                      type="time"
                      className="h-8 text-xs"
                      value={parseCallTimeFromText(detailLead.remark)?.time24 || ""}
                      onChange={async (e) => {
                        const timeVal = e.target.value;
                        if (!timeVal) return;
                        const todayStr = format(new Date(), "yyyy-MM-dd");
                        const nextDate = detailLead.next_call_date ? detailLead.next_call_date.slice(0, 10) : todayStr;
                        const nextRemark = upsertCallTimeInRemark(detailLead.remark || "", timeVal);
                        const { error } = await supabase
                          .from("leads")
                          .update({ next_call_date: nextDate, remark: nextRemark })
                          .eq("id", detailLead.id);
                        if (error) {
                          toast.error(error.message);
                          return;
                        }
                        setDetailLead({ ...detailLead, next_call_date: nextDate, remark: nextRemark });
                        setLeads((prev) =>
                          prev.map((l) => (l.id === detailLead.id ? { ...l, next_call_date: nextDate, remark: nextRemark } : l))
                        );
                        window.dispatchEvent(new CustomEvent("crm:leads-updated"));
                        toast.success("Next call time scheduled for popup");
                      }}
                    />
                  </div>
                </div>
                
                <div className="grid gap-1">
                  <p className="text-muted-foreground text-xs flex items-center gap-1">
                    <span>Temperature</span>
                    <span className="text-[10px] text-muted-foreground">(click to change)</span>
                  </p>
                  <Select 
                    value={detailLead.temperature || "warm"} 
                    onValueChange={(v) => handleTemperatureUpdate(detailLead.id, v)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Select temperature" />
                    </SelectTrigger>
                    <SelectContent>
                      {LEAD_TEMPERATURE.map(t => (
                        <SelectItem key={t.value} value={t.value}>
                          <span className="flex items-center gap-2">
                            <span>{t.label}</span>
                            <span className="text-[10px] text-muted-foreground">
                              ({t.value === "hot" ? "High Priority" : t.value === "warm" ? "Medium Priority" : "Low Priority"})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="grid gap-1"><p className="text-muted-foreground text-xs">Brand Stage</p><Select value={detailLead.stage || "ringing"} onValueChange={async (v) => { await handleUpdateStageFromDetail(detailLead.id, v, detailLead.sub_stage || ""); }}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent>{LEAD_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-1"><p className="text-muted-foreground text-xs">Sub Stage</p><Select value={detailLead.sub_stage || "none"} onValueChange={async (v) => { const val = v === "none" ? "" : v; await handleUpdateStageFromDetail(detailLead.id, detailLead.stage || "ringing", val); }}><SelectTrigger className="h-8 text-xs"><SelectValue placeholder="None" /></SelectTrigger><SelectContent><SelectItem value="none">-- None --</SelectItem>{getSubStagesForStage(detailLead.stage).map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
                <div><p className="text-muted-foreground text-xs">Source</p><p className="font-medium">{detailLead.source || "-"}</p></div>
                <div><p className="text-muted-foreground text-xs">Status</p><span className="text-xs font-semibold px-2 py-0.5 rounded border" style={{ background: detailLead.stage === "lost" ? "#fef2f2" : "#f0fdf4", color: detailLead.stage === "lost" ? "#dc2626" : "#16a34a", borderColor: detailLead.stage === "lost" ? "#fecaca" : "#bbf7d0" }}>{formatStageLabel(detailLead.status)}</span></div>
                <div><p className="text-muted-foreground text-xs">Value</p><p className="font-medium">{formatCurrency(detailLead.value || 0)}</p></div>
                <div><p className="text-muted-foreground text-xs">Business Status</p><p className="font-medium">{detailLead.business_status || "Active"}</p></div>
                <div><p className="text-muted-foreground text-xs">Assigned To</p><p className="font-medium">{getProfileName(detailLead.assigned_to)}</p></div>
                <div><p className="text-muted-foreground text-xs">Assign Date</p><p className="font-medium">{safeFormatDate(detailLead.assign_date, "dd MMM yyyy", "-")}</p></div>
                <div><p className="text-muted-foreground text-xs">Created At</p><p className="font-medium">{safeFormatDate(detailLead.created_at, "dd MMM yyyy")}</p></div>
                {detailLead.lost_reason && (<div className="col-span-2"><p className="text-muted-foreground text-xs">Lost Reason</p><p className="font-medium text-red-600">{formatStageLabel(detailLead.lost_reason)}</p></div>)}
                
                <div className="col-span-2"><p className="text-muted-foreground text-xs">CX Comment</p><p className="font-medium whitespace-pre-wrap">{detailLead.cx_comment || "-"}</p></div>
                <div className="col-span-2"><p className="text-muted-foreground text-xs">Remark</p><p className="font-medium whitespace-pre-wrap">{detailLead.remark || "-"}</p></div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                {detailLead.phone && (<Button size="sm" variant="outline" asChild><a href={`tel:${detailLead.phone}`} onClick={() => logActivity(detailLead.id, "called", detailLead.phone || undefined)}><Phone className="mr-1 h-3 w-3" />Call</a></Button>)}
                {detailLead.email && (<Button size="sm" variant="outline" asChild><a href={`mailto:${detailLead.email}`} onClick={() => logActivity(detailLead.id, "emailed", detailLead.email || undefined)}><Mail className="mr-1 h-3 w-3" />Email</a></Button>)}
                {detailLead.phone && (<Button size="sm" variant="outline" asChild><a href={`https://wa.me/${detailLead.phone.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" onClick={() => logActivity(detailLead.id, "whatsapp", detailLead.phone || undefined)}><MessageCircle className="mr-1 h-3 w-3" />WhatsApp</a></Button>)}
                {!isDeletedLead(detailLead) && detailLead.stage !== "lost" && detailLead.stage !== "converted" && (<Button size="sm" variant="destructive" onClick={() => setLostLeadDialog(detailLead)}><Flag className="mr-1 h-3 w-3" />Mark as Lost</Button>)}
                {isDeletedLead(detailLead) && (<Button size="sm" variant="outline" onClick={() => handleRestoreLead(detailLead.id)}><RotateCcw className="mr-1 h-3 w-3" />Restore Lead</Button>)}
                
              </div>
              <LeadCommentsPanel key={detailLead.id} leadId={detailLead.id} leadStage={detailLead.stage}
                dueDate={dueFollowup(detailLead, crmToday()) && detailLead.assigned_to ? detailLead.next_call_date : null}
                isAssignee={detailLead.assigned_to === user?.id}
                onScheduleChange={date => {
                  setLeads(previous => previous.map(l => l.id === detailLead.id ? { ...l, next_call_date: date } : l));
                  setDetailLead(previous => previous?.id === detailLead.id ? { ...previous, next_call_date: date } : previous);
                }} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editLead} onOpenChange={() => setEditLead(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Lead</DialogTitle></DialogHeader>
          {editLead && (
            <div className="grid gap-4 py-4 sm:grid-cols-2">
              {[{ label: "Name", key: "name" }, { label: "Email", key: "email" }, { label: "Number", key: "phone" }, { label: "Company", key: "company" }, { label: "Address", key: "address" }].map(f => (<div key={f.key} className="grid gap-2"><Label>{f.label}</Label><Input value={editLead[f.key as "name" | "email" | "phone" | "company" | "address"] || ""} onChange={e => setEditLead({ ...editLead, [f.key]: e.target.value } as DbLead)} /></div>))}
              <div className="grid gap-2"><Label>Value (₹)</Label><Input type="number" value={editLead.value || 0} onChange={e => setEditLead({ ...editLead, value: Number(e.target.value) })} /></div>
              <div className="grid gap-2"><Label>Lead Type</Label><Select value={editLead.lead_type || ""} onValueChange={v => setEditLead({ ...editLead, lead_type: v })}><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{LEAD_TYPES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Budget</Label><Select value={editLead.budget || ""} onValueChange={v => setEditLead({ ...editLead, budget: v })}><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{BUDGETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Lead Temperature</Label><Select value={editLead.temperature || "warm"} onValueChange={v => setEditLead({ ...editLead, temperature: v })}><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{LEAD_TEMPERATURE.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Follow-up / Next Call Date</Label><Input type="date" disabled={leads.some(l => l.id === editLead.id && !!l.assigned_to && dueFollowup(l, crmToday()))} title="For due follow-ups, log the call in lead details" value={editLead.next_call_date ? editLead.next_call_date.slice(0, 10) : ""} onChange={e => setEditLead({ ...editLead, next_call_date: e.target.value || null })} /></div>
              <div className="grid gap-2"><Label>Brand Stage</Label><Select value={editLead.stage || DEFAULT_LEAD_STAGE} onValueChange={v => setEditLead({ ...editLead, stage: v, sub_stage: "" })}><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{LEAD_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Sub Stage</Label><Select value={editLead.sub_stage || "none"} onValueChange={v => setEditLead({ ...editLead, sub_stage: v === "none" ? "" : v })}><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger><SelectContent><SelectItem value="none">-- None --</SelectItem>{getSubStagesForStage(editLead.stage).map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Status</Label><Select value={editLead.status} onValueChange={v => setEditLead({ ...editLead, status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{LEAD_STATUSES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Business Status</Label><Select value={editLead.business_status || "active"} onValueChange={v => setEditLead({ ...editLead, business_status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["active", "no-go", "done"].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2"><Label>Source</Label><Select value={editLead.source || "Website"} onValueChange={v => setEditLead({ ...editLead, source: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Website", "Referral", "LinkedIn", "Cold Call", "Trade Show", "Excel Import", "WhatsApp", "Facebook Ads", "Google Ads"].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid gap-2 sm:col-span-2"><Label>Remark (for call scheduling)</Label><Textarea value={editLead.remark || ""} onChange={e => setEditLead({ ...editLead, remark: e.target.value })} placeholder="e.g., call at 2:30 PM" /></div>
              <div className="grid gap-2 sm:col-span-2"><Label>CX Comment</Label><Textarea value={editLead.cx_comment || ""} onChange={e => setEditLead({ ...editLead, cx_comment: e.target.value })} /></div>
              <Button onClick={handleUpdate} className="sm:col-span-2">Save Changes</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LostLeadDialog({ lead, open, onClose, onConfirm }: {
  lead: DbLead | null;
  open: boolean;
  onClose: () => void;
  onConfirm: (leadId: string, reason: string) => void;
}) {
  const [lostReason, setLostReason] = useState("");
  
  useEffect(() => {
    if (open) setLostReason("");
  }, [open]);
  
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <XCircle className="h-5 w-5" />
            Mark Lead as Lost
          </DialogTitle>
        </DialogHeader>
        <div className="py-4">
          <p className="text-sm mb-4">
            Are you sure you want to mark <strong>{lead?.name}</strong> as lost?
          </p>
          <div className="space-y-2">
            <Label>Lost Reason</Label>
            <Select value={lostReason} onValueChange={setLostReason}>
              <SelectTrigger>
                <SelectValue placeholder="Select reason..." />
              </SelectTrigger>
              <SelectContent>
                {SUB_STAGES.lost.map(reason => (
                  <SelectItem key={reason.value} value={reason.value}>
                    {reason.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button 
            variant="destructive" 
            onClick={() => lostReason && onConfirm(lead!.id, lostReason)}
            disabled={!lostReason}
          >
            Confirm Lost
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EmployeeLeadCountModal({ leads, profiles, open, onClose, onFilterByEmployee }: {
  leads: DbLead[];
  profiles: { user_id: string; display_name: string | null }[];
  open: boolean;
  onClose: () => void;
  onFilterByEmployee: (userId: string) => void;
}) {
  const { employeeStats, unassigned } = useMemo(() => {
    const map = new Map<string, { total: number; converted: number; stageCounts: Record<string, number> }>();
    let unassignedCount = 0;

    for (const p of profiles) {
      map.set(p.user_id, { total: 0, converted: 0, stageCounts: {} });
    }

    for (const l of leads) {
      if (isDeletedLead(l)) continue;
      if (!l.assigned_to) {
        unassignedCount++;
        continue;
      }
      const item = map.get(l.assigned_to);
      if (item) {
        item.total++;
        if (l.stage === "converted") item.converted++;
        if (l.stage) {
          item.stageCounts[l.stage] = (item.stageCounts[l.stage] || 0) + 1;
        }
      }
    }

    const stats = profiles.map(p => {
      const data = map.get(p.user_id) || { total: 0, converted: 0, stageCounts: {} };
      const stageBreakdown = LEAD_STAGES.map(s => ({
        ...s,
        count: data.stageCounts[s.value] || 0,
      }));
      return {
        ...p,
        total: data.total,
        converted: data.converted,
        stageBreakdown,
      };
    }).sort((a, b) => b.total - a.total);

    return { employeeStats: stats, unassigned: unassignedCount };
  }, [leads, profiles]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" /> Employee Lead Distribution
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
            <div>
              <p className="font-medium text-muted-foreground">Unassigned</p>
              <p className="text-xs text-muted-foreground">Not assigned to any employee</p>
            </div>
            <Badge variant="outline" className="text-base px-3 py-1">{unassigned}</Badge>
          </div>
          {employeeStats.map(emp => {
            const color = avatarColor(emp.display_name || "?");
            return (
              <div key={emp.user_id} className="p-3 rounded-lg border hover:bg-muted/20 transition-colors">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs flex-shrink-0" style={{ background: color }}>
                      {getInitials(emp.display_name || "?")}
                    </div>
                    <div>
                      <p className="font-semibold">{emp.display_name || "Unknown"}</p>
                      <p className="text-xs text-muted-foreground">{emp.converted} converted / {emp.total} total</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="default" className="text-base px-3 py-1">{emp.total}</Badge>
                    <Button size="sm" variant="outline"
                      onClick={() => { onFilterByEmployee(emp.user_id); onClose(); }}
                      disabled={emp.total === 0}>View</Button>
                  </div>
                </div>
                {emp.total > 0 && (
                  <>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {emp.stageBreakdown.filter(s => s.count > 0).map(s => (
                        <span key={s.value} className="text-[11px] px-2 py-0.5 rounded border font-medium" style={{ color: s.color, background: s.bg, borderColor: `${s.color}30` }}>
                          {s.label}: {s.count}
                        </span>
                      ))}
                    </div>
                    <Progress value={(emp.converted / emp.total) * 100} className="h-1 mt-2" />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

async function downloadExcelTemplate() {
  const XLSX = await import("xlsx");
  const template = [
    {
      "Name": "John Doe",
      "Email": "john@example.com",
      "Phone": "9876543210",
      "Company": "ABC Corp",
      "Source": "Website",
      "Value": 5000000,
      "Lead Type": "Herbal & Ayurvedic",
      "Address": "Mumbai, India",
      "CX Comment": "Interested in products",
      "Budget": "₹5l+",
      "Remark": "Call after 2 PM",
      "Temperature": "Hot"
    }
  ];
  
  const ws = XLSX.utils.json_to_sheet(template);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Lead Template");
  XLSX.writeFile(wb, "lead_import_template.xlsx");
  toast.success("Template downloaded! Fill it with your data and re-upload.");
}
