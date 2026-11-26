import { describe, expect, it } from "vitest";
import {
  canAssignTargetRole,
  canManageTargetAccount,
  canRemoveTargetRole,
  getAssignableRolesForCaller,
  isOwnerRole,
  isPrivilegedRole,
} from "@/lib/roles";

describe("Owner vs Admin RBAC hierarchy", () => {
  it("recognizes owner and privileged roles properly", () => {
    expect(isOwnerRole(["owner"])).toBe(true);
    expect(isOwnerRole(["super_admin"])).toBe(true);
    expect(isOwnerRole(["admin"])).toBe(false);
    expect(isOwnerRole(["employee"])).toBe(false);

    expect(isPrivilegedRole("owner")).toBe(true);
    expect(isPrivilegedRole("admin")).toBe(true);
    expect(isPrivilegedRole("employee")).toBe(false);
    expect(isPrivilegedRole("tl")).toBe(false);
  });

  it("allows only owner to assign Admin role", () => {
    expect(getAssignableRolesForCaller(["owner"])).toEqual(["employee", "admin"]);
    expect(getAssignableRolesForCaller(["admin"])).toEqual(["employee"]);

    expect(canAssignTargetRole(["owner"], "admin")).toEqual({ allowed: true });
    expect(canAssignTargetRole(["admin"], "employee")).toEqual({ allowed: true });
    expect(canAssignTargetRole(["admin"], "admin").allowed).toBe(false);
    expect(canAssignTargetRole(["employee"], "employee").allowed).toBe(false);
  });

  it("prevents an Admin from editing or removing another Admin or Owner", () => {
    expect(
      canManageTargetAccount({
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetUserId: "admin-2",
        targetRoles: ["admin"],
      }).allowed
    ).toBe(false);

    expect(
      canManageTargetAccount({
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetUserId: "owner-1",
        targetRoles: ["owner"],
      }).allowed
    ).toBe(false);

    expect(
      canManageTargetAccount({
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetUserId: "emp-1",
        targetRoles: ["employee"],
      }).allowed
    ).toBe(true);
  });

  it("allows Owner to edit, promote, or remove Admins while guarding Owner self-removal", () => {
    expect(
      canManageTargetAccount({
        callerRoles: ["owner"],
        callerUserId: "owner-1",
        targetUserId: "admin-2",
        targetRoles: ["admin"],
      }).allowed
    ).toBe(true);

    expect(
      canRemoveTargetRole({
        callerRoles: ["owner"],
        callerUserId: "owner-1",
        targetUserId: "admin-2",
        targetRoleToRemove: "admin",
      }).allowed
    ).toBe(true);

    expect(
      canRemoveTargetRole({
        callerRoles: ["admin"],
        callerUserId: "admin-1",
        targetUserId: "admin-2",
        targetRoleToRemove: "admin",
      }).allowed
    ).toBe(false);

    expect(
      canRemoveTargetRole({
        callerRoles: ["owner"],
        callerUserId: "owner-1",
        targetUserId: "owner-1",
        targetRoleToRemove: "owner",
      }).allowed
    ).toBe(false);
  });
});
