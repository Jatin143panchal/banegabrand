export interface NotifItem {
  id: string;
  title: string;
  message: string | null;
  type: string;
  is_read: boolean;
  created_at: string;
}

const STORAGE_PREFIX = "banega_seen_notif_popups_";
const MAX_STORED_IDS = 200;

export function getUnseenPopupNotifications(
  items: readonly NotifItem[],
  seenIds: ReadonlySet<string>,
): NotifItem[] {
  return items.filter((item) => !item.is_read && !seenIds.has(item.id));
}

export function loadSeenPopupIds(userId: string): Set<string> {
  if (!userId || typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + userId);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeenPopupIds(userId: string, seenIds: ReadonlySet<string>): void {
  if (!userId || typeof window === "undefined") return;
  try {
    const recent = Array.from(seenIds).slice(-MAX_STORED_IDS);
    window.sessionStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(recent));
  } catch {
    // Session storage can be disabled in private mode.
  }
}

export function getNotificationTypeMeta(type: string | null | undefined) {
  switch ((type || "info").toLowerCase()) {
    case "urgent":
      return {
        label: "Urgent",
        badgeClass: "bg-red-100 text-red-700 border-red-200",
        accentClass: "border-l-4 border-l-red-500",
      };
    case "warning":
      return {
        label: "Warning",
        badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
        accentClass: "border-l-4 border-l-amber-500",
      };
    case "success":
      return {
        label: "Success",
        badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200",
        accentClass: "border-l-4 border-l-emerald-500",
      };
    default:
      return {
        label: "Info",
        badgeClass: "bg-blue-100 text-blue-700 border-blue-200",
        accentClass: "border-l-4 border-l-blue-500",
      };
  }
}

