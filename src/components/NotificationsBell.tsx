import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import {
  getNotificationTypeMeta,
  getUnseenPopupNotifications,
  loadSeenPopupIds,
  saveSeenPopupIds,
  type NotifItem,
} from "@/lib/notifications";

function formatRelativeTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return formatDistanceToNow(d, { addSuffix: true });
}

export function NotificationsBell() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotifItem[]>([]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popupQueue, setPopupQueue] = useState<NotifItem[]>([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const seenPopupIdsRef = useRef<Set<string>>(new Set());

  const showToastForNotification = useCallback((notif: NotifItem) => {
    const type = (notif.type || "info").toLowerCase();
    const opts = { description: notif.message || undefined, duration: 6000 };
    if (type === "urgent") toast.error(notif.title, opts);
    else if (type === "warning") toast.warning(notif.title, opts);
    else if (type === "success") toast.success(notif.title, opts);
    else toast.info(notif.title, opts);
  }, []);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) return;
    const list = (data ?? []) as NotifItem[];
    setItems(list);

    const unseen = getUnseenPopupNotifications(list, seenPopupIdsRef.current);
    if (unseen.length > 0) {
      unseen.forEach((n) => seenPopupIdsRef.current.add(n.id));
      saveSeenPopupIds(user.id, seenPopupIdsRef.current);
      setPopupQueue((prev) => {
        const existing = new Set(prev.map((p) => p.id));
        const additions = unseen.filter((n) => !existing.has(n.id));
        return additions.length ? [...additions, ...prev] : prev;
      });
      setPopupOpen(true);
      showToastForNotification(unseen[0]);
    }
  }, [user?.id, showToastForNotification]);

  useEffect(() => {
    if (!user?.id) {
      setItems([]);
      setPopupQueue([]);
      setPopupOpen(false);
      seenPopupIdsRef.current = new Set();
      return;
    }

    seenPopupIdsRef.current = loadSeenPopupIds(user.id);
    void load();

    const ch = supabase
      .channel(`notif-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => { void load(); },
      )
      .subscribe();

    const refreshVisible = () => {
      if (!document.hidden) void load();
    };
    const pollTimer = window.setInterval(refreshVisible, 25_000);
    document.addEventListener("visibilitychange", refreshVisible);
    const onRefresh = () => { void load(); };
    window.addEventListener("crm:notifications-refresh", onRefresh);

    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("crm:notifications-refresh", onRefresh);
      supabase.removeChannel(ch);
    };
  }, [user?.id, load]);

  const unread = items.filter((i) => !i.is_read).length;

  const markRead = async (id: string) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, is_read: true } : i)));
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
  };

  const markAll = async () => {
    if (!user?.id) return;
    setItems((prev) => prev.map((i) => ({ ...i, is_read: true })));
    setPopupQueue([]);
    setPopupOpen(false);
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);
  };

  const remove = async (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setPopupQueue((prev) => {
      const next = prev.filter((i) => i.id !== id);
      if (next.length === 0) setPopupOpen(false);
      return next;
    });
    await supabase.from("notifications").delete().eq("id", id);
  };

  const openNotificationPopup = (notif: NotifItem) => {
    setPopoverOpen(false);
    if (!notif.is_read) void markRead(notif.id);
    setPopupQueue([{ ...notif, is_read: true }]);
    setPopupOpen(true);
  };

  const activePopup = popupQueue[0] ?? null;
  const dismissActivePopup = () => {
    setPopupQueue((prev) => {
      const next = prev.slice(1);
      if (next.length === 0) setPopupOpen(false);
      return next;
    });
  };

  const acknowledgeActivePopup = async () => {
    if (activePopup && !activePopup.is_read) {
      await markRead(activePopup.id);
    }
    dismissActivePopup();
  };

  const typeMeta = getNotificationTypeMeta(activePopup?.type);

  return (
    <>
      <Popover
        open={popoverOpen}
        onOpenChange={(open) => {
          setPopoverOpen(open);
          if (open) void load();
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
            <Bell className="h-4 w-4" />
            {unread > 0 && (
              <Badge className="absolute -top-1 -right-1 h-5 min-w-5 px-1 flex items-center justify-center text-[10px] bg-destructive text-destructive-foreground">
                {unread > 9 ? "9+" : unread}
              </Badge>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-0">
          <div className="flex items-center justify-between p-3 border-b">
            <div className="font-semibold text-sm">Notifications</div>
            {unread > 0 && (
              <Button size="sm" variant="ghost" onClick={markAll} className="h-7 text-xs">
                <Check className="h-3 w-3 mr-1" /> Mark all read
              </Button>
            )}
          </div>
          <ScrollArea className="h-80">
            {items.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">No notifications</div>
            ) : (
              <div className="divide-y">
                {items.map((n) => {
                  const meta = getNotificationTypeMeta(n.type);
                  return (
                    <div
                      key={n.id}
                      className={`p-3 flex gap-2 cursor-pointer hover:bg-muted/50 transition-colors ${n.is_read ? "" : "bg-accent/40"}`}
                      onClick={() => openNotificationPopup(n)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium truncate">{n.title}</span>
                          {n.type && n.type !== "info" && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded border ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          )}
                        </div>
                        {n.message && <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{n.message}</div>}
                        <div className="text-[10px] text-muted-foreground mt-1">
                          {formatRelativeTime(n.created_at)}
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0"
                        aria-label={`Delete ${n.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void remove(n.id);
                        }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </PopoverContent>
      </Popover>

      <Dialog
        open={popupOpen && !!activePopup}
        onOpenChange={(open) => {
          if (!open) {
            setPopupOpen(false);
            setPopupQueue([]);
          }
        }}
      >
        <DialogContent className={`max-w-md ${typeMeta.accentClass}`}>
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <Badge variant="outline" className={typeMeta.badgeClass}>
                {typeMeta.label}
              </Badge>
              {popupQueue.length > 1 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  1 of {popupQueue.length} new
                </span>
              )}
            </div>
            <DialogTitle className="flex items-center gap-2 pt-1">
              <Bell className="h-4 w-4 text-primary shrink-0" />
              <span>{activePopup?.title}</span>
            </DialogTitle>
            {activePopup?.created_at && (
              <DialogDescription className="text-xs">
                {formatRelativeTime(activePopup.created_at)}
              </DialogDescription>
            )}
          </DialogHeader>
          {activePopup?.message && (
            <div className="rounded-md bg-muted/40 p-3 text-sm whitespace-pre-wrap text-foreground">
              {activePopup.message}
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex gap-2">
              {unread > 1 && (
                <Button variant="ghost" size="sm" onClick={markAll}>
                  <CheckCheck className="h-4 w-4 mr-1" /> Mark all read
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={dismissActivePopup}>
                {popupQueue.length > 1 ? "Next" : "Dismiss"}
              </Button>
              {!activePopup?.is_read && (
                <Button onClick={acknowledgeActivePopup}>
                  <Check className="h-4 w-4 mr-1" /> Mark as read
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
