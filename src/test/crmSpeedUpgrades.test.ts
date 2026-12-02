import { describe, expect, it } from "vitest";
import { buildWhatsAppUrl, fillWhatsAppTemplate, normalizeWhatsAppDigits } from "@/lib/whatsappTemplates";
import { findDuplicateLeads, normalizeEmailKey, normalizePhoneKey, partitionImportDuplicates } from "@/lib/leadDedupe";
import { distributeLeadsRoundRobin } from "@/lib/roundRobin";
import { buildDayWiseAssignments, toIstDateKey } from "@/lib/dayWiseAssignments";
import type { DbLead } from "@/lib/leadConstants";

describe("whatsappTemplates", () => {
  it("substitutes dynamic placeholders with clean fallbacks", () => {
    const out = fillWhatsAppTemplate("Hi {{name}} from {{company}} ({{lead_type}}) - {{sender}}", {
      name: "Rohan",
      company: null,
      lead_type: "Cosmetics",
      sender: "Aarav",
    });
    expect(out).toBe("Hi Rohan from your brand (Cosmetics) - Aarav");
  });

  it("normalizes 10-digit Indian phone numbers and builds encoded wa.me URL", () => {
    expect(normalizeWhatsAppDigits("+91 98765-43210")).toBe("919876543210");
    expect(normalizeWhatsAppDigits("9876543210")).toBe("919876543210");
    expect(buildWhatsAppUrl("9876543210", "Hello World")).toBe("https://wa.me/919876543210?text=Hello%20World");
    expect(buildWhatsAppUrl("")).toBeNull();
  });
});

describe("leadDedupe", () => {
  it("normalizes phone last-10 digits and ignores placeholder emails", () => {
    expect(normalizePhoneKey("+91 98765-43210")).toBe("9876543210");
    expect(normalizeEmailKey("N/A")).toBe("");
    expect(normalizeEmailKey("  TEST@Example.com ")).toBe("test@example.com");
  });

  it("detects duplicates among non-deleted leads", () => {
    const existing = [
      { id: "1", phone: "+91 99999 88888", email: "one@brand.in", business_status: "active" },
      { id: "2", phone: "7777766666", email: "deleted@brand.in", business_status: "deleted" },
    ];
    expect(findDuplicateLeads(existing, { phone: "9999988888" }).map((l) => l.id)).toEqual(["1"]);
    expect(findDuplicateLeads(existing, { email: "deleted@brand.in" })).toEqual([]);
  });

  it("partitions Excel import rows into unique and duplicate lists", () => {
    const existing = [{ id: "1", phone: "9876543210", email: "a@test.com", business_status: "active" }];
    const incoming = [
      { name: "Dup Phone", phone: "+919876543210", email: "" },
      { name: "Fresh", phone: "9111111111", email: "fresh@test.com" },
      { name: "Self Dup In File", phone: "9111111111", email: "" },
    ];
    const result = partitionImportDuplicates(existing, incoming);
    expect(result.uniqueRows.map((r) => r.name)).toEqual(["Fresh"]);
    expect(result.duplicateRows.map((r) => r.name)).toEqual(["Dup Phone", "Self Dup In File"]);
  });
});

describe("roundRobin", () => {
  it("distributes lead IDs evenly across eligible employees", () => {
    const dist = distributeLeadsRoundRobin(["l1", "l2", "l3", "l4", "l5"], ["u1", "u2"]);
    expect(dist.get("u1")).toEqual(["l1", "l3", "l5"]);
    expect(dist.get("u2")).toEqual(["l2", "l4"]);
  });

  it("returns empty map when no leads or employees exist", () => {
    expect(distributeLeadsRoundRobin(["l1"], []).size).toBe(0);
    expect(distributeLeadsRoundRobin([], ["u1"]).size).toBe(0);
  });
});

describe("dayWiseAssignments", () => {
  const makeLead = (overrides: Partial<DbLead>): DbLead => ({
    id: "id-1",
    name: "Test",
    email: null,
    phone: null,
    company: null,
    source: null,
    status: "new",
    value: 0,
    assigned_to: "emp-1",
    assign_date: "2026-12-02T06:00:00Z",
    business_status: "active",
    created_at: "2026-12-01T06:00:00Z",
    lead_type: null,
    address: null,
    cx_comment: null,
    budget: null,
    stage: "new",
    sub_stage: null,
    remark: null,
    next_call_date: null,
    ...overrides,
  });

  it("converts UTC timestamps into IST YYYY-MM-DD keys", () => {
    // 19:00 UTC on Dec 1 is 00:30 IST on Dec 2
    expect(toIstDateKey("2026-12-01T19:00:00Z")).toBe("2026-12-02");
  });

  it("groups assigned leads day-wise and per employee while excluding unassigned and deleted leads", () => {
    const leads: DbLead[] = [
      makeLead({ id: "l1", assigned_to: "emp-1", assign_date: "2026-12-02T05:00:00Z", stage: "new" }),
      makeLead({ id: "l2", assigned_to: "emp-1", assign_date: "2026-12-02T08:00:00Z", stage: "converted", status: "converted" }),
      makeLead({ id: "l3", assigned_to: "emp-2", assign_date: "2026-12-01T10:00:00Z", stage: "ringing" }),
      makeLead({ id: "l4", assigned_to: "emp-1", assign_date: "2026-12-02T08:00:00Z", business_status: "deleted" }),
      makeLead({ id: "l5", assigned_to: null }),
    ];

    const summary = buildDayWiseAssignments(leads, { todayKey: "2026-12-02" });
    expect(summary.totalAssigned).toBe(3);
    expect(summary.todayAssigned).toBe(2);
    expect(summary.yesterdayAssigned).toBe(1);
    expect(summary.days.map((d) => d.dateKey)).toEqual(["2026-12-02", "2026-12-01"]);
    expect(summary.days[0].employees[0].count).toBe(2);
    expect(summary.days[0].employees[0].convertedCount).toBe(1);
  });
});

