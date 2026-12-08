export interface ProjectManagerIdentity {
  name: string;
  email: string;
  phone: string;
  userId: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extracts project manager identity without falling back to a default manager,
 * so unassigned projects remain clearly unassigned for RBAC and Admin reporting.
 */
export function extractProjectManagerIdentity(
  raw: string | null | undefined,
): ProjectManagerIdentity {
  if (!raw || !raw.trim()) {
    return { name: "", email: "", phone: "", userId: "" };
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        name?: string;
        email?: string;
        phone?: string;
        user_id?: string;
        userId?: string;
      };
      return {
        name: (parsed.name || "").trim(),
        email: (parsed.email || "").trim().toLowerCase(),
        phone: (parsed.phone || "").trim(),
        userId: (parsed.user_id || parsed.userId || "").trim(),
      };
    } catch {
      // Fall through to plain-string handling.
    }
  }

  if (UUID_REGEX.test(trimmed)) {
    return { name: "", email: "", phone: "", userId: trimmed };
  }
  if (trimmed.includes("@")) {
    return { name: "", email: trimmed.toLowerCase(), phone: "", userId: "" };
  }
  return { name: trimmed, email: "", phone: "", userId: "" };
}

export function isProjectManagerMatch(params: {
  projectManagerRaw: string | null | undefined;
  userId?: string | null;
  userEmail?: string | null;
  userNames?: readonly (string | null | undefined)[];
}): boolean {
  const { projectManagerRaw, userId, userEmail, userNames = [] } = params;
  const pm = extractProjectManagerIdentity(projectManagerRaw);

  if (pm.userId && userId && pm.userId === userId) return true;
  if (pm.email && userEmail && pm.email === userEmail.trim().toLowerCase()) return true;

  if (pm.name) {
    const pmNameNorm = pm.name.toLowerCase();
    for (const candidate of userNames) {
      if (candidate && candidate.trim().toLowerCase() === pmNameNorm) {
        return true;
      }
    }
  }

  return false;
}

export function isTaskAssignedToUser(params: {
  assignedTo?: string | null;
  assignedToEmail?: string | null;
  userId?: string | null;
  userEmail?: string | null;
}): boolean {
  const { assignedTo, assignedToEmail, userId, userEmail } = params;
  if (assignedTo && userId && assignedTo === userId) return true;
  if (
    assignedToEmail &&
    userEmail &&
    assignedToEmail.trim().toLowerCase() === userEmail.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export function isProjectVisibleToUser(params: {
  isAdmin: boolean;
  projectId: string;
  projectManagerRaw: string | null | undefined;
  userId?: string | null;
  userEmail?: string | null;
  userNames?: readonly (string | null | undefined)[];
  assignedTaskProjectIds?: ReadonlySet<string>;
  assignedDeptProjectIds?: ReadonlySet<string>;
}): boolean {
  const {
    isAdmin,
    projectId,
    projectManagerRaw,
    userId,
    userEmail,
    userNames,
    assignedTaskProjectIds,
    assignedDeptProjectIds,
  } = params;

  if (isAdmin) return true;
  if (assignedTaskProjectIds?.has(projectId)) return true;
  if (assignedDeptProjectIds?.has(projectId)) return true;

  return isProjectManagerMatch({
    projectManagerRaw,
    userId,
    userEmail,
    userNames,
  });
}

