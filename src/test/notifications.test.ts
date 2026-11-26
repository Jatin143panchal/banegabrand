import { describe, expect, it } from "vitest";
import {
  getNotificationTypeMeta,
  getUnseenPopupNotifications,
  type NotifItem,
} from "@/lib/notifications";

describe("notification popup helpers", () => {
  const base: NotifItem[] = [
    {
      id: "n1",
      title: "New lead assigned",
      message: "Lead A assigned",
      type: "info",
      is_read: false,
      created_at: "2026-11-26T06:00:00Z",
    },
    {
      id: "n2",
      title: "Urgent meeting",
      message: "Join call",
      type: "urgent",
      is_read: false,
      created_at: "2026-11-26T06:01:00Z",
    },
    {
      id: "n3",
      title: "Already read",
      message: null,
      type: "success",
      is_read: true,
      created_at: "2026-11-26T05:00:00Z",
    },
  ];

  it("returns only unread notifications not yet shown in popup", () => {
    const seen = new Set<string>(["n1"]);
    const unseen = getUnseenPopupNotifications(base, seen);
    expect(unseen.map((n) => n.id)).toEqual(["n2"]);
  });

  it("maps notification type styles", () => {
    expect(getNotificationTypeMeta("urgent").label).toBe("Urgent");
    expect(getNotificationTypeMeta("warning").label).toBe("Warning");
    expect(getNotificationTypeMeta("success").label).toBe("Success");
    expect(getNotificationTypeMeta("unknown").label).toBe("Info");
  });
});

