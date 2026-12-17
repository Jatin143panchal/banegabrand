import { fireEvent, render, screen, waitFor, within, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AddLeadDialog } from "@/components/AddLeadDialog";
import { checkLeadRecipient } from "@/lib/followups";

const { from, user } = vi.hoisted(() => ({ from: vi.fn(), user: { id: "" } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
afterEach(() => { cleanup(); from.mockReset(); });

it.each(["admin", "employee"])("saves a self-created lead for %s without querying pending calls", async id => {
  user.id = id;
  const onCreated = vi.fn();
  const insert = vi.fn(() => ({
    select: () => ({ single: async () => ({ data: { id: "new", stage: "new" }, error: null }) }),
  }));
  from.mockReturnValue({ insert });
  render(<AddLeadDialog dialogOpen setDialogOpen={vi.fn()} leads={[]} openLeadDetail={vi.fn()} onCreated={onCreated} />);
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Name *"), { target: { value: "Test" } });
  fireEvent.change(dialog.getByLabelText("Email *"), { target: { value: "test@example.com" } });
  fireEvent.click(dialog.getByRole("button", { name: "Add Lead" }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  expect(from).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ assigned_to: id, user_id: id }));
});

it("still blocks assignment to a recipient with a due follow-up", async () => {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(),
    limit: async () => ({ data: [{ id: "due" }], error: null }),
  };
  from.mockReturnValue(query);
  await expect(checkLeadRecipient("employee")).rejects.toThrow("Assignment blocked");
  expect(query.eq).toHaveBeenCalledWith("assigned_to", "employee");
});
