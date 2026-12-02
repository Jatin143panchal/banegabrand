import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, Clock, ExternalLink, Phone, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getScheduledCallDateTime } from "@/lib/callScheduler";

interface ReminderLead {
  id: string;
  name: string;
  phone: string | null;
  company: string | null;
  stage: string | null;
  next_call_date: string | null;
  remark: string | null;
  cx_comment: string | null;
  created_at: string;
  assigned_to: string | null;
  user_id: string | null;
}

interface DueReminder {
  key: string;
  lead: ReminderLead;
  scheduledAt: Date;
  timeLabel: string;
  sourceText: string;
}

const DISMISSED_STORAGE_KEY = "lead_call_dismissed_v1";
const SNOOZED_STORAGE_KEY = "lead_call_snoozed_v1";
const DUE_WINDOW_MS = 4 * 60 * 60 * 1000; // Show up to 4 hours after scheduled time if missed
const SNOOZE_MS = 10 * 60 * 1000; // 10 minutes

function readJsonMap<T>(storageKey: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(storageKey: string, map: Record<string, T>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function playReminderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function LeadCallReminderPopup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [leads, setLeads] = useState<ReminderLead[]>([]);
  const [dueReminders, setDueReminders] = useState<DueReminder[]>([]);
  const chimePlayedForKeysRef = useRef<Set<string>>(new Set());

  const fetchUserLeads = useCallback(async (signal: AbortSignal) => {
    if (!user?.id) {
      setLeads([]);
      return;
    }
    const { data, error } = await supabase
      .from("leads")
      .select("id, name, phone, company, stage, next_call_date, remark, cx_comment, created_at, assigned_to, user_id")
      .or(`assigned_to.eq.${user.id},and(assigned_to.is.null,user_id.eq.${user.id})`)
      .not("stage", "in", "(converted,lost)")
      .order("created_at", { ascending: false })
      .limit(300)
      .abortSignal(signal);

    if (!signal.aborted && !error && data) {
      setLeads(data as ReminderLead[]);
    }
  }, [user?.id]);

  // Initial fetch + realtime + custom event + 60s fallback poll
  useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    let running = false;
    let pending = false;
    let timer: number | undefined;
    const refresh = async () => {
      timer = undefined;
      if (running || controller.signal.aborted) return;
      running = true;
      pending = false;
      try {
        await fetchUserLeads(controller.signal);
      } finally {
        running = false;
        if (pending && !controller.signal.aborted) handleLocalUpdate();
      }
    };
    const handleLocalUpdate = () => {
      pending = true;
      if (!running && timer === undefined) timer = window.setTimeout(refresh, 300);
    };
    void refresh();
    window.addEventListener("crm:leads-updated", handleLocalUpdate);

    const channel = supabase
      .channel(`lead-call-reminders-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, handleLocalUpdate)
      .subscribe();

    const pollId = window.setInterval(handleLocalUpdate, 60_000);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("crm:leads-updated", handleLocalUpdate);
      window.clearInterval(pollId);
      supabase.removeChannel(channel);
    };
  }, [user?.id, fetchUserLeads]);

  const evaluateDueReminders = useCallback(() => {
    const nowMs = Date.now();
    const dismissed = readJsonMap<boolean>(DISMISSED_STORAGE_KEY);
    const snoozed = readJsonMap<number>(SNOOZED_STORAGE_KEY);

    const due: DueReminder[] = [];
    for (const lead of leads) {
      if (lead.stage === "converted" || lead.stage === "lost") continue;
      const info = getScheduledCallDateTime(lead);
      if (!info) continue;

      const scheduledMs = info.scheduledAt.getTime();
      const diffMs = nowMs - scheduledMs;
      if (diffMs < 0 || diffMs > DUE_WINDOW_MS) continue;

      const key = `${lead.id}_${scheduledMs}`;
      if (dismissed[key]) continue;
      if (snoozed[key] && nowMs < snoozed[key]) continue;

      due.push({
        key,
        lead,
        scheduledAt: info.scheduledAt,
        timeLabel: info.timeLabel,
        sourceText: info.sourceText,
      });
    }

    due.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
    setDueReminders(due);

    const hasNew = due.some((r) => !chimePlayedForKeysRef.current.has(r.key));
    if (hasNew) {
      due.forEach((r) => chimePlayedForKeysRef.current.add(r.key));
      playReminderChime();
    }
  }, [leads]);

  useEffect(() => {
    evaluateDueReminders();
    const timer = window.setInterval(evaluateDueReminders, 10_000);
    return () => window.clearInterval(timer);
  }, [evaluateDueReminders]);

  const handleCut = (key: string) => {
    const dismissed = readJsonMap<boolean>(DISMISSED_STORAGE_KEY);
    dismissed[key] = true;
    writeJsonMap(DISMISSED_STORAGE_KEY, dismissed);
    setDueReminders((prev) => prev.filter((r) => r.key !== key));
  };

  const handleCutAll = () => {
    const dismissed = readJsonMap<boolean>(DISMISSED_STORAGE_KEY);
    dueReminders.forEach((r) => {
      dismissed[r.key] = true;
    });
    writeJsonMap(DISMISSED_STORAGE_KEY, dismissed);
    setDueReminders([]);
  };

  const handleSnooze = (key: string) => {
    const snoozed = readJsonMap<number>(SNOOZED_STORAGE_KEY);
    snoozed[key] = Date.now() + SNOOZE_MS;
    writeJsonMap(SNOOZED_STORAGE_KEY, snoozed);
    chimePlayedForKeysRef.current.delete(key);
    setDueReminders((prev) => prev.filter((r) => r.key !== key));
  };

  if (dueReminders.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-label="Scheduled Call Reminders"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm space-y-2.5"
    >
      {dueReminders.length > 1 && (
        <div className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 shadow-lg">
          <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <BellRing className="h-3.5 w-3.5 text-orange-500 animate-pulse" />
            {dueReminders.length} Scheduled Calls Due
          </span>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleCutAll}>
            <X className="h-3.5 w-3.5 mr-1" />
            Cut All
          </Button>
        </div>
      )}

      {dueReminders.slice(0, 3).map((item) => (
        <div
          key={item.key}
          className="rounded-xl border-2 border-orange-400/80 bg-card p-4 shadow-2xl animate-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500/15 text-orange-600">
                <BellRing className="h-4 w-4 animate-pulse" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">
                  Call Reminder
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                    <Clock className="h-3 w-3 mr-1" />
                    {item.timeLabel}
                  </Badge>
                </div>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={() => handleCut(item.key)}
              title="Cut / Dismiss popup"
              aria-label="Cut popup"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-3 space-y-1">
            <p className="text-sm font-semibold text-foreground leading-tight">
              {item.lead.name}
            </p>
            {item.lead.company && (
              <p className="text-xs text-muted-foreground">{item.lead.company}</p>
            )}
            {item.lead.phone && (
              <p className="text-xs font-medium text-primary">{item.lead.phone}</p>
            )}
            {item.sourceText && (
              <p className="mt-1.5 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground line-clamp-2">
                {item.sourceText}
              </p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {item.lead.phone && (
              <Button asChild size="sm" className="h-8 text-xs flex-1">
                <a href={`tel:${item.lead.phone}`}>
                  <Phone className="h-3.5 w-3.5 mr-1.5" />
                  Call Now
                </a>
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => navigate("/leads")}
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              Leads
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => handleSnooze(item.key)}
            >
              Snooze 10m
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="h-8 text-xs"
              onClick={() => handleCut(item.key)}
            >
              <X className="h-3.5 w-3.5 mr-1" />
              Cut
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

