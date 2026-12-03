import { useEffect, useState } from "react";
import { addDays, format } from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit,
  Flag,
  Mail,
  Phone,
  PhoneMissed,
  PhoneOff,
  RotateCcw,
  CalendarPlus,
  Flame,
  CalendarCheck,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import LeadCommentsPanel from "@/components/LeadCommentsPanel";
import { WhatsAppTemplateMenu } from "@/components/WhatsAppTemplateMenu";
import { isDeletedLead } from "@/lib/leadViews";
import { crmToday, dueFollowup } from "@/lib/followups";
import { parseCallTimeFromText, upsertCallTimeInRemark } from "@/lib/callScheduler";
import {
  avatarColor,
  formatCurrency,
  formatStageLabel,
  getInitials,
  getLeadScore,
  getSubStagesForStage,
  getTemperatureConfig,
  LEAD_STAGES,
  LEAD_TEMPERATURE,
  safeFormatDate,
  type DbLead,
} from "@/lib/leadConstants";
import { toast } from "sonner";

interface LeadDetailDrawerProps {
  lead: DbLead | null;
  leadsList: DbLead[];
  currentUserId?: string | null;
  getProfileName: (userId: string | null) => string;
  onClose: () => void;
  onSelectLead: (lead: DbLead) => void;
  onEditLead: (lead: DbLead) => void;
  onMarkLost: (lead: DbLead) => void;
  onRestoreLead: (id: string) => void;
  onUpdateStage: (id: string, stage: string, subStage: string) => Promise<void>;
  onUpdateTemperature: (id: string, temperature: string) => Promise<void>;
  onPatchLead: (id: string, patch: Partial<DbLead>, toastMessage?: string) => Promise<boolean>;
  onLogActivity: (leadId: string, action: string, details?: string) => void;
}

export function LeadDetailDrawer({
  lead,
  leadsList,
  currentUserId,
  getProfileName,
  onClose,
  onSelectLead,
  onEditLead,
  onMarkLost,
  onRestoreLead,
  onUpdateStage,
  onUpdateTemperature,
  onPatchLead,
  onLogActivity,
}: LeadDetailDrawerProps) {
  const [busyChip, setBusyChip] = useState<string | null>(null);

  const currentIndex = lead ? leadsList.findIndex((item) => item.id === lead.id) : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < leadsList.length - 1;

  useEffect(() => {
    if (!lead) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === "j" && hasNext) {
        e.preventDefault();
        onSelectLead(leadsList[currentIndex + 1]);
      } else if (e.key.toLowerCase() === "k" && hasPrev) {
        e.preventDefault();
        onSelectLead(leadsList[currentIndex - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lead, hasNext, hasPrev, currentIndex, leadsList, onSelectLead]);

  const applyQuickSchedule = async (offsetDays: number, label: string) => {
    if (!lead) return;
    const dateStr = format(addDays(new Date(), offsetDays), "yyyy-MM-dd");
    setBusyChip(label);
    const ok = await onPatchLead(lead.id, { next_call_date: dateStr }, `Follow-up set for ${label} (${dateStr})`);
    setBusyChip(null);
    if (ok) onLogActivity(lead.id, "updated", `Follow-up scheduled for ${dateStr}`);
  };

  const applyQuickDisposition = async (
    key: string,
    patch: Partial<DbLead>,
    toastLabel: string,
    activityNote: string,
  ) => {
    if (!lead) return;
    setBusyChip(key);
    const ok = await onPatchLead(lead.id, patch, toastLabel);
    setBusyChip(null);
    if (ok) onLogActivity(lead.id, "called", activityNote);
  };

  const tomorrowStr = format(addDays(new Date(), 1), "yyyy-MM-dd");
  const score = lead ? getLeadScore(lead) : 0;
  const scoreColor = score >= 70 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";
  const tempCfg = lead ? getTemperatureConfig(lead.temperature) : null;

  return (
    <Sheet open={!!lead} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto p-5 sm:p-6">
        {lead && (
          <div className="space-y-4">
            <SheetHeader className="pr-8">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={!hasPrev}
                    onClick={() => hasPrev && onSelectLead(leadsList[currentIndex - 1])}
                    title="Previous lead (K)"
                    aria-label="Previous lead"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={!hasNext}
                    onClick={() => hasNext && onSelectLead(leadsList[currentIndex + 1])}
                    title="Next lead (J)"
                    aria-label="Next lead"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  {currentIndex >= 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums ml-1">
                      {currentIndex + 1} / {leadsList.length} (J/K)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {tempCfg && (
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border"
                      style={{ color: tempCfg.color, background: tempCfg.bg, borderColor: `${tempCfg.color}30` }}
                    >
                      {tempCfg.label}
                    </span>
                  )}
                  <div
                    className="w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-semibold"
                    style={{ borderColor: scoreColor, color: scoreColor }}
                    title="Lead Score"
                  >
                    {score}
                  </div>
                </div>
              </div>
              <SheetTitle className="flex items-center justify-between gap-2 pt-2 text-left">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0"
                    style={{ background: avatarColor(lead.name) }}
                  >
                    {getInitials(lead.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-base truncate">{lead.name}</div>
                    {lead.company && <p className="text-xs font-normal text-muted-foreground truncate">{lead.company}</p>}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0"
                  onClick={() => onEditLead(lead)}
                >
                  <Edit className="mr-1 h-3.5 w-3.5" />
                  Edit
                </Button>
              </SheetTitle>
            </SheetHeader>

            <Progress value={score} className="h-1.5" />

            {/* Primary Communication Bar */}
            <div className="flex flex-wrap gap-2">
              {lead.phone && (
                <Button size="sm" variant="default" asChild>
                  <a
                    href={`tel:${lead.phone}`}
                    onClick={() => onLogActivity(lead.id, "called", lead.phone || undefined)}
                  >
                    <Phone className="mr-1.5 h-3.5 w-3.5" />
                    Call {lead.phone}
                  </a>
                </Button>
              )}
              {lead.phone && (
                <WhatsAppTemplateMenu
                  phone={lead.phone}
                  leadName={lead.name}
                  company={lead.company}
                  leadType={lead.lead_type}
                  onSend={(tplName) => onLogActivity(lead.id, "whatsapp", `Template: ${tplName}`)}
                />
              )}
              {lead.phone && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard?.writeText(lead.phone || "");
                    toast.success("Phone copied");
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" />
                  Copy
                </Button>
              )}
              {lead.email && (
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={`mailto:${lead.email}`}
                    onClick={() => onLogActivity(lead.id, "emailed", lead.email || undefined)}
                  >
                    <Mail className="mr-1 h-3.5 w-3.5" />
                    Email
                  </a>
                </Button>
              )}
            </div>

            {/* 1-Click Call Disposition Chips */}
            {!isDeletedLead(lead) && lead.stage !== "converted" && lead.stage !== "lost" && (
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  1-Click Call Actions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!busyChip}
                    onClick={() => {
                      const nextRing =
                        lead.sub_stage === "ringing_1st"
                          ? "ringing_2nd"
                          : lead.sub_stage === "ringing_2nd"
                            ? "ringing_3rd"
                            : "ringing_1st";
                      void applyQuickDisposition(
                        "dnp",
                        { stage: "ringing", sub_stage: nextRing, status: "not_answered", next_call_date: tomorrowStr },
                        `Marked Did Not Pick (${formatStageLabel(nextRing)}) · Next call tomorrow`,
                        `Quick call outcome: Did Not Pick (${nextRing})`,
                      );
                    }}
                  >
                    <PhoneMissed className="mr-1 h-3 w-3 text-orange-600" />
                    Did Not Pick
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!busyChip}
                    onClick={() =>
                      void applyQuickDisposition(
                        "switchoff",
                        { stage: "ringing", sub_stage: "ringing_1st", status: "not_answered", next_call_date: tomorrowStr },
                        "Marked Switch Off / Busy · Next call tomorrow",
                        "Quick call outcome: Switch Off / Busy",
                      )
                    }
                  >
                    <PhoneOff className="mr-1 h-3 w-3 text-slate-600" />
                    Switch Off
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!busyChip}
                    onClick={() =>
                      void applyQuickDisposition(
                        "callback",
                        { stage: "callback", sub_stage: "callback_scheduled", status: "answered", next_call_date: tomorrowStr },
                        "Callback Scheduled for tomorrow",
                        "Quick call outcome: Callback Scheduled",
                      )
                    }
                  >
                    <CalendarPlus className="mr-1 h-3 w-3 text-blue-600" />
                    Callback Tomorrow
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!busyChip}
                    onClick={() =>
                      void applyQuickDisposition(
                        "meeting",
                        { sub_stage: "meeting_booked", status: "qualified", temperature: "hot" },
                        "Marked Meeting Booked (Hot)",
                        "Quick outcome: Meeting Booked",
                      )
                    }
                  >
                    <CalendarCheck className="mr-1 h-3 w-3 text-emerald-600" />
                    Meeting Booked
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!busyChip}
                    onClick={() => void onUpdateTemperature(lead.id, "hot")}
                  >
                    <Flame className="mr-1 h-3 w-3 text-red-600" />
                    Hot
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t">
                  <span className="text-[11px] text-muted-foreground mr-1">Follow-up:</span>
                  {[
                    { label: "Today", offset: 0 },
                    { label: "Tomorrow", offset: 1 },
                    { label: "+3 Days", offset: 3 },
                    { label: "+1 Week", offset: 7 },
                  ].map((chip) => (
                    <Badge
                      key={chip.label}
                      variant="secondary"
                      className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors text-[11px]"
                      onClick={() => void applyQuickSchedule(chip.offset, chip.label)}
                    >
                      {chip.label}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Schedule & Stage Controls */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2 grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-2.5">
                <div className="grid gap-1">
                  <Label className="text-muted-foreground text-xs">Next Call Date</Label>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={lead.next_call_date ? lead.next_call_date.slice(0, 10) : ""}
                    onChange={async (e) => {
                      const nextDate = e.target.value || null;
                      await onPatchLead(lead.id, { next_call_date: nextDate }, "Next call date updated");
                    }}
                  />
                </div>
                <div className="grid gap-1">
                  <Label className="text-muted-foreground text-xs">Next Call Time (Popup)</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs"
                    value={parseCallTimeFromText(lead.remark)?.time24 || ""}
                    onChange={async (e) => {
                      const timeVal = e.target.value;
                      if (!timeVal) return;
                      const todayStr = format(new Date(), "yyyy-MM-dd");
                      const nextDate = lead.next_call_date ? lead.next_call_date.slice(0, 10) : todayStr;
                      const nextRemark = upsertCallTimeInRemark(lead.remark || "", timeVal);
                      await onPatchLead(
                        lead.id,
                        { next_call_date: nextDate, remark: nextRemark },
                        "Next call time scheduled for popup",
                      );
                    }}
                  />
                </div>
              </div>

              <div className="grid gap-1">
                <p className="text-muted-foreground text-xs">Temperature</p>
                <Select
                  value={lead.temperature || "warm"}
                  onValueChange={(v) => void onUpdateTemperature(lead.id, v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select temperature" />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_TEMPERATURE.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1">
                <p className="text-muted-foreground text-xs">Brand Stage</p>
                <Select
                  value={lead.stage || "new"}
                  onValueChange={(v) => void onUpdateStage(lead.id, v, "")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_STAGES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1">
                <p className="text-muted-foreground text-xs">Sub Stage</p>
                <Select
                  value={lead.sub_stage || "none"}
                  onValueChange={(v) => void onUpdateStage(lead.id, lead.stage || "new", v === "none" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-- None --</SelectItem>
                    {getSubStagesForStage(lead.stage).map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <p className="text-muted-foreground text-xs">Assigned To</p>
                <p className="font-medium text-xs mt-1">{getProfileName(lead.assigned_to)}</p>
              </div>

              <div>
                <p className="text-muted-foreground text-xs">Email</p>
                <p className="font-medium text-xs break-all">{lead.email || "-"}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">City / Address</p>
                <p className="font-medium text-xs whitespace-pre-line break-words">{lead.address || "-"}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Lead Type / Budget</p>
                <p className="font-medium text-xs">
                  {lead.lead_type || "-"} · {lead.budget || "-"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Value / Source</p>
                <p className="font-medium text-xs">
                  {formatCurrency(lead.value || 0)} · {lead.source || "-"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Created / Assigned</p>
                <p className="font-medium text-xs">
                  {safeFormatDate(lead.created_at, "dd MMM yyyy")} · {safeFormatDate(lead.assign_date, "dd MMM", "-")}
                </p>
              </div>

              {lead.lost_reason && (
                <div className="col-span-2">
                  <p className="text-muted-foreground text-xs">Lost Reason</p>
                  <p className="font-medium text-xs text-red-600">{formatStageLabel(lead.lost_reason)}</p>
                </div>
              )}

              <div className="col-span-2">
                <p className="text-muted-foreground text-xs">CX Comment</p>
                <p className="font-medium text-xs whitespace-pre-wrap">{lead.cx_comment || "-"}</p>
              </div>
              <div className="col-span-2">
                <p className="text-muted-foreground text-xs">Remark</p>
                <p className="font-medium text-xs whitespace-pre-wrap">{lead.remark || "-"}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {!isDeletedLead(lead) && lead.stage !== "lost" && lead.stage !== "converted" && (
                <Button size="sm" variant="destructive" onClick={() => onMarkLost(lead)}>
                  <Flag className="mr-1 h-3 w-3" />
                  Mark as Lost
                </Button>
              )}
              {isDeletedLead(lead) && (
                <Button size="sm" variant="outline" onClick={() => onRestoreLead(lead.id)}>
                  <RotateCcw className="mr-1 h-3 w-3" />
                  Restore Lead
                </Button>
              )}
            </div>

            <LeadCommentsPanel
              key={lead.id}
              leadId={lead.id}
              leadStage={lead.stage}
              dueDate={dueFollowup(lead, crmToday()) && lead.assigned_to ? lead.next_call_date : null}
              isAssignee={lead.assigned_to === currentUserId}
              onScheduleChange={(date) => {
                void onPatchLead(lead.id, { next_call_date: date });
              }}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

