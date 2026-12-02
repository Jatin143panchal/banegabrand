import { isDeletedLead } from "@/lib/leadViews";

const IGNORED_EMAILS = new Set(["no mail", "nomail", "n/a", "na", "none", "-", "null", "undefined"]);

export function normalizePhoneKey(phone: string | null | undefined): string {
  const digits = (phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizeEmailKey(email: string | null | undefined): string {
  const cleaned = (email || "").trim().toLowerCase();
  if (!cleaned || IGNORED_EMAILS.has(cleaned)) return "";
  return cleaned;
}

export interface DedupeCandidate {
  id?: string;
  phone?: string | null;
  email?: string | null;
  business_status?: string | null;
}

export function findDuplicateLeads<T extends DedupeCandidate>(
  existingLeads: readonly T[],
  candidate: { phone?: string | null; email?: string | null; excludeId?: string },
): T[] {
  const targetPhone = normalizePhoneKey(candidate.phone);
  const targetEmail = normalizeEmailKey(candidate.email);
  if (!targetPhone && !targetEmail) return [];

  return existingLeads.filter((lead) => {
    if (candidate.excludeId && lead.id === candidate.excludeId) return false;
    if (isDeletedLead(lead)) return false;
    const phoneMatch = !!targetPhone && normalizePhoneKey(lead.phone) === targetPhone;
    const emailMatch = !!targetEmail && normalizeEmailKey(lead.email) === targetEmail;
    return phoneMatch || emailMatch;
  });
}

export function partitionImportDuplicates<T extends DedupeCandidate, U extends { phone?: string | null; email?: string | null }>(
  existingLeads: readonly T[],
  incomingRows: readonly U[],
): { uniqueRows: U[]; duplicateRows: U[] } {
  if (!incomingRows.length) return { uniqueRows: [], duplicateRows: [] };
  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();

  for (const lead of existingLeads) {
    if (isDeletedLead(lead)) continue;
    const p = normalizePhoneKey(lead.phone);
    const e = normalizeEmailKey(lead.email);
    if (p) seenPhones.add(p);
    if (e) seenEmails.add(e);
  }

  const uniqueRows: U[] = [];
  const duplicateRows: U[] = [];

  for (const row of incomingRows) {
    const p = normalizePhoneKey(row.phone);
    const e = normalizeEmailKey(row.email);
    const isDup = (!!p && seenPhones.has(p)) || (!!e && seenEmails.has(e));
    if (isDup) {
      duplicateRows.push(row);
    } else {
      uniqueRows.push(row);
      if (p) seenPhones.add(p);
      if (e) seenEmails.add(e);
    }
  }

  return { uniqueRows, duplicateRows };
}

