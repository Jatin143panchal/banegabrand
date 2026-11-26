import { preloadSidebarPage, sidebarPages } from "@/lib/sidebarPages";
import { canOpenCrmPage } from "@/lib/roles";
import { useUserRoles } from "@/hooks/useAdmin";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useMemo } from "react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { RoleGuard } from "@/components/RoleGuard";

const loadLayout = () => import("@/components/CrmLayout");
const CrmLayout = lazy(() => loadLayout().then(module => ({ default: module.CrmLayout })));
const Leads = lazy(sidebarPages["/leads"]);
const Settings = lazy(sidebarPages["/settings"]);
const AdminDashboard = lazy(sidebarPages["/admin"]);
const TaskAssignment = lazy(sidebarPages["/admin/tasks"]);
const TeamRoles = lazy(() => import("./pages/TeamRoles"));
const Profile = lazy(sidebarPages["/profile"]);
const MyTasks = lazy(sidebarPages["/my-tasks"]);
const TeamTaskReport = lazy(() => import("./pages/TeamTaskReport"));
const BroadcastNotifications = lazy(() => import("./pages/BroadcastNotifications"));
const EmployeeDirectory = lazy(() => import("./pages/EmployeeDirectory"));
const Auth = lazy(() => import("./pages/Auth"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AllUsers = lazy(sidebarPages["/admin/users"]);
const Projects = lazy(sidebarPages["/projects"]);

const NON_RETRYABLE_ERROR_CODES = new Set(["PGRST205", "PGRST116", "42P01", "42501"]);

function createWorkspaceClient() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          const err = error as { code?: string; status?: number } | null;
          if (err?.code && NON_RETRYABLE_ERROR_CODES.has(String(err.code))) return false;
          if (typeof err?.status === "number" && err.status >= 400 && err.status < 500) return false;
          return failureCount < 1;
        },
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
    },
  });
  // Realtime merges already preserve references to unchanged lead rows.
  queryClient.setQueryDefaults(["global_leads_cache"], { structuralSharing: false });
  return queryClient;
}

const adminRoles = ["admin"] as const;

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  const roleQuery = useUserRoles();
  const { pathname } = useLocation();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    void loadLayout().catch(() => { /* React.lazy can retry on navigation. */ });
    preloadSidebarPage(pathname === "/" ? "/leads" : pathname.startsWith("/projects/") ? "/projects" : pathname);
  }, [userId, pathname]);

  if (loading || (user && roleQuery.isLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!user) return <Auth />;
  if (roleQuery.isError) return <div role="alert" className="p-6">Could not verify account access. <button className="text-primary underline" onClick={() => roleQuery.refetch()}>Retry</button></div>;
  const roles = roleQuery.data ?? [];
  if (!canOpenCrmPage(roles, pathname)) return <Navigate to="/leads" replace />;

  return (
    <CrmLayout key={user.id + ":" + roles.slice().sort().join(",")} roles={roles}>
      <Suspense fallback={<div role="status" className="p-6 text-muted-foreground">Loading...</div>}>
        <Routes>
          <Route path="/" element={<Navigate to="/leads" replace />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<Projects />} />
          <Route path="/projects/:projectId/:tabName" element={<Projects />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-tasks" element={<MyTasks />} />
          <Route path="/team-tasks" element={<RoleGuard allowed={[...adminRoles]}><TeamTaskReport /></RoleGuard>} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin" element={<RoleGuard allowed={[...adminRoles]}><AdminDashboard /></RoleGuard>} />
          <Route path="/admin/tasks" element={<RoleGuard allowed={[...adminRoles]}><TaskAssignment /></RoleGuard>} />
          <Route path="/admin/users" element={<RoleGuard allowed={[...adminRoles]}><AllUsers /></RoleGuard>} />
          <Route path="/admin/roles" element={<RoleGuard allowed={[...adminRoles]}><TeamRoles /></RoleGuard>} />
          <Route path="/admin/notifications" element={<RoleGuard allowed={[...adminRoles]}><BroadcastNotifications /></RoleGuard>} />
          <Route path="/admin/employees" element={<RoleGuard allowed={[...adminRoles]}><EmployeeDirectory /></RoleGuard>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </CrmLayout>
  );
}

function AuthRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <Auth />;
}

function WorkspaceRoutes() {
  const { user } = useAuth();
  const queryClient = useMemo(createWorkspaceClient, [user?.id]);
  return (
    <QueryClientProvider key={user?.id ?? "guest"} client={queryClient}>
      <Suspense fallback={<div role="status" className="p-6 text-muted-foreground">Opening workspace…</div>}>
        <Routes>
          <Route path="/auth" element={<AuthRoute />} />
          <Route path="/reset-password" element={<Auth recovery />} />
          <Route path="/*" element={<ProtectedRoutes />} />
        </Routes>
      </Suspense>
    </QueryClientProvider>
  );
}

const App = () => (
  <BrowserRouter future={{ v7_startTransition: true }}>
    <AuthProvider><WorkspaceRoutes /></AuthProvider>
  </BrowserRouter>
);

export default App;
