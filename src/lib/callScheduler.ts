export interface ParsedCallTime {
  hours: number;
  minutes: number;
  formatted: string;
  time24: string;
}

export function formatTime12h(hours: number, minutes: number): string {
  const period = hours >= 12 ? "PM" : "AM";
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const mm = String(minutes).padStart(2, "0");
  return `${h12}:${mm} ${period}`;
}

export function toTimeInputValue(hours: number, minutes: number): string {
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Parse a scheduled call time from free-text remarks/comments.
 * Supports:
 * - "call at 4:00 PM", "4:30 pm", "4pm", "11:15 AM"
 * - "4 bje", "4 baje", "4:30 bje", "shaam 5 bje", "subah 10 bje"
 * - "16:00", "14:30"
 */
export function parseCallTimeFromText(text: string | null | undefined): ParsedCallTime | null {
  if (!text) return null;
  const cleaned = text.trim();
  if (!cleaned) return null;

  // 1. Explicit AM/PM: e.g. "4:30 PM", "4 pm", "11:15am"
  const ampmMatch = cleaned.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
    const period = ampmMatch[3].toLowerCase();
    if (period === "pm" && hours < 12) hours += 12;
    if (period === "am" && hours === 12) hours = 0;
    return {
      hours,
      minutes,
      formatted: formatTime12h(hours, minutes),
      time24: toTimeInputValue(hours, minutes),
    };
  }

  // 2. Hinglish "bje" / "baje" or "call at X" without AM/PM
  const hinglishMatch = cleaned.match(
    /(?:(subah|morning|shaam|evening|dopahar|afternoon|raat|night)\s+)?\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(?:bje|baje)\b/i
  );
  const callAtMatch = cleaned.match(
    /\b(?:call\s*(?:at|@)?|at|@)\s*(1[0-2]|0?[1-9])(?::([0-5]\d))?\b(?!\s*(?:am|pm))/i
  );

  const naturalMatch = hinglishMatch || callAtMatch;
  if (naturalMatch) {
    const contextWord = hinglishMatch ? (hinglishMatch[1] || "").toLowerCase() : "";
    let hours = parseInt(hinglishMatch ? naturalMatch[2] : naturalMatch[1], 10);
    const minutesStr = hinglishMatch ? naturalMatch[3] : naturalMatch[2];
    const minutes = minutesStr ? parseInt(minutesStr, 10) : 0;

    if (contextWord === "subah" || contextWord === "morning") {
      if (hours === 12) hours = 0;
    } else if (
      contextWord === "shaam" ||
      contextWord === "evening" ||
      contextWord === "dopahar" ||
      contextWord === "afternoon" ||
      contextWord === "raat" ||
      contextWord === "night"
    ) {
      if (hours < 12) hours += 12;
    } else {
      // Business-hours heuristic: 1..7 -> PM (13..19), 8..11 -> AM, 12 -> 12 PM
      if (hours >= 1 && hours <= 7) hours += 12;
    }

    return {
      hours,
      minutes,
      formatted: formatTime12h(hours, minutes),
      time24: toTimeInputValue(hours, minutes),
    };
  }

  // 3. 24-hour HH:MM format (e.g., 16:00, 09:30)
  const h24Match = cleaned.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24Match) {
    const hours = parseInt(h24Match[1], 10);
    const minutes = parseInt(h24Match[2], 10);
    return {
      hours,
      minutes,
      formatted: formatTime12h(hours, minutes),
      time24: toTimeInputValue(hours, minutes),
    };
  }

  return null;
}

/**
 * Insert or replace the "Call at HH:MM AM/PM" tag inside a remark string.
 */
export function upsertCallTimeInRemark(remark: string, time24: string): string {
  const match = time24.match(/^(\d{2}):(\d{2})$/);
  if (!match) return remark;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const tag = `Call at ${formatTime12h(hours, minutes)}`;

  const cleaned = remark
    .replace(/\bcall\s*(?:at|@)?\s*(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)?\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[,\-–|:\s]+|[,\-–|:\s]+$/g, "")
    .trim();

  return cleaned ? `${tag} - ${cleaned}` : tag;
}

export interface SchedulableLead {
  id: string;
  next_call_date?: string | null;
  remark?: string | null;
  cx_comment?: string | null;
  created_at?: string | null;
}

export interface ScheduledCallInfo {
  scheduledAt: Date;
  timeLabel: string;
  sourceText: string;
}

/**
 * Compute the local Date/Time when a lead's scheduled call should trigger.
 */
export function getScheduledCallDateTime(lead: SchedulableLead): ScheduledCallInfo | null {
  const remarkTime = parseCallTimeFromText(lead.remark);
  const cxTime = remarkTime ? null : parseCallTimeFromText(lead.cx_comment);
  const parsed = remarkTime || cxTime;
  if (!parsed) return null;

  const sourceText = (remarkTime ? lead.remark : lead.cx_comment) || "";

  let baseDate: Date | null = null;
  if (lead.next_call_date) {
    const datePart = lead.next_call_date.slice(0, 10);
    const [y, m, d] = datePart.split("-").map(Number);
    if (y && m && d) {
      baseDate = new Date(y, m - 1, d, parsed.hours, parsed.minutes, 0, 0);
    }
  } else if (lead.created_at) {
    const created = new Date(lead.created_at);
    if (!Number.isNaN(created.getTime())) {
      baseDate = new Date(
        created.getFullYear(),
        created.getMonth(),
        created.getDate(),
        parsed.hours,
        parsed.minutes,
        0,
        0
      );
    }
  }

  if (!baseDate || Number.isNaN(baseDate.getTime())) return null;

  return {
    scheduledAt: baseDate,
    timeLabel: parsed.formatted,
    sourceText,
  };
}

