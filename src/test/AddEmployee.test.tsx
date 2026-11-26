import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddEmployee } from "@/components/AddEmployee";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    from: vi.fn(() => ({ update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) })),
  },
}));

async function submitAccount() {
  const created = vi.fn();
  render(<AddEmployee onCreated={created} />);
  fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test User" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.test" } });
  fireEvent.change(screen.getByLabelText("Login password"), { target: { value: "test-only-password" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create account" })); });
  return created;
}

describe("employee account creation", () => {
  it("creates an employee by default and refreshes the directory", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: { id: "test" }, error: null });
    const created = await submitAccount();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(supabase.functions.invoke).toHaveBeenCalledWith("create-employee", { body: {
      name: "Test User", email: "test@example.test", password: "test-only-password", role: "employee",
    } });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("keeps the form open when creation fails", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: null, error: new Error("Email already registered") });
    const created = await submitAccount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Email already registered");
    expect(created).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Full name")).toHaveValue("Test User");
  });
  it("sends department when provided", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: { id: "emp-1" }, error: null });
    const created = vi.fn();
    render(<AddEmployee onCreated={created} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test User" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "dept@example.test" } });
    fireEvent.change(screen.getByLabelText("Login password"), { target: { value: "test-only-password" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Department" }));
    fireEvent.click(screen.getByRole("option", { name: "Sales" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create account" })); });
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(supabase.functions.invoke).toHaveBeenCalledWith("create-employee", { body: {
      name: "Test User", email: "dept@example.test", password: "test-only-password", role: "employee", department: "Sales",
    } });
  });
  it("toggles password visibility", () => {
    render(<AddEmployee onCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
    const passwordInput = screen.getByLabelText("Login password");
    expect(passwordInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("restricts Admin creation to Owner when canAssignAdminRole is false", () => {
    render(<AddEmployee onCreated={vi.fn()} canAssignAdminRole={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
    expect(screen.getByText("Only the Owner can create Admin accounts.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox", { name: "Role" }));
    expect(screen.queryByRole("option", { name: "Admin" })).toBeNull();
    expect(screen.getByRole("option", { name: "Employee" })).toBeInTheDocument();
  });

  it("allows Owner to create Admin accounts when canAssignAdminRole is true", () => {
    render(<AddEmployee onCreated={vi.fn()} canAssignAdminRole />);
    fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
    expect(screen.queryByText("Only the Owner can create Admin accounts.")).toBeNull();
    fireEvent.click(screen.getByRole("combobox", { name: "Role" }));
    expect(screen.getByRole("option", { name: "Admin" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Employee" })).toBeInTheDocument();
  });
});
