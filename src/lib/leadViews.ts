export type LeadSection =
  | "directory"
  | "followups"
  | "meetings_booked"
  | "converted"
  | "lost"
  | "deleted"
  | "overview"
  | "assigned_report";

export interface LeadViewCandidate {
  stage?: string | null;
  sub_stage?: string | null;
  status?: string | null;
  business_status?: string | null;
}

export function isDeletedLead(lead: LeadViewCandidate): boolean {
  return (lead.business_status || "").toLowerCase() === "deleted";
}

export function isConvertedLead(lead: LeadViewCandidate): boolean {
  return !isDeletedLead(lead) && (lead.stage === "converted" || lead.status === "converted");
}

export function isLostLead(lead: LeadViewCandidate): boolean {
  return !isDeletedLead(lead) && (lead.stage === "lost" || lead.status === "lost");
}

export function isMeetingBookedLead(lead: LeadViewCandidate): boolean {
  return !isDeletedLead(lead) && lead.sub_stage === "meeting_booked";
}

export function matchesLeadSection(lead: LeadViewCandidate, section: LeadSection): boolean {
  if (section === "deleted") return isDeletedLead(lead);
  if (isDeletedLead(lead)) return false;
  if (section === "meetings_booked") return isMeetingBookedLead(lead);
  if (section === "converted") return isConvertedLead(lead);
  if (section === "lost") return isLostLead(lead);
  return true;
}

export function restoredBusinessStatus(lead: LeadViewCandidate): "done" | "no-go" | "active" {
  if (lead.stage === "converted" || lead.status === "converted") return "done";
  if (lead.stage === "lost" || lead.status === "lost") return "no-go";
  return "active";
}

