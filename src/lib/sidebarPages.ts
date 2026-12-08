export const sidebarPages = {
  "/my-day": () => import("@/pages/MyDay"),
  "/leads": () => import("@/pages/Leads"),
  "/day-wise-assigned": () => import("@/pages/DayWiseAssigned"),
  "/projects": () => import("@/pages/Projects"),
  "/settings": () => import("@/pages/Settings"),
  "/admin/dashboard": () => import("@/pages/AdminDashboard"),
  "/admin/users": () => import("@/pages/AllUsers"),
  "/profile": () => import("@/pages/Profile"),
};

export function preloadSidebarPage(path: string) {
  const load = sidebarPages[path as keyof typeof sidebarPages];
  if (load) void load().catch(() => { /* Navigation can retry the download. */ });
}
