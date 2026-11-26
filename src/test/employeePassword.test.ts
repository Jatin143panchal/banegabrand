import { describe, expect, it, vi } from "vitest";
import { updateEmployeePassword, validateOptionalPassword } from "@/lib/employeePassword";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn() } },
}));

describe("admin employee password update", () => {
  it("validates optional password length", () => {
    expect(validateOptionalPassword("")).toBeNull();
    expect(validateOptionalPassword("short")).toBe("Password must be 8 to 72 characters.");
    expect(validateOptionalPassword("a".repeat(73))).toBe("Password must be 8 to 72 characters.");
    expect(validateOptionalPassword("ValidPass@1")).toBeNull();
  });

  it("invokes update-employee-password edge function with user_id and password", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: { ok: true }, error: null });
    await updateEmployeePassword("user-123", "NewPass@123");
    expect(supabase.functions.invoke).toHaveBeenCalledWith("update-employee-password", {
      body: { user_id: "user-123", password: "NewPass@123" },
    });
  });

  it("surfaces errors returned by the edge function", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({
      data: null,
      error: new Error("Admin access required."),
    });
    await expect(updateEmployeePassword("user-123", "NewPass@123")).rejects.toThrow("Admin access required.");
  });
});
