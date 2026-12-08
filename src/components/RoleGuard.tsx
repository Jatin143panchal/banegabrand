import { Navigate } from "react-router-dom";
import { useHasRole, useUserRoles, AppRole } from "@/hooks/useAdmin";
import { isOwnerRole } from "@/lib/roles";
import { Loader2 } from "lucide-react";

interface RoleGuardProps {
  allowed: AppRole[];
  ownerOnly?: boolean;
  children: React.ReactNode;
  fallback?: string;
}

export function RoleGuard({ allowed, ownerOnly = false, children, fallback = "/" }: RoleGuardProps) {
  const { data: hasRoleAccess = false, isLoading: roleLoading } = useHasRole(...allowed);
  const { data: rawRoles = [], isLoading: rawLoading } = useUserRoles();

  const isLoading = ownerOnly ? rawLoading : roleLoading;
  const hasAccess = ownerOnly ? isOwnerRole(rawRoles) : hasRoleAccess;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasAccess) {
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
