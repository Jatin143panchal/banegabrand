import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { useLocation, useSearchParams, useNavigate } from "react-router-dom";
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
import {
  type DbLead,
  type LeadStatus,
  DEFAULT_LEAD_STAGE,
  LEAD_STAGES,
  LEAD_TEMPERATURE,
  LEAD_STATUSES,
  SUB_STAGES,
  FOLLOWUP_BUCKETS,
  LEAD_TYPES,
  BUDGETS,
  getSubStagesForStage,
  formatStageLabel,
  getStageConfig,
  getTemperatureConfig,
  getFollowupBucketConfig,
  parseSafeDate,
  safeFormatDate,
  getFollowupBucket,
  formatCurrency,
  getInitials,
  avatarColor,
  getLeadScore,
} from "@/lib/leadConstants";
import { findDuplicateLeads, partitionImportDuplicates } from "@/lib/leadDedupe";
import { automationService } from "@/services/automation";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { LeadKanbanBoard } from "@/components/LeadKanbanBoard";
import { RoundRobinAssignDialog } from "@/components/RoundRobinAssignDialog";
import { DayWiseAssignmentsTab } from "@/components/DayWiseAssignmentsTab";
import { WhatsAppTemplateMenu } from "@/components/WhatsAppTemplateMenu";
import { LeadAssignmentReview, type AssignmentRequest } from "@/components/LeadAssignmentReview";
import { useConfirm } from "@/components/ConfirmDialog";
import { checkLeadRecipient, crmToday, dueFollowup } from "@/lib/followups";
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
  Download, X, UserCheck, CheckSquare, Users, Phone,
  Calendar, Flag, XCircle,
  Flame, Snowflake, Sun, ChevronLeft, ChevronRight,
  AlertTriangle, CheckCircle2, ShieldCheck,
  PhoneCall, Layers, SlidersHorizontal, ChevronDown, ChevronUp, RotateCcw,
  Shuffle, Copy, ArrowUpDown, CalendarDays,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { isToday, subDays } from "date-fns";
import { toast } from "sonner";

export { parseSafeDate, safeFormatDate };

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
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: canAssign, isLoading: rolesLoading } = useCanAssignTasks();
  const { data: profiles = [] } = useAllProfiles();
  const logActivity = useLeadActivityLogger();
  const confirmAction = useConfirm();
  
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["global_leads_cache", user?.id, canAssign], [user?.id, canAssign]);
  
  const syncKey = useMemo(() => ["leads-last-full-sync", user?.id, canAssign], [user?.id, canAssign]);
  const storageCacheKey = user?.id && !rolesLoading
    ? `banega_leads_cache_${user.id}_${canAssign ? "team" : "assigned"}`
    : null;

  const [leads, _setLeads] = useState<DbLead[]>(() => {
    if (!rolesLoading) {
      const memory = queryClient.getQueryData<DbLead[]>(queryKey);
      if (memory) return memory;
      if (typeof window !== "undefined" && storageCacheKey) {
        try {
          const stored = localStorage.getItem(storageCacheKey);
          if (stored) {
            const rows = JSON.parse(stored);
            if (Array.isArray(rows)) return rows;
          }
        } catch { /* Fetch fresh data if storage is unavailable. */ }
      }
    }
    return [];
  });
  
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  
  const setLeads = _setLeads;

  useEffect(() => {
    if (rolesLoading || !user?.id || leadsRef.current.length > 0) return;
    const memory = queryClient.getQueryData<DbLead[]>(queryKey);
    if (memory && memory.length > 0) {
      setLeads(memory);
      return;
    }
    if (typeof window !== "undefined" && storageCacheKey) {
      try {
        const stored = localStorage.getItem(storageCacheKey);
        if (stored) {
          const rows = JSON.parse(stored);
          if (Array.isArray(rows) && rows.length > 0) setLeads(rows);
        }
      } catch { /* Fetch fresh data if storage is unavailable. */ }
    }
  }, [rolesLoading, user?.id, queryClient, queryKey, storageCacheKey, setLeads]);

  useEffect(() => {
    if (rolesLoading || !user?.id) return;
    queryClient.setQueryData(queryKey, leads);
    if (!storageCacheKey) return;
    const cacheLimit = canAssign ? 50 : 250;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(storageCacheKey, JSON.stringify(leads.slice(0, cacheLimit)));
      } catch { /* Storage can be unavailable in private browsing. */ }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [leads, queryClient, queryKey, user?.id, canAssign, rolesLoading, storageCacheKey]);

  const [syncState, setSyncState] = useState<"loading" | "ready" | "error">(() =>
    !rolesLoading && queryClient.getQueryData(queryKey) && Date.now() - (queryClient.getQueryData<number>(syncKey) ?? 0) < 30_000 ? "ready" : "loading");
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
  const realtimeConnected = useRef(false);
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
      const BATCH_SIZE = 500;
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

      // Only stop after the first page when totalCount confirms everything arrived (or totalCount is unavailable and fewer than firstPageSize rows returned).
      const allLoadedOnFirst = typeof totalCount === "number"
        ? firstRows.length === 0 || firstRows.length >= totalCount
        : firstRows.length < firstPageSize;
      if (allLoadedOnFirst) {
        const rows = mergeLeadChanges(dedupeLeads(firstRows), changesDuringFetch.current);
        setLeads(rows);
        queryClient.setQueryData(syncKey, Date.now());
        setSyncState("ready");
        return rows;
      }

      // ⚡ STEP 2: Concurrently fetch ALL remaining leads without skipping rows even if server max-rows < BATCH_SIZE
      const allRows: DbLead[] = [...firstRows];
      let currentOffset = firstRows.length;
      const PARALLEL_WAVE_SIZE = 4;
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
          return { from, rows: (data as DbLead[]) || [] };
        });

        const waveResults = await Promise.all(wavePromises);
        if (request !== activeFetch.current) return [];

        let hitServerCapMidWave = false;
        let lastContiguousEnd = currentOffset;

        for (let i = 0; i < waveResults.length; i++) {
          const { from, rows: batch } = waveResults[i];
          if (from !== lastContiguousEnd) {
            // Earlier batch returned fewer rows than requested, leaving a gap; stop accepting later wave slices and resume sequentially from lastContiguousEnd.
            hitServerCapMidWave = true;
            break;
          }
          if (batch.length > 0) {
            allRows.push(...batch);
            lastContiguousEnd += batch.length;
          }
          if (batch.length < BATCH_SIZE) {
            if (typeof totalCount === "number" && lastContiguousEnd < totalCount && batch.length > 0) {
              hitServerCapMidWave = true;
            } else {
              hasMore = false;
            }
            break;
          }
        }

        currentOffset = lastContiguousEnd;
        if (typeof totalCount === "number" && currentOffset >= totalCount) {
          hasMore = false;
        }

        // Sequential gap-free fallback if server max-rows < BATCH_SIZE
        while (hasMore && hitServerCapMidWave) {
          let q = supabase
            .from("leads")
            .select("*")
            .order("created_at", { ascending: false }).order("id")
            .range(currentOffset, currentOffset + BATCH_SIZE - 1);
          if (!isAdmin && userRef.current?.id) {
            q = q.eq("assigned_to", userRef.current.id);
          }
          const { data, error } = await q.abortSignal(controller.signal);
          if (error) throw error;
          if (request !== activeFetch.current) return [];
          const seqRows = (data as DbLead[]) || [];
          if (seqRows.length === 0) {
            hasMore = false;
            break;
          }
          allRows.push(...seqRows);
          currentOffset += seqRows.length;
          if (typeof totalCount === "number" && currentOffset >= totalCount) {
            hasMore = false;
          }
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
        fetchController.current = null;
        changesDuringFetch.current = null;
        setIsLoading(false);
      }
    }
  }, [queryClient, queryKey, setLeads, syncKey]);

  useEffect(() => {
    if (!user?.id || rolesLoading) return;
    const refreshIfStale = (maxAge: number) => {
      if (document.hidden || fetchController.current) return;
      const completed = queryClient.getQueryData<number>(syncKey) ?? 0;
      if (!queryClient.getQueryData(queryKey) || Date.now() - completed >= maxAge) {
        void fetchLeads(leadsRef.current.length > 0);
      }
    };
    const onVisible = () => refreshIfStale(30_000);
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    const pollId = window.setInterval(() => refreshIfStale(realtimeConnected.current ? 300_000 : 30_000), 30_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(pollId);
      activeFetch.current = activeFetch.current + 1;
      fetchController.current?.abort();
      fetchController.current = null;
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
        if (cancelled) return;
        realtimeConnected.current = status === "SUBSCRIBED";
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Leads realtime connection issue:", status);
        }
      });

    return () => {
      cancelled = true;
      realtimeConnected.current = false;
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
  const [skipImportDuplicates, setSkipImportDuplicates] = useState(true);
  const [roundRobinOpen, setRoundRobinOpen] = useState(false);
  const [roundRobinLeadIds, setRoundRobinLeadIds] = useState<string[]>([]);
  const [smartQueue, setSmartQueue] = useState<"all" | "due_now" | "untouched_48h" | "unassigned" | "hot">("all");
  const [sortBy, setSortBy] = useState<"created_desc" | "followup_asc" | "score_desc" | "value_desc">("created_desc");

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

  const triggerConversionAutomation = useCallback(async (leadId: string) => {
    try {
      const snapshot = leadsRef.current.find(l => l.id === leadId);
      const project = await automationService.handleLeadConversion(leadId, snapshot);
      if (project) {
        void queryClient.invalidateQueries({ queryKey: ["projects"] });
        toast.success(`Project "${project.name}" ready`, {
          action: {
            label: "Open Project",
            onClick: () => navigate(`/projects/${project.id}`),
          },
        });
      }
    } catch {
      // Non-blocking: lead conversion already persisted.
    }
  }, [navigate, queryClient]);

  const patchLead = useCallback(async (id: string, patch: Partial<DbLead>, toastMessage?: string): Promise<boolean> => {
    const previous = leadsRef.current.find(l => l.id === id);
    setLeads(prev => prev.map(l => (l.id === id ? { ...l, ...patch } : l)));
    setDetailLead(prev => (prev && prev.id === id ? { ...prev, ...patch } : prev));
    try {
      const { error } = await supabase
        .from("leads")
        .update(patch as TablesUpdate<"leads">)
        .eq("id", id);
      if (error) throw error;
      window.dispatchEvent(new CustomEvent("crm:leads-updated"));
      invalidateDashboardCounts();
      if (toastMessage) toast.success(toastMessage);
      return true;
    } catch (error: unknown) {
      if (previous) {
        setLeads(prev => prev.map(l => (l.id === id ? previous : l)));
        setDetailLead(prev => (prev && prev.id === id ? previous : prev));
      }
      toast.error(errorMessage(error, "Failed to update lead"));
      return false;
    }
  }, [invalidateDashboardCounts, setLeads]);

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
      if (stage === "converted" && existingLead?.stage !== "converted") {
        void triggerConversionAutomation(id);
      }
    } catch (error: unknown) {
      console.error("Stage update error:", error);
      toast.error(errorMessage(error, "Failed to update stage"));
      await fetchLeads(true);
    }
  }, [leads, detailLead, logActivity, fetchLeads, invalidateDashboardCounts, setLeads, triggerConversionAutomation]);

  const openLeadDetail = useCallback((lead: DbLead) => {
    setDetailLead(lead);
    logActivity(lead.id, "viewed", `Opened ${lead.name}`);
  }, [logActivity]);

  useEffect(() => {
    const state = location.state as { resetLeadView?: number } | null;
    if (!state?.resetLeadView) return;
    setSection("directory");
    setStatsFilter("all");
    setEmployeeFilter(null);
  }, [location.state]);

  useEffect(() => {
    const paramSection = searchParams.get("section") as LeadSection | null;
    const paramLeadId = searchParams.get("leadId");
    const paramAction = searchParams.get("action");
    const paramEmployee = searchParams.get("employee");
    if (!paramSection && !paramLeadId && !paramAction && !paramEmployee) return;

    if (paramSection && ["directory", "followups", "meetings_booked", "converted", "lost", "deleted", "overview", "assigned_report"].includes(paramSection)) {
      setSection(paramSection);
    }
    if (paramEmployee) {
      setEmployeeFilter(paramEmployee);
      setFilterAssignment("all");
      setSection("directory");
    }
    if (paramAction === "new") {
      setDialogOpen(true);
    }
    if (paramLeadId) {
      const target = leads.find(l => l.id === paramLeadId);
      if (target) {
        setDetailLead(target);
      } else if (syncState !== "ready") {
        return;
      }
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, leads, syncState]);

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
        if (stage === "converted") {
          void triggerConversionAutomation(id);
        }
      });
    } catch (error: unknown) {
      console.error("Bulk stage change error:", error);
      toast.error(errorMessage(error, "Failed to update stages"));
      await fetchLeads(true);
    }
  }, [selectedIds, logActivity, fetchLeads, invalidateDashboardCounts, setLeads, triggerConversionAutomation]);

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

  const matchingLeads = useMemo(() => {
    const presetFn = filterPresetOptions[filterPreset as keyof typeof filterPresetOptions] || (() => true);
    const searchLower = search.trim().toLowerCase();
    const fromTime = dateFrom ? (parseSafeDate(dateFrom + "T00:00:00")?.getTime() ?? null) : null;
    const toTime = dateTo ? (parseSafeDate(dateTo + "T23:59:59.999")?.getTime() ?? parseSafeDate(dateTo)?.getTime() ?? null) : null;
    
    return leads.filter(l => {
      if (!canAssign && (!user?.id || l.assigned_to !== user.id)) return false;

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
        if (createdTime === null) return false;
        if (fromTime !== null && createdTime < fromTime) return false;
        if (toTime !== null && createdTime > toTime) return false;
      }

      return presetFn(l);
    });
  }, [leads, canAssign, search, filterStatus, filterStage, filterAssignment,
      filterLeadType, filterBudget, filterTemperature, dateFrom, dateTo, 
      filterPreset, employeeFilter, user?.id, filterPresetOptions]);

  const dashboardLeads = useMemo(() => {
    const filtered = matchingLeads.filter(lead => matchesLeadSection(lead, section));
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
        base = filtered.filter(isConvertedLead);
        break;
      case "all":
      default:
        base = filtered;
        break;
    }

    if (section === "directory" && !showAllLeads && effectiveStatsFilter === "all") {
      base = base.filter(l => {
        const d = parseSafeDate(l.created_at);
        const isTodayLead = d ? isToday(d) : false;
        const bucket = getFollowupBucket(l.next_call_date);
        const isActiveFollowup =
          !!bucket && l.stage !== "converted" && l.stage !== "lost" && l.status !== "converted" && l.status !== "lost";
        return isTodayLead || isActiveFollowup;
      });
    }

    if (section === "directory" && smartQueue !== "all") {
      const todayStr = crmToday();
      const cutoff48h = Date.now() - 48 * 3600 * 1000;
      base = base.filter(l => {
        if (smartQueue === "due_now") return dueFollowup(l, todayStr);
        if (smartQueue === "unassigned") return !l.assigned_to && !isConvertedLead(l) && !isLostLead(l);
        if (smartQueue === "hot") return l.temperature === "hot" && !isConvertedLead(l) && !isLostLead(l);
        if (smartQueue === "untouched_48h") {
          const created = parseSafeDate(l.created_at)?.getTime() ?? 0;
          return (l.stage === "new" || !l.stage) && created > 0 && created < cutoff48h && !isConvertedLead(l) && !isLostLead(l);
        }
        return true;
      });
    }

    if (sortBy === "created_desc") return base;

    const sorted = [...base];
    if (sortBy === "followup_asc") {
      sorted.sort((a, b) => (a.next_call_date || "9999-12-31").localeCompare(b.next_call_date || "9999-12-31"));
    } else if (sortBy === "score_desc") {
      sorted.sort((a, b) => getLeadScore(b) - getLeadScore(a));
    } else if (sortBy === "value_desc") {
      sorted.sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
    }
    return sorted;
  }, [matchingLeads, section, statsFilter, showAllLeads, smartQueue, sortBy]);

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

  const handleRoundRobinDistribute = useCallback(async (assignments: Map<string, string[]>) => {
    const assignDate = new Date().toISOString();
    let assignedTotal = 0;
    for (const [recipientId, ids] of assignments.entries()) {
      if (ids.length === 0) continue;
      const { error } = await supabase
        .from("leads")
        .update({
          assigned_to: recipientId,
          assign_date: assignDate,
          in_shared_pool: false,
          claimed_from_pool: false,
        })
        .in("id", ids);
      if (error) {
        toast.error(errorMessage(error, "Failed to distribute some leads"));
        break;
      }
      assignedTotal += ids.length;
    }
    if (assignedTotal > 0) {
      setSelectedIds(new Set());
      queryClient.removeQueries({ queryKey: ["leads-last-full-sync"] });
      await fetchLeads(true);
      invalidateDashboardCounts();
      void queryClient.invalidateQueries({ queryKey: ["employee-directory"] });
      void queryClient.invalidateQueries({ queryKey: ["my-day"] });
      toast.success(`${assignedTotal} lead${assignedTotal === 1 ? "" : "s"} distributed evenly`);
    }
  }, [fetchLeads, invalidateDashboardCounts, queryClient]);

  const importPartition = useMemo(
    () => partitionImportDuplicates(leads, uploadPreview),
    [leads, uploadPreview],
  );

  const addLeadDuplicates = useMemo(() => {
    if (!dialogOpen) return [];
    return findDuplicateLeads(leads, { phone: form.phone, email: form.email });
  }, [dialogOpen, leads, form.phone, form.email]);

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
          const address = row.Address || row.address || "";
          const city = row.City || row.city || "";
          const includesCity = address.split(/[,\n]/).some(part => part.trim().toLowerCase() === city.toLowerCase());
          return {
            name:       row.Name || row.name || row["Full Name"] || row["Lead Name"] || "",
            email:      row.Email || row.email || row["Email Address"] || "",
            phone:      String(row.Number || row.Phone || row.phone || row["Mobile"] || row["Phone Number"] || ""),
            company:    row.Company || row.company || row["Company Name"] || row["Organization"] || "",
            source:     row.Source || row.source || row["Lead Source"] || "Excel Import",
            value:      Number(row.Value || row.value || row["Deal Value"] || 0),
            lead_type:  row["Lead Type"] || row["Lead type"] || row.lead_type || "",
            address:    [address, includesCity ? "" : city].filter(Boolean).join(", "),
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
    const sourceRows = skipImportDuplicates ? importPartition.uniqueRows : uploadPreview;
    if (!user?.id || sourceRows.length === 0) return;
    setUploading(true);
    let success = 0;
    let skipped = 0;

    const toInsert: TablesInsert<"leads">[] = [];

    for (const lead of sourceRows) {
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
  }, [user?.id, uploadPreview, skipImportDuplicates, importPartition.uniqueRows, fetchLeads, invalidateDashboardCounts]);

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
      if (updated.stage === "converted" && previous?.stage !== "converted") {
        void triggerConversionAutomation(updated.id);
      }
    } catch (error: unknown) {
      if (previous) {
        setLeads(prev => prev.map(l => (l.id === previous.id ? previous : l)));
      }
      console.error("Update error:", error);
      toast.error(errorMessage(error, "Failed to update lead"));
    }
  }, [editLead, leads, detailLead, logActivity, setLeads, invalidateDashboardCounts, triggerConversionAutomation]);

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

  const stats = useMemo(() => {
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

    for (const l of matchingLeads) {
      if (isDeletedLead(l)) continue;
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

    return { totalLeads, totalValue, convertedCount, lostCount, hotCount, warmCount, coldCount, todayCount, followupCount };
  }, [matchingLeads]);

  // Pre-computed employee lead counts (single pass)
  const employeeLeadStats = useMemo(() => {
    const assignedCounts = new Map<string, number>();
    const convertedCounts = new Map<string, number>();
    const pendingCounts = new Map<string, number>();
    let assignedTotal = 0;
    let unassignedTotal = 0;

    for (const l of matchingLeads) {
      if (isDeletedLead(l)) continue;
      if (l.assigned_to) {
        assignedTotal++;
        if (dueFollowup(l, crmToday())) pendingCounts.set(l.assigned_to, (pendingCounts.get(l.assigned_to) ?? 0) + 1);
        assignedCounts.set(l.assigned_to, (assignedCounts.get(l.assigned_to) || 0) + 1);
        if (isConvertedLead(l)) {
          convertedCounts.set(l.assigned_to, (convertedCounts.get(l.assigned_to) || 0) + 1);
        }
      } else {
        unassignedTotal++;
      }
    }

    return { assignedCounts, convertedCounts, pendingCounts, assignedTotal, unassignedTotal };
  }, [matchingLeads]);

  // Pre-computed stage counts
  const stageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of matchingLeads) {
      if (isDeletedLead(l)) continue;
      const stage = l.stage || "";
      counts.set(stage, (counts.get(stage) || 0) + 1);
    }
    return counts;
  }, [matchingLeads]);

  const tabCounts = useMemo(() => {
    let meetingsBooked = 0;
    let converted = 0;
    let lost = 0;
    let deleted = 0;
    for (const l of matchingLeads) {
      if (isDeletedLead(l)) {
        deleted++;
        continue;
      }
      if (isMeetingBookedLead(l)) meetingsBooked++;
      if (isConvertedLead(l)) converted++;
      if (isLostLead(l)) lost++;
    }
    return { meetingsBooked, converted, lost, deleted };
  }, [matchingLeads]);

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
  const sectionTitles: Record<Exclude<LeadSection, "followups" | "overview" | "assigned_report">, string> = {
    directory: "Total Leads",
    meetings_booked: "Meetings Booked",
    converted: "Converted Leads",
    lost: "Lost Leads",
    deleted: "Deleted Leads",
  };
  const sectionEmptyMessages: Record<Exclude<LeadSection, "followups" | "overview" | "assigned_report">, string> = {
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
      {canAssign && (
        <RoundRobinAssignDialog
          open={roundRobinOpen}
          leadIds={roundRobinLeadIds}
          profiles={typedProfiles}
          pendingDueCounts={employeeLeadStats.pendingCounts}
          assignedCounts={employeeLeadStats.assignedCounts}
          onClose={() => setRoundRobinOpen(false)}
          onDistribute={handleRoundRobinDistribute}
        />
      )}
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
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium flex items-center gap-2">
                          <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                          {uploadPreview.length} leads found in file
                        </p>
                        {importPartition.duplicateRows.length > 0 && (
                          <Badge variant="outline" className="text-xs border-amber-300 bg-amber-50 text-amber-800">
                            {importPartition.duplicateRows.length} duplicate{importPartition.duplicateRows.length === 1 ? "" : "s"} detected
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {importPartition.duplicateRows.length > 0 && (
                          <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                            <Checkbox
                              checked={skipImportDuplicates}
                              onCheckedChange={(v) => setSkipImportDuplicates(!!v)}
                            />
                            <span>Skip duplicates</span>
                          </label>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => { setUploadPreview([]); if (fileRef.current) fileRef.current.value = ""; }}><X className="h-4 w-4" /></Button>
                      </div>
                    </div>
                    <div className="max-h-60 overflow-auto rounded border">
                      <Table>
                        <TableHeader>
                          <TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead><TableHead>Company</TableHead><TableHead>City / Address</TableHead><TableHead>Temperature</TableHead></TableRow>
                        </TableHeader>
                        <TableBody>
                          {uploadPreview.slice(0, 10).map((r, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-sm">{r.name}</TableCell>
                              <TableCell className="text-sm">{r.email}</TableCell>
                              <TableCell className="text-sm">{r.phone}</TableCell>
                              <TableCell className="text-sm">{r.company}</TableCell>
                              <TableCell className="text-sm">{r.address || "-"}</TableCell>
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
                {uploadPreview.length > 0 && (() => {
                  const targetCount = skipImportDuplicates ? importPartition.uniqueRows.length : uploadPreview.length;
                  return (
                    <Button onClick={handleBulkImport} disabled={uploading || targetCount === 0}>
                      {uploading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Importing...</> : `Import ${targetCount} Leads`}
                    </Button>
                  );
                })()}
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
              {addLeadDuplicates.length > 0 && (
                <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
                  <span>
                    Possible duplicate: <strong>{addLeadDuplicates[0].name}</strong>
                    {addLeadDuplicates[0].phone ? ` (${addLeadDuplicates[0].phone})` : ""} already exists.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs bg-white"
                    onClick={() => {
                      setDialogOpen(false);
                      openLeadDetail(addLeadDuplicates[0]);
                    }}
                  >
                    Open Existing
                  </Button>
                </div>
              )}
              <div className="grid gap-4 py-4 sm:grid-cols-2">
                {[
                  { label: "Name *",    key: "name"    },
                  { label: "Email *",   key: "email"   },
                  { label: "Number",    key: "phone"   },
                  { label: "Company",   key: "company" },
                  { label: "City / Address",   key: "address" },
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
          ...(canAssign ? ([["assigned_report", "Day-Wise Assigned", CalendarDays, null]] as const) : []),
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

      <LeadKanbanBoard
        leads={matchingLeads.filter(l => !isDeletedLead(l))}
        getProfileName={getProfileName}
        onOpenLead={openLeadDetail}
        onStageChange={async (leadId, nextStage) => {
          await handleUpdateStageFromDetail(leadId, nextStage, "");
        }}
        onLogCall={(leadId, phone) => logActivity(leadId, "called", phone)}
      />

      </>}
      {section === "followups" && <FollowUpSection leads={matchingLeads.filter(l => !isDeletedLead(l))} onOpenLead={openLeadDetail} />}

      {section === "assigned_report" && canAssign && (
        <DayWiseAssignmentsTab
          leads={leads}
          profiles={typedProfiles}
          getProfileName={getProfileName}
          onOpenLead={openLeadDetail}
          onFilterEmployeeLeads={(userId) => focusEmployee(userId)}
        />
      )}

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
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="w-[155px] h-9 text-xs" aria-label="Sort leads">
                <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="created_desc">Newest First</SelectItem>
                <SelectItem value="followup_asc">Follow-up Earliest</SelectItem>
                <SelectItem value="score_desc">Highest Score</SelectItem>
                <SelectItem value="value_desc">Highest Value</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {section === "directory" && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {([
                ["all", "All Queue"],
                ["due_now", "⏰ Due Now"],
                ["untouched_48h", "⚡ Untouched > 48h"],
                ...(canAssign ? [["unassigned", "❓ Unassigned"]] : []),
                ["hot", "🔥 Hot Active"],
              ] as const).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={smartQueue === key ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setSmartQueue(key as typeof smartQueue)}
                >
                  {label}
                </Button>
              ))}
              {canAssign && employeeLeadStats.unassignedTotal > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs ml-auto"
                  onClick={() => {
                    const unassignedIds = matchingLeads
                      .filter(l => !isDeletedLead(l) && !l.assigned_to)
                      .map(l => l.id);
                    setRoundRobinLeadIds(unassignedIds);
                    setRoundRobinOpen(true);
                  }}
                >
                  <Shuffle className="mr-1 h-3 w-3" />
                  Auto-Distribute Unassigned ({employeeLeadStats.unassignedTotal})
                </Button>
              )}
            </div>
          )}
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
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setRoundRobinLeadIds(Array.from(selectedIds));
                      setRoundRobinOpen(true);
                    }}
                  >
                    <Shuffle className="mr-1 h-4 w-4" />Round-Robin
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
                  <>{sectionTitles[section as Exclude<LeadSection, "followups" | "overview" | "assigned_report">]}: <span className="text-primary">{dashboardLeads.length}</span></>
                ) : showAllLeads ? (
                  <>Total Leads: <span className="text-primary">{dashboardLeads.length}</span></>
                ) : (
                  <>Showing <span style={{ color: "#f97316" }}>Today's + Follow-up</span> leads: <span className="text-primary">{dashboardLeads.length}</span></>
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
                {syncState === "ready" && sectionEmptyMessages[section as Exclude<LeadSection, "followups" | "overview" | "assigned_report">]}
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
                          <TableCell><div className="flex items-center gap-1.5"><Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => openLeadDetail(lead)} title="View Details" aria-label={`View ${lead.name}`}><Eye className="h-3.5 w-3.5" /></Button><button className="lead-contact" onClick={() => openLeadDetail(lead)}><span className="lead-initials" aria-hidden="true">{getInitials(lead.name)}</span><span><strong>{lead.name}</strong>{lead.company && <small>{lead.company}</small>}
                            {lead.address && <small className="max-w-64 truncate" title={lead.address}>{lead.address}</small>}
                          </span></button></div></TableCell>
                          {detailed && <TableCell className="text-sm text-foreground">{lead.company || "-"}</TableCell>}
                          <TableCell>{lead.phone ? <a href={`tel:${lead.phone}`} onClick={() => logActivity(lead.id, "called", lead.phone || undefined)} className="text-sm text-primary hover:underline">{lead.phone}</a> : <span className="text-sm text-muted-foreground">-</span>}</TableCell>
                          {detailed && <TableCell className="hidden lg:table-cell">{lead.email ? <a href={`mailto:${lead.email}`} className="text-xs text-muted-foreground hover:underline">{lead.email}</a> : <span className="text-xs text-muted-foreground">-</span>}</TableCell>}
                          <TableCell>
                            {section === "deleted" ? (
                              <StagePill stage={lead.stage} subStage={lead.sub_stage} />
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                <Select
                                  value={lead.stage || "new"}
                                  onValueChange={(v) => void handleUpdateStageFromDetail(lead.id, v, "")}
                                >
                                  <SelectTrigger
                                    className="h-7 w-[112px] text-xs px-2 font-medium"
                                    aria-label={`Stage for ${lead.name}`}
                                  >
                                    <SelectValue>{formatStageLabel(lead.stage || "new")}</SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {LEAD_STAGES.map(s => (
                                      <SelectItem key={s.value} value={s.value} className="text-xs">
                                        {s.icon} {s.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                {lead.sub_stage && (
                                  <span className="text-[10px] text-muted-foreground pl-1">{formatStageLabel(lead.sub_stage)}</span>
                                )}
                                {section === "lost" && lead.lost_reason && (
                                  <p className="text-[11px] text-red-600 mt-0.5">{formatStageLabel(lead.lost_reason)}</p>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {section === "deleted" ? (
                              <TemperatureBadge temperature={lead.temperature} />
                            ) : (
                              <Select
                                value={lead.temperature || "warm"}
                                onValueChange={(v) => void handleTemperatureUpdate(lead.id, v)}
                              >
                                <SelectTrigger
                                  className="h-7 w-[96px] text-xs px-2"
                                  aria-label={`Temperature for ${lead.name}`}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {LEAD_TEMPERATURE.map(t => (
                                    <SelectItem key={t.value} value={t.value} className="text-xs">
                                      {t.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          </TableCell>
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
                                {lead.phone && (
                                  <WhatsAppTemplateMenu
                                    phone={lead.phone}
                                    leadName={lead.name}
                                    company={lead.company}
                                    leadType={lead.lead_type}
                                    size="icon"
                                    onSend={(tplName) => logActivity(lead.id, "whatsapp", `Template: ${tplName}`)}
                                  />
                                )}
                                {lead.phone && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    title="Copy phone"
                                    aria-label={`Copy phone for ${lead.name}`}
                                    onClick={() => {
                                      void navigator.clipboard?.writeText(lead.phone || "");
                                      toast.success("Phone copied");
                                    }}
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </Button>
                                )}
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
        <EmployeeLeadCountModal leads={matchingLeads} profiles={typedProfiles} open={empModalOpen} onClose={() => setEmpModalOpen(false)} onFilterByEmployee={(userId) => { setEmployeeFilter(userId); setFilterAssignment("all"); setSection("directory"); }} />
      )}

      <LeadDetailDrawer
        lead={detailLead}
        leadsList={dashboardLeads}
        currentUserId={user?.id}
        getProfileName={getProfileName}
        onClose={() => setDetailLead(null)}
        onSelectLead={openLeadDetail}
        onEditLead={(lead) => setEditLead(lead)}
        onMarkLost={(lead) => setLostLeadDialog(lead)}
        onRestoreLead={handleRestoreLead}
        onUpdateStage={handleUpdateStageFromDetail}
        onUpdateTemperature={handleTemperatureUpdate}
        onPatchLead={patchLead}
        onLogActivity={logActivity}
      />

      <Dialog open={!!editLead} onOpenChange={() => setEditLead(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Lead</DialogTitle></DialogHeader>
          {editLead && (
            <div className="grid gap-4 py-4 sm:grid-cols-2">
              {[{ label: "Name", key: "name" }, { label: "Email", key: "email" }, { label: "Number", key: "phone" }, { label: "Company", key: "company" }, { label: "City / Address", key: "address" }].map(f => (<div key={f.key} className="grid gap-2"><Label>{f.label}</Label><Input value={editLead[f.key as "name" | "email" | "phone" | "company" | "address"] || ""} onChange={e => setEditLead({ ...editLead, [f.key]: e.target.value } as DbLead)} /></div>))}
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
