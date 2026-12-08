import { preloadSidebarPage } from "@/lib/sidebarPages";
import {
  BriefcaseBusiness,
  CalendarCheck2,
  LayoutGrid,
  ShieldCheck,
  UserCircle,
  Users,
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { canOpenCrmPage, isAdminOrOwnerRole, isOwnerRole } from "@/lib/roles";
import { NavLink } from "@/components/NavLink";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar } from "@/components/ui/sidebar";

const groups = [
  {
    label: "Workspace", links: [
      { title: "My Day", url: "/my-day", icon: CalendarCheck2 },
      { title: "Leads", url: "/leads", icon: LayoutGrid },
      { title: "Projects", url: "/projects", icon: BriefcaseBusiness },
    ]
  },
];
const management = [
  { title: "Admin Dashboard", url: "/admin/dashboard", icon: ShieldCheck, ownerOnly: false },
  { title: "Employees", url: "/admin/users", icon: Users, ownerOnly: false },
];
const account = [
  { title: "My profile", url: "/profile", icon: UserCircle },
];

export function CrmSidebar({ roles }: { roles: readonly string[] }) {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { pathname, search } = useLocation();
  const collapsed = !isMobile && state === "collapsed";
  const admin = isAdminOrOwnerRole(roles);
  const owner = isOwnerRole(roles);
  const visibleManagement = management.filter((item) => !item.ownerOnly || owner);
  const sections = [
    ...groups,
    ...(admin ? [{ label: "Management", links: visibleManagement }] : []),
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
      <NavLink
        onPointerEnter={() => preloadSidebarPage(url.split("?")[0])}
        onFocus={() => preloadSidebarPage(url.split("?")[0])}
        to={url}
        state={url === "/leads" ? { resetLeadView: Date.now() } : undefined}
        end={url !== "/projects"}
        aria-label={title}
        onClick={() => { if (isMobile) setOpenMobile(false); }}
      >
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
      return visible.length > 0 && (
        <SidebarGroup key={label} aria-label={label}>
          {!collapsed && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
          {menu(visible)}
        </SidebarGroup>
      );
    })}</SidebarContent>
    {!roles.includes("telecaller") && <SidebarFooter className="border-t border-sidebar-border">{menu(account)}</SidebarFooter>}
  </Sidebar>;
}
