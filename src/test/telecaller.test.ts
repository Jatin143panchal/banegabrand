import { describe, expect, it } from "vitest";
import { assignableRoles, canOpenCrmPage, formatRoleLabel, formatStatusLabel } from "@/lib/roles";

describe("assignable CRM roles", () => {
  it("excludes telecaller and includes employee and admin", () => {
    expect(assignableRoles).toEqual(["employee", "admin"]);
    expect(assignableRoles).not.toContain("telecaller");
  });

  it("formats role and status labels for human readability", () => {
    expect(formatRoleLabel("hr_manager")).toBe("HR Manager");
    expect(formatRoleLabel("tl")).toBe("Team Lead");
    expect(formatStatusLabel("on_leave")).toBe("On Leave");
    expect(formatStatusLabel("not_started")).toBe("Not Started");
  });

  it.each(["/leads", "/my-tasks", "/projects", "/settings", "/admin/users", "/profile"])("allows %s for employee and admin", path => {
    expect(canOpenCrmPage(["employee"], path)).toBe(true);
    expect(canOpenCrmPage(["admin"], path)).toBe(true);
  });
});
