import { format } from "date-fns";
import type { Project, ProjectNote } from "@/lib/projectTasks";

export const PROJECT_OVERVIEW_NOTE_TYPE = "project_overview";
export const PROJECT_OVERVIEW_NOTE_TITLE = "Project Overview Sheet";

export interface ProjectCustomLink {
  label: string;
  value: string;
}

export interface ProjectOverviewMeta {
  sales_person: string;
  gst_no: string;
  last_activity_date: string;
  last_activity: string;
  last_activity_urgent: boolean;
  manufacturer: string;
  social_media_status: string;
  social_media_calendar_link: string;
  drive_link: string;
  website_link?: string;
  instagram_id?: string;
  instagram_password?: string;
  social_link_1_label?: string;
  social_link_1_url?: string;
  social_link_2_label?: string;
  social_link_2_url?: string;
  custom_links?: ProjectCustomLink[];
  hidden_stages?: string[];
}

export const EMPTY_PROJECT_OVERVIEW_META: ProjectOverviewMeta = {
  sales_person: "",
  gst_no: "",
  last_activity_date: "",
  last_activity: "",
  last_activity_urgent: false,
  manufacturer: "Not Decided",
  social_media_status: "Not activated yet",
  social_media_calendar_link: "",
  drive_link: "",
  website_link: "",
  instagram_id: "",
  instagram_password: "",
  social_link_1_label: "",
  social_link_1_url: "",
  social_link_2_label: "",
  social_link_2_url: "",
  custom_links: [],
  hidden_stages: [],
};

export const SALES_PERSON_OPTIONS = [
  "Pushkal",
  "Himanshi",
  "Ashutosh",
  "Shweta",
  "Company",
  "Nikhil",
  "M Lata",
];

export const MANAGER_OPTIONS = [
  "Tripti",
  "Tanishqa",
  "Pankaj",
];

export const MANUFACTURER_OPTIONS = [
  "Skinkart",
  "Trassally",
  "Not Decided",
  "OWN",
];

export const SOCIAL_MEDIA_STATUS_OPTIONS = [
  "Activated",
  "Not activated yet",
];

export const OVERVIEW_CATEGORY_OPTIONS = [
  "Perfume",
  "Life Style",
  "Skincare",
  "Ayurveda",
  "Cosmetic",
  "Food & Beverage",
  "Supplements",
  "Herbal & Ayurvedic",
  "Pharma",
  "Other",
];

export function parseProjectOverviewMeta(content: string | null | undefined): ProjectOverviewMeta | null {
  if (!content) return null;
  try {
    const parsed = JSON.parse(content);
    if (parsed && parsed.__type === PROJECT_OVERVIEW_NOTE_TYPE && parsed.fields) {
      return {
        ...EMPTY_PROJECT_OVERVIEW_META,
        ...parsed.fields,
        last_activity_urgent: Boolean(parsed.fields.last_activity_urgent),
      };
    }
  } catch {
    // ignore non-JSON notes
  }
  return null;
}

export function serializeProjectOverviewMeta(meta: ProjectOverviewMeta): string {
  return JSON.stringify({
    __type: PROJECT_OVERVIEW_NOTE_TYPE,
    fields: meta,
  });
}

export function extractManagerName(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed.name === "string") {
        return parsed.name.trim();
      }
    } catch {
      // fall through
    }
  }
  return trimmed;
}

export function formatSheetDate(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return format(d, "dd-MMM-yyyy");
}

export function toInputDateValue(value: string | null | undefined): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "yyyy-MM-dd");
}

export function toClickableUrl(url: string | null | undefined): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getSalesPersonBadgeClass(name: string): string {
  const key = name.trim().toLowerCase();
  const map: Record<string, string> = {
    pushkal: "bg-rose-100 text-rose-800 border-rose-200",
    himanshi: "bg-amber-100 text-amber-800 border-amber-200",
    ashutosh: "bg-emerald-700 text-white border-emerald-800",
    shweta: "bg-sky-100 text-sky-800 border-sky-200",
    company: "bg-blue-700 text-white border-blue-800",
    nikhil: "bg-indigo-100 text-indigo-800 border-indigo-200",
    "m lata": "bg-purple-100 text-purple-800 border-purple-200",
  };
  return map[key] || "bg-slate-100 text-slate-800 border-slate-200";
}

export function getManagerBadgeClass(name: string): string {
  const key = name.trim().toLowerCase();
  const map: Record<string, string> = {
    tripti: "bg-sky-100 text-sky-800 border-sky-200",
    tanishqa: "bg-indigo-100 text-indigo-800 border-indigo-200",
    pankaj: "bg-purple-100 text-purple-800 border-purple-200",
  };
  return map[key] || "bg-orange-100 text-orange-800 border-orange-200";
}

export function getCategoryBadgeClass(cat: string): string {
  const key = cat.trim().toLowerCase();
  if (key.includes("perfume")) return "bg-purple-100 text-purple-800 border-purple-200";
  if (key.includes("life")) return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (key.includes("skin")) return "bg-sky-100 text-sky-800 border-sky-200";
  if (key.includes("ayurveda") || key.includes("herbal")) return "bg-amber-100 text-amber-800 border-amber-200";
  if (key.includes("cosmetic")) return "bg-rose-100 text-rose-800 border-rose-200";
  return "bg-slate-100 text-slate-800 border-slate-200";
}

export function getManufacturerBadgeClass(mfg: string): string {
  const key = mfg.trim().toLowerCase();
  if (key === "skinkart") return "bg-sky-100 text-sky-800 border-sky-200";
  if (key === "trassally") return "bg-purple-100 text-purple-800 border-purple-200";
  if (key === "own") return "bg-amber-100 text-amber-800 border-amber-200";
  if (key.includes("not decided")) return "bg-lime-100 text-lime-800 border-lime-200";
  return "bg-slate-100 text-slate-800 border-slate-200";
}

export function getSocialMediaBadgeClass(status: string): string {
  const key = status.trim().toLowerCase();
  if (key === "activated" || key === "actiavted") {
    return "bg-sky-100 text-sky-800 border-sky-200";
  }
  return "bg-purple-100 text-purple-800 border-purple-200";
}

export function getOverviewStatusBadgeClass(status: string): string {
  const key = status.trim().toLowerCase();
  if (key === "active") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (key === "on_hold" || key === "on hold") return "bg-amber-100 text-amber-800 border-amber-200";
  if (key === "launch" || key === "launched") return "bg-orange-100 text-orange-800 border-orange-200";
  if (key === "completed") return "bg-blue-100 text-blue-800 border-blue-200";
  if (key === "cancelled") return "bg-red-100 text-red-800 border-red-200";
  if (key === "refund") return "bg-purple-100 text-purple-800 border-purple-200";
  return "bg-slate-100 text-slate-800 border-slate-200";
}

export interface ProjectOverviewRow {
  sNo: number;
  project: Project;
  clientName: string;
  brandName: string;
  salesPerson: string;
  gstNo: string;
  manager: string;
  lastActivityDate: string;
  lastActivity: string;
  lastActivityUrgent: boolean;
  mobNumber: string;
  emailAddress: string;
  status: string;
  category: string;
  manufacturer: string;
  socialMedia: string;
  socialMediaCalendarLink: string;
  driveLink: string;
}

export function buildProjectOverviewRow(params: {
  index: number;
  project: Project;
  meta?: ProjectOverviewMeta | null;
  lastNote?: ProjectNote | null;
  fallbackDriveLink?: string;
}): ProjectOverviewRow {
  const { index, project, meta, lastNote, fallbackDriveLink } = params;

  let fallbackActivity = "";
  let fallbackDate = "";
  if (lastNote) {
    fallbackDate = lastNote.updated_at || lastNote.created_at || "";
    const text = (lastNote.content || "").replace(/\n\[image\].*$/s, "").trim();
    if (!text.startsWith("{")) {
      fallbackActivity = text || lastNote.title || "";
    } else if (lastNote.title) {
      fallbackActivity = lastNote.title;
    }
  }

  return {
    sNo: index + 1,
    project,
    clientName: project.name || "",
    brandName: project.brand_name || "",
    salesPerson: meta?.sales_person || "",
    gstNo: meta?.gst_no || "",
    manager: extractManagerName(project.project_manager),
    lastActivityDate: meta?.last_activity_date || fallbackDate || project.updated_at || "",
    lastActivity: meta?.last_activity || fallbackActivity,
    lastActivityUrgent: Boolean(meta?.last_activity_urgent),
    mobNumber: project.client_phone || "",
    emailAddress: project.client_email || "",
    status: project.status || "active",
    category: project.product_category || project.project_type || "",
    manufacturer: meta?.manufacturer || "",
    socialMedia: meta?.social_media_status || "Not activated yet",
    socialMediaCalendarLink: meta?.social_media_calendar_link || "",
    driveLink: meta?.drive_link || fallbackDriveLink || "",
  };
}

