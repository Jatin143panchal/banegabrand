 import { preloadSidebarPage } from "@/lib/sidebarPages";
import { BriefcaseBusiness, CalendarClock, CalendarRange, CheckSquare2, ClipboardList, LayoutGrid, ListTodo, MessageSquare, Settings, ShieldCheck, UserCircle, Users } from "lucide-react";
import { useLocation } from "react-router-dom";
import { canOpenCrmPage } from "@/lib/roles";
import { NavLink } from "@/components/NavLink";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar } from "@/components/ui/sidebar";

const groups = [
  {
    label: "Workspace", links: [
      { title: "Leads", url: "/leads", icon: LayoutGrid },
      { title: "My tasks", url: "/my-tasks", icon: CheckSquare2 },
      { title: "Projects", url: "/projects", icon: BriefcaseBusiness },
    ]
  },
];
const projectWorkspaceLinks = [
  // { title: "Project Tasks", url: "/projects?view=my_tasks", icon: ClipboardList, adminOnly: false },
  // { title: "Calendar", url: "/projects?view=task_calendar", icon: CalendarRange, adminOnly: false },
  // { title: "Assignment", url: "/projects?view=task_assignment", icon: Users, adminOnly: true },
  // { title: "Team Chat", url: "/projects?view=chat", icon: MessageSquare, adminOnly: false },
  // { title: "Work Schedule", url: "/projects?view=schedule", icon: CalendarClock, adminOnly: false },
];
const management = [
  // { title: "Admin dashboard", url: "/admin", icon: ShieldCheck },
  { title: "Create Employee", url: "/admin/users", icon: Users },
  // { title: "Assign tasks", url: "/admin/tasks", icon: ListTodo },
];
const account = [
  { title: "My profile", url: "/profile", icon: UserCircle },
  // { title: "Settings", url: "/settings", icon: Settings },
];

export function CrmSidebar({ roles }: { roles: readonly string[] }) {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { pathname, search } = useLocation();
  const collapsed = !isMobile && state === "collapsed";
  const admin = roles.includes("admin") || roles.includes("owner");
  const visibleProjectLinks = projectWorkspaceLinks
    .filter((item) => !item.adminOnly || admin)
    .map(({ title, url, icon }) => ({ title, url, icon }));
  const sections = [
    ...groups,
    { label: "Project Hub", links: visibleProjectLinks },
    ...(admin ? [{ label: "Management", links: management }] : []),
  ];
  const isLinkActive = (url: string) => {
    const [linkPath, linkQuery] = url.split("?");
    if (linkQuery) {
      return pathname === linkPath && search === `?${linkQuery}`;
    }
    if (url === "/projects") {
      return (pathname === "/projects" && !search.includes("view=")) || pathname.startsWith("/projects/");
    }
    return pathname === url;
  };
  const menu = (links: typeof account) => <SidebarMenu>{links.map(({ url, title, icon: Icon }) => (
    <SidebarMenuItem key={url}><SidebarMenuButton asChild tooltip={title} isActive={isLinkActive(url)}>
      <NavLink onPointerEnter={() => preloadSidebarPage(url.split("?")[0])} onFocus={() => preloadSidebarPage(url.split("?")[0])} to={url} end={url !== "/projects"} aria-label={title} onClick={() => { if (isMobile) setOpenMobile(false); }}>
        <Icon />{!collapsed && <span>{title}</span>}
      </NavLink>
    </SidebarMenuButton></SidebarMenuItem>
  ))}</SidebarMenu>;

  return <Sidebar collapsible="icon" className="crm-navigation">
    <SidebarHeader className="border-b border-sidebar-border px-3 py-4 group-data-[collapsible=icon]:px-2">
      <div className="flex items-center gap-3"><span className="brand-mark" aria-hidden="true">B</span>
        {!collapsed && <div><div className="text-base font-bold tracking-tight text-white">BanegaBrand</div><div className="text-xs text-sidebar-foreground/70">Sales CRM</div></div>}
      </div>
    </SidebarHeader>
    <SidebarContent>{sections.map(({ label, links }) => {
      const visible = links.filter(link => canOpenCrmPage(roles, link.url));
      return visible.length > 0 && <SidebarGroup key={label}><SidebarGroupLabel>{label}</SidebarGroupLabel>{menu(visible)}</SidebarGroup>;
    })}</SidebarContent>
    {!roles.includes("telecaller") && <SidebarFooter className="border-t border-sidebar-border">{menu(account)}</SidebarFooter>}
  </Sidebar>;
}
