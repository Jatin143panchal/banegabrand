export const assignableRoles = ["employee", "admin"] as const;
export type AppRole = (typeof assignableRoles)[number];

export const employeeDepartments = [
  "Sales",
  "HR",
  "Telecalling",
  "Product Discovery",
  "Branding",
  "Packaging",
  "Website Development",
  "Social Media",
  "Marketplace Listing",
  "Performance Marketing",
  "Trademark",
  "Production",
  "Operations",
  "Finance",
  "Others",
] as const;

export function canOpenCrmPage(_roles: readonly string[], _pathname: string) {
  return true;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  hr_manager: "HR Manager",
  tl: "Team Lead",
  manager: "Manager",
  employee: "Employee",
  user: "User",
};

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) return "Employee";
  const key = role.toLowerCase().trim();
  return ROLE_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return "Active";
  return status
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizedRole(role: string | null | undefined): string {
  return (role || "").toLowerCase().trim();
}

export function isOwnerRole(roles: readonly string[]): boolean {
  return roles.some((role) => {
    const r = normalizedRole(role);
    return r === "owner" || r === "super_admin";
  });
}

export function isAdminOrOwnerRole(roles: readonly string[]): boolean {
  return roles.some((role) => {
    const r = normalizedRole(role);
    return r === "owner" || r === "super_admin" || r === "admin";
  });
}

export function isPrivilegedRole(role: string | null | undefined): boolean {
  const r = normalizedRole(role);
  return r === "owner" || r === "super_admin" || r === "admin";
}

export function getAssignableRolesForCaller(callerRoles: readonly string[]): readonly AppRole[] {
  return isOwnerRole(callerRoles) ? assignableRoles : (["employee"] as const);
}

export function canManageTargetAccount(params: {
  callerRoles: readonly string[];
  callerUserId?: string | null;
  targetUserId?: string | null;
  targetRoles: readonly string[];
}): { allowed: boolean; reason?: string } {
  const { callerRoles, callerUserId, targetUserId, targetRoles } = params;
  if (!isAdminOrOwnerRole(callerRoles)) {
    return { allowed: false, reason: "Owner or Admin access required." };
  }

  const callerIsOwner = isOwnerRole(callerRoles);
  const targetHasOwner = targetRoles.some((r) => {
    const norm = normalizedRole(r);
    return norm === "owner" || norm === "super_admin";
  });
  const targetHasAdmin = targetRoles.some((r) => normalizedRole(r) === "admin");

  if (targetHasOwner && !callerIsOwner) {
    return { allowed: false, reason: "Only the Owner can edit or manage an Owner account." };
  }

  if (targetHasAdmin && !callerIsOwner) {
    if (callerUserId && targetUserId && callerUserId === targetUserId) {
      return {
        allowed: false,
        reason: "Admins cannot modify their own Admin role here. Use My Profile for personal details or contact the Owner.",
      };
    }
    return { allowed: false, reason: "Only the Owner can edit or remove another Admin account." };
  }

  return { allowed: true };
}

export function canAssignTargetRole(
  callerRoles: readonly string[],
  nextRole: string
): { allowed: boolean; reason?: string } {
  if (!isAdminOrOwnerRole(callerRoles)) {
    return { allowed: false, reason: "Owner or Admin access required." };
  }
  if (isPrivilegedRole(nextRole) && !isOwnerRole(callerRoles)) {
    return { allowed: false, reason: "Only the Owner can assign or promote to the Admin role." };
  }
  return { allowed: true };
}

export function canRemoveTargetRole(params: {
  callerRoles: readonly string[];
  callerUserId?: string | null;
  targetUserId?: string | null;
  targetRoleToRemove: string;
}): { allowed: boolean; reason?: string } {
  const { callerRoles, callerUserId, targetUserId, targetRoleToRemove } = params;
  if (!isAdminOrOwnerRole(callerRoles)) {
    return { allowed: false, reason: "Owner or Admin access required." };
  }

  const callerIsOwner = isOwnerRole(callerRoles);
  const roleNorm = normalizedRole(targetRoleToRemove);

  if (isPrivilegedRole(roleNorm) && !callerIsOwner) {
    return { allowed: false, reason: "Only the Owner can remove an Admin or Owner role." };
  }

  if (
    callerIsOwner &&
    (roleNorm === "owner" || roleNorm === "super_admin") &&
    callerUserId &&
    targetUserId &&
    callerUserId === targetUserId
  ) {
    return { allowed: false, reason: "Owner cannot remove their own Owner role." };
  }

  return { allowed: true };
}
