import { describe, expect, it } from "vitest";
import {
  getDueBucket,
  isMissingTableError,
  mapActivityToTaskRow,
  normalizeTaskStatus,
  toActivityTaskStatus,
} from "@/lib/myTasks";

describe("myTasks helpers", () => {
  it("detects PostgREST and Postgres missing-table errors without retrying", () => {
    expect(isMissingTableError({ code: "PGRST205", message: "Could not find the table 'public.project_tasks' in the schema cache" })).toBe(true);
    expect(isMissingTableError({ code: "42P01", message: "relation \"project_tasks\" does not exist" })).toBe(true);
    expect(isMissingTableError({ code: "500", message: "Internal error" })).toBe(false);
    expect(isMissingTableError(null)).toBe(false);
  });

  it("maps activity task statuses and rows into unified task items", () => {
    expect(normalizeTaskStatus("pending", false)).toBe("not_started");
    expect(normalizeTaskStatus("pending", true)).toBe("completed");
    expect(normalizeTaskStatus("in_progress", false)).toBe("in_progress");
    expect(toActivityTaskStatus("not_started")).toBe("pending");
    expect(toActivityTaskStatus("completed")).toBe("completed");

    const row = mapActivityToTaskRow(
      {
        id: "act-1",
        title: "Follow up client",
        type: "call",
        description: "Confirm proposal",
        task_status: "pending",
        completed: false,
        due_date: "2099-01-01",
        completed_at: null,
        employee_remarks: null,
        contact_name: "Acme Corp",
      },
      "emp@example.com",
    );

    expect(row.source).toBe("activity");
    expect(row.status).toBe("not_started");
    expect(row.projects?.name).toBe("Acme Corp");
  });

  it("handles invalid or missing due dates safely", () => {
    expect(getDueBucket(null)).toBe("no_date");
    expect(getDueBucket("not-a-date")).toBe("no_date");
    expect(getDueBucket("2099-12-31")).toBe("later");
  });
});

