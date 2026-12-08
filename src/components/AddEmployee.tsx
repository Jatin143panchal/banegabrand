import { assignableRoles, employeeDepartments } from "@/lib/roles";
import { DepartmentMultiSelect } from "@/components/DepartmentMultiSelect";
import { parseDepartments } from "@/lib/adminDashboard";
import { useState, type FormEvent } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Eye, EyeOff, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function AddEmployee({ onCreated, canAssignAdminRole = false }: { onCreated: () => void; canAssignAdminRole?: boolean }) {
  const allowedRoles = canAssignAdminRole ? assignableRoles : (["employee"] as const);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState("employee");
  const [department, setDepartment] = useState("");
  const [extraDepartments, setExtraDepartments] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  function toggle(next: boolean) {
    if (saving) return;
    setRole("employee");
    setDepartment("");
    setExtraDepartments("");
    setShowPassword(false);
    setMessage("");
    setOpen(next);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const mergedDepartments = parseDepartments(
      [department, extraDepartments].filter(Boolean).join(", "),
    ).join(", ");
    setSaving(true);
    setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("create-employee", {
        body: {
          name: fields.get("name"),
          email: fields.get("email"),
          password: fields.get("password"),
          role,
          ...(mergedDepartments ? { department: mergedDepartments } : {}),
        },
      });
      if (error) {
        const details = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
        if (error instanceof FunctionsHttpError && error.context.status === 404) {
          throw new Error("Employee creation is unavailable. Deploy create-employee to the connected Supabase project.");
        }
        if (error.name === "FunctionsFetchError") {
          throw new Error("Could not reach employee creation. Check your connection and the create-employee deployment, then refresh the employee list before retrying.");
        }
        throw new Error(details?.error || error.message);
      }
      if (mergedDepartments && data?.id) {
        await supabase.from("profiles").update({ department: mergedDepartments }).eq("user_id", data.id);
      }
      setOpen(false);
      onCreated();
      toast.success("Employee account created");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add employee.");
    } finally {
      setSaving(false);
    }
  }
  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger asChild><Button><UserPlus className="mr-2 h-4 w-4" />Add Employee</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>Add employee</DialogTitle><DialogDescription>Create a CRM login and assign access.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2"><Label htmlFor="employee-name">Full name</Label><Input id="employee-name" name="name" required maxLength={120} /></div>
        <div className="grid gap-2"><Label htmlFor="employee-email">Email</Label><Input id="employee-email" name="email" type="email" required maxLength={254} /></div>
        <div className="grid gap-2">
          <Label htmlFor="employee-password">Login password</Label>
          <div className="relative">
            <Input id="employee-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={72} required className="pr-11" />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(v => !v)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground">
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div className="grid gap-2"><Label htmlFor="employee-role">Role</Label><Select value={role} onValueChange={setRole}>
          <SelectTrigger id="employee-role"><SelectValue /></SelectTrigger><SelectContent>{allowedRoles.map(value => <SelectItem key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</SelectItem>)}</SelectContent>
        </Select>
        {!canAssignAdminRole && <p className="text-xs text-muted-foreground">Only the Owner can create Admin accounts.</p>}
        </div>
        <div className="grid gap-2"><Label htmlFor="employee-department">Department</Label><Select value={department} onValueChange={setDepartment}>
          <SelectTrigger id="employee-department"><SelectValue placeholder="Select department" /></SelectTrigger>
          <SelectContent>{employeeDepartments.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
        </Select></div>
        <div className="grid gap-1">
          <Label className="text-xs text-muted-foreground">Additional Departments (optional)</Label>
          <DepartmentMultiSelect
            value={extraDepartments}
            onChange={setExtraDepartments}
            excludeDepartments={department ? [department] : []}
          />
        </div>
        {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={() => toggle(false)}>Cancel</Button><Button disabled={saving}>{saving ? "Creating..." : "Create account"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
