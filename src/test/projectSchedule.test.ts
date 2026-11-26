import { describe, expect, it } from "vitest";
import {
  getDueProjectSchedules,
  getScheduleAlertStatus,
  parseWorkScheduleNote,
  serializeWorkScheduleNote,
  validateWorkSchedule,
  type ProjectWorkSchedule,
} from "@/lib/projectSchedule";

describe("project work scheduling", () => {
  const sample: ProjectWorkSchedule = {
    projectId: "proj-1",
    projectName: "Ayurveda Launch",
    brandName: "VedaPure",
    workEnabled: true,
    startDate: "2026-11-20",
    endDate: "2026-11-26",
    note: "Finish packaging mockup",
    updatedAt: "2026-11-20T10:00:00Z",
    updatedBy: "admin@banegabrand.com",
  };

  it("validates required end date and chronological order", () => {
    expect(validateWorkSchedule({ workEnabled: true, startDate: "2026-11-20", endDate: "" })).toBe(
      "Please select a work end date when work is enabled.",
    );
    expect(validateWorkSchedule({ workEnabled: true, startDate: "2026-11-28", endDate: "2026-11-25" })).toBe(
      "End date cannot be earlier than start date.",
    );
    expect(validateWorkSchedule({ workEnabled: false, startDate: "", endDate: "" })).toBeNull();
    expect(validateWorkSchedule(sample)).toBeNull();
  });

  it("serializes and parses work schedule notes", () => {
    const serialized = serializeWorkScheduleNote(sample);
    const parsed = parseWorkScheduleNote(serialized);
    expect(parsed).toEqual(sample);
  });

  it("identifies due today, overdue, inactive, and completed schedules", () => {
    expect(getScheduleAlertStatus(sample, "2026-11-26", "active")).toBe("due_today");
    expect(getScheduleAlertStatus(sample, "2026-11-28", "active")).toBe("overdue");
    expect(getScheduleAlertStatus(sample, "2026-11-24", "active")).toBe("scheduled");
    expect(getScheduleAlertStatus(sample, "2026-11-28", "completed")).toBe("completed");
    expect(getScheduleAlertStatus({ ...sample, workEnabled: false }, "2026-11-28", "active")).toBe("inactive");
  });

  it("returns due and overdue active projects sorted by end date", () => {
    const list: ProjectWorkSchedule[] = [
      sample,
      { ...sample, projectId: "proj-2", projectName: "Future Brand", endDate: "2026-12-05" },
      { ...sample, projectId: "proj-3", projectName: "Paused Brand", workEnabled: false, endDate: "2026-11-22" },
      { ...sample, projectId: "proj-4", projectName: "Late Brand", endDate: "2026-11-24" },
    ];
    const due = getDueProjectSchedules(list, "2026-11-26");
    expect(due.map((d) => [d.projectId, d.alertKind, d.daysOverdue])).toEqual([
      ["proj-4", "overdue", 2],
      ["proj-1", "due_today", 0],
    ]);
  });
});
