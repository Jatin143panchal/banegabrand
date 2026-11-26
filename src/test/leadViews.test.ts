import { describe, expect, it } from "vitest";
import {
  isConvertedLead,
  isDeletedLead,
  isLostLead,
  isMeetingBookedLead,
  matchesLeadSection,
  restoredBusinessStatus,
} from "@/lib/leadViews";

describe("lead tab view helpers", () => {
  const activeLead = { stage: "dp", sub_stage: "dp_sent", status: "contacted", business_status: "active" };
  const meetingLead = { stage: "converted", sub_stage: "meeting_booked", status: "converted", business_status: "done" };
  const convertedLead = { stage: "converted", sub_stage: "business_generated", status: "converted", business_status: "done" };
  const lostLead = { stage: "lost", sub_stage: "not_interested", status: "lost", business_status: "no-go" };
  const deletedLead = { stage: "lost", sub_stage: "not_interested", status: "lost", business_status: "deleted" };

  it("identifies deleted leads and excludes them from other sections", () => {
    expect(isDeletedLead(deletedLead)).toBe(true);
    expect(isDeletedLead(activeLead)).toBe(false);
    expect(isLostLead(deletedLead)).toBe(false);
    expect(isConvertedLead(deletedLead)).toBe(false);
    expect(isMeetingBookedLead(deletedLead)).toBe(false);
    expect(matchesLeadSection(deletedLead, "deleted")).toBe(true);
    expect(matchesLeadSection(deletedLead, "directory")).toBe(false);
    expect(matchesLeadSection(deletedLead, "lost")).toBe(false);
  });

  it("matches meetings booked, converted, and lost sections accurately", () => {
    expect(matchesLeadSection(meetingLead, "meetings_booked")).toBe(true);
    expect(matchesLeadSection(meetingLead, "converted")).toBe(true);
    expect(matchesLeadSection(convertedLead, "meetings_booked")).toBe(false);
    expect(matchesLeadSection(convertedLead, "converted")).toBe(true);
    expect(matchesLeadSection(lostLead, "lost")).toBe(true);
    expect(matchesLeadSection(activeLead, "lost")).toBe(false);
    expect(matchesLeadSection(activeLead, "directory")).toBe(true);
  });

  it("computes restored business_status from lead stage/status", () => {
    expect(restoredBusinessStatus(convertedLead)).toBe("done");
    expect(restoredBusinessStatus(lostLead)).toBe("no-go");
    expect(restoredBusinessStatus(activeLead)).toBe("active");
  });
});

