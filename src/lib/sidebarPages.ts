export const sidebarPages = {
  "/leads": () => import("@/pages/Leads"),
  "/my-tasks": () => import("@/pages/MyTasks"),
  "/projects": () => import("@/pages/Projects"),
  "/settings": () => import("@/pages/Settings"),
  "/admin": () => import("@/pages/AdminDashboard"),
  "/admin/tasks": () => import("@/pages/TaskAssignment"),
  "/admin/users": () => import("@/pages/AllUsers"),
  "/profile": () => import("@/pages/Profile"),
};

export function preloadSidebarPage(path: string) {
  const load = sidebarPages[path as keyof typeof sidebarPages];
  if (load) void load().catch(() => { /* Navigation can retry the download. */ });
}
