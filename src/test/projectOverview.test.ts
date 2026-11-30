import { describe, expect, it } from "vitest";
import {
  buildProjectOverviewRow,
  extractManagerName,
  parseProjectOverviewMeta,
  serializeProjectOverviewMeta,
  toClickableUrl,
  type ProjectOverviewMeta,
} from "@/lib/projectOverview";
import type { Project, ProjectNote } from "@/lib/projectTasks";

const sampleProject: Project = {
  id: "proj-1",
  project_id: "BB-001",
  lead_id: null,
  name: "Shailesh Ghanchi",
  brand_name: "ZYNX India",
  project_type: "perfume",
  project_value: 150000,
  start_date: "2026-11-01",
  expected_launch_date: "2026-12-15",
  project_manager: JSON.stringify({ name: "Tripti", email: "tripti@banegabrand.com", phone: "9999999999" }),
  current_stage: "ui_ux",
  completion_percentage: 40,
  status: "active",
  priority: "high",
  client_address: "Delhi",
  client_phone: "9599555897",
  client_email: "parmarshailesh724@gmail.com",
  image_url: null,
  product_category: "Perfume",
  products_to_launch: 3,
  product_category_note: "Bottle section",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

describe("projectOverview helpers", () => {
  it("serializes and parses ProjectOverviewMeta round-trip", () => {
    const meta: ProjectOverviewMeta = {
      sales_person: "Pushkal",
      gst_no: "07AADCZ0699Q1ZE",
      last_activity_date: "2026-11-26",
      last_activity: "Bottle section is going on in skinkart group",
      last_activity_urgent: false,
      manufacturer: "Skinkart",
      social_media_status: "Activated",
      social_media_calendar_link: "https://docs.google.com/cal",
      drive_link: "https://drive.google.com/folder",
    };

    const raw = serializeProjectOverviewMeta(meta);
    expect(parseProjectOverviewMeta(raw)).toEqual({ ...meta, hidden_stages: [] });
    expect(parseProjectOverviewMeta("plain note")).toBeNull();
  });

  it("extracts manager name from JSON or plain string", () => {
    expect(extractManagerName(sampleProject.project_manager)).toBe("Tripti");
    expect(extractManagerName("Tanishqa")).toBe("Tanishqa");
    expect(extractManagerName(null)).toBe("");
  });

  it("builds a complete 16-column row with fallbacks", () => {
    const lastNote: ProjectNote = {
      id: "note-1",
      project_id: "proj-1",
      note_type: "general",
      title: "Update",
      content: "Working on website",
      created_by: "tripti@banegabrand.com",
      created_by_email: "tripti@banegabrand.com",
      created_at: "2026-11-25T10:00:00Z",
      updated_at: "2026-11-25T10:00:00Z",
    };

    const row = buildProjectOverviewRow({
      index: 0,
      project: sampleProject,
      meta: null,
      lastNote,
      fallbackDriveLink: "drive.google.com/drive/123",
    });

    expect(row.sNo).toBe(1);
    expect(row.clientName).toBe("Shailesh Ghanchi");
    expect(row.brandName).toBe("ZYNX India");
    expect(row.manager).toBe("Tripti");
    expect(row.lastActivity).toBe("Working on website");
    expect(row.mobNumber).toBe("9599555897");
    expect(row.emailAddress).toBe("parmarshailesh724@gmail.com");
    expect(row.category).toBe("Perfume");
    expect(row.driveLink).toBe("drive.google.com/drive/123");
    expect(toClickableUrl(row.driveLink)).toBe("https://drive.google.com/drive/123");
  });
});

