import { preloadSidebarPage, sidebarPages } from "@/lib/sidebarPages";
import { canOpenCrmPage } from "@/lib/roles";
import { useUserRoles } from "@/hooks/useAdmin";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { Component, lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { RoleGuard } from "@/components/RoleGuard";

const loadLayout = () => import("@/components/CrmLayout");
const CrmLayout = lazy(() => loadLayout().then(module => ({ default: module.CrmLayout })));
const MyDay = lazy(sidebarPages["/my-day"]);
const Leads = lazy(sidebarPages["/leads"]);
const DayWiseAssigned = lazy(sidebarPages["/day-wise-assigned"]);
const Settings = lazy(sidebarPages["/settings"]);
const Profile = lazy(sidebarPages["/profile"]);
const Auth = lazy(() => import("./pages/Auth"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AdminDashboard = lazy(sidebarPages["/admin/dashboard"]);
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

class WorkspaceErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
          <div className="max-w-md w-full rounded-xl border bg-card p-6 space-y-3 text-center">
            <h2 className="text-lg font-semibold">Something went wrong</h2>
            <p className="text-sm text-muted-foreground break-words">
              {this.state.error.message || "An unexpected error occurred."}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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
          <Route path="/my-day" element={<MyDay />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/day-wise-assigned" element={<RoleGuard allowed={[...adminRoles]}><DayWiseAssigned /></RoleGuard>} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<Projects />} />
          <Route path="/projects/:projectId/:tabName" element={<Projects />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-tasks" element={<Navigate to="/my-day" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin" element={<RoleGuard allowed={[...adminRoles]}><AdminDashboard /></RoleGuard>} />
          <Route path="/admin/dashboard" element={<RoleGuard allowed={[...adminRoles]}><AdminDashboard /></RoleGuard>} />
          <Route path="/admin/users" element={<RoleGuard allowed={[...adminRoles]}><AllUsers /></RoleGuard>} />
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
  <WorkspaceErrorBoundary>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider><WorkspaceRoutes /></AuthProvider>
    </BrowserRouter>
  </WorkspaceErrorBoundary>
);

export default App;
