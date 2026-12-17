import { lazy, Suspense } from "react";
import { useMyProfile } from "@/hooks/useMyProfile";
import { useQueryClient } from "@tanstack/react-query";
import { PROJECT_SCHEDULE_EVENT } from "@/lib/projectSchedule";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { CrmSidebar } from "@/components/CrmSidebar";
import { ConfirmDialogProvider } from "@/components/ConfirmDialog";
import { HelpGuideDialog } from "@/components/HelpGuideDialog";
import { NotificationsBell } from "@/components/NotificationsBell";
import { LeadCallReminderPopup } from "@/components/LeadCallReminderPopup";
import { ChevronRight, LogOut, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Link, useLocation } from "react-router-dom";

const GlobalCommandPalette = lazy(() => import("@/components/GlobalCommandPalette").then(m => ({ default: m.GlobalCommandPalette })));
const ProjectScheduleAlert = lazy(() => import("@/components/ProjectScheduleAlert").then(m => ({ default: m.ProjectScheduleAlert })));

interface CrmLayoutProps { children: React.ReactNode; roles: readonly string[]; }

export function CrmLayout({ children, roles }: CrmLayoutProps) {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["project-schedules"] }); };
    window.addEventListener(PROJECT_SCHEDULE_EVENT, refresh);
    return () => window.removeEventListener(PROJECT_SCHEDULE_EVENT, refresh);
  }, [queryClient]);
  const profile = useMyProfile();
  const avatarUrl = profile.data?.avatar_url;
  const name = profile.data?.display_name;
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`profile-${userId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        queryClient.setQueryData(["my-profile", userId], { display_name: row.display_name, avatar_url: row.avatar_url });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, queryClient]);

  const { pathname } = useLocation();
  const [commandOpen, setCommandOpen] = useState(false);
  useEffect(() => {
    const toggleSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(current => !current);
      }
    };
    window.addEventListener("keydown", toggleSearch);
    return () => window.removeEventListener("keydown", toggleSearch);
  }, []);

  const titles: Record<string, string> = {
    "my-day": "My Day",
    leads: "Leads",
    "day-wise-assigned": "Day-Wise Assigned",
    projects: "Projects",
    profile: "My profile",
    settings: "Settings",
    users: "Employees",
  };
  const parts = pathname.split("/").filter(Boolean);
  const module = (parts[0] === "admin" && parts[1] ? parts[1] : parts[0]) || "Workspace";
  const title = titles[module] || module.charAt(0).toUpperCase() + module.slice(1);
  const initials = (name || user?.email || "OG").slice(0, 2).toUpperCase();

  useEffect(() => {
    document.title = `${title} — BanegaBrand CRM`;
  }, [title]);

  return (
    <TooltipProvider>
      <ConfirmDialogProvider>
      <Toaster />
      <Sonner />
    <SidebarProvider defaultOpen={false}>
      <div className="min-h-screen flex w-full">
        <CrmSidebar roles={roles} />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="crm-topbar flex items-center justify-between border-b px-4 md:px-7 bg-card">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <div className="flex items-center gap-2 text-sm"><span className="hidden sm:inline text-muted-foreground">Workspace</span><ChevronRight className="hidden sm:block h-3 w-3 text-muted-foreground" /><span className="font-semibold">{title}</span></div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="hidden sm:inline-flex h-8 gap-2 text-xs text-muted-foreground"
                onClick={() => setCommandOpen(true)}
                aria-label="Quick search"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Quick Jump</span>
                <kbd className="pointer-events-none rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                  Ctrl+K
                </kbd>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="sm:hidden"
                onClick={() => setCommandOpen(true)}
                aria-label="Quick search"
              >
                <Search className="h-4 w-4" />
              </Button>
              <HelpGuideDialog />
              {!roles.includes("telecaller") && <>
              <NotificationsBell />
              <Link to="/profile" title="My Profile" aria-label="My Profile">
                <Avatar className="h-8 w-8 cursor-pointer">
                  {avatarUrl && <AvatarImage src={avatarUrl} />}
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs">{initials}</AvatarFallback>
                </Avatar>
              </Link>
              </>}
              <Button variant="ghost" size="icon" onClick={signOut} title="Sign out" aria-label="Sign out">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>
          {roles.some(role => ["admin", "owner", "super_admin"].includes(role.trim().toLowerCase())) && (
            <Suspense fallback={null}><ProjectScheduleAlert roles={roles} /></Suspense>
          )}
          <main className="crm-main flex-1 min-w-0 p-4 sm:p-6 xl:p-8">{children}</main>
        </div>
      </div>
      <LeadCallReminderPopup />
      {commandOpen && <Suspense fallback={null}><GlobalCommandPalette roles={roles} open onOpenChange={setCommandOpen} /></Suspense>}
    </SidebarProvider>
      </ConfirmDialogProvider>
    </TooltipProvider>
  );
}
