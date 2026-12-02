import {
  assignableRoles as ROLES,
  canAssignTargetRole,
  canManageTargetAccount,
  employeeDepartments,
  formatRoleLabel,
  formatStatusLabel,
  getAssignableRolesForCaller,
} from "@/lib/roles";
import { updateEmployeePassword, validateOptionalPassword } from "@/lib/employeePassword";
import { fetchAssignedLeadTotalsWithFallback, updateEmployeeWithFallback } from "@/lib/supabaseFallbacks";
import { AddEmployee } from "@/components/AddEmployee";
import { useConfirm } from "@/components/ConfirmDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useIsOwner, useIsOwnerOrAdmin, useUserRoles, AppRole } from "@/hooks/useAdmin";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, Pencil, Search, Users, Bell, Trash2 } from "lucide-react";

const STATUSES = ["active", "inactive", "on_leave"];

interface Profile {
  primary_role: string;
  id: string;
  user_id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
  department: string | null;
  job_title: string | null;
  employee_status: string | null;
  admin_notes: string | null;
  avatar_url: string | null;
  created_at: string;
}


type PageRequest<T> = (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>;

async function visitPages<T>(request: PageRequest<T>, consume: (rows: T[]) => void) {
  const size = 500;
  for (let offset = 0; ; ) {
    const { data, error } = await request(offset, offset + size - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return;
    consume(data);
    if (data.length < size) return;
    offset += data.length;
  }
}

async function readPages<T>(request: PageRequest<T>) {
  const result: T[] = [];
  await visitPages(request, rows => result.push(...rows));
  return result;
}

export default function AllUsers() {
  const { data: canManage = false, isLoading: authLoading } = useIsOwnerOrAdmin();
  const { data: isOwner = false } = useIsOwner();
  const { data: callerRoles = [] } = useUserRoles();
  const editableRoles = getAssignableRolesForCaller(callerRoles);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [deleting, setDeleting] = useState(false);
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const [directory, setDirectory] = useState("all");
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [assignedOnly, setAssignedOnly] = useState(false);
  const [selected, setSelected] = useState<Profile | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    display_name: "", phone: "", department: "", job_title: "",
    employee_status: "active", admin_notes: "", role: "employee" as string,
  });
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMsg, setNotifMsg] = useState("");
  const [sendingNotif, setSendingNotif] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => { setTerm(search.trim()); setPage(0); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const profiles = useQuery({
    queryKey: ["employee-directory", user?.id, "profiles"],
    enabled: canManage,
    queryFn: ({ signal }) => readPages((from, to) =>
      supabase.from("profiles").select("*").order("user_id").range(from, to).abortSignal(signal)),
  });
  const roles = useQuery({
    queryKey: ["employee-directory", user?.id, "roles"],
    enabled: canManage,
    queryFn: ({ signal }) => readPages((from, to) =>
      supabase.from("user_roles").select("user_id,role").order("user_id").order("role").range(from, to).abortSignal(signal)),
  });
  const assignments = useQuery({
    queryKey: ["employee-directory", user?.id, "assignments"],
    enabled: canManage,
    queryFn: ({ signal }) => fetchAssignedLeadTotalsWithFallback(signal),
  });
  const adminIds = useMemo(() => new Set((roles.data ?? []).filter(r => r.role === "admin").map(r => r.user_id)), [roles.data]);
  const rolesByUserMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of roles.data ?? []) {
      const current = map.get(row.user_id) ?? [];
      current.push(row.role);
      map.set(row.user_id, current);
    }
    return map;
  }, [roles.data]);
  const employees = useMemo(() => {
    const primaryRoles = new Map<string, string>();
    const priority = ["owner", "admin", "hr_manager", "tl", "employee", "user"];
    for (const { user_id, role } of roles.data ?? []) {
      const current = primaryRoles.get(user_id);
      if (!current || priority.indexOf(role) < priority.indexOf(current)) primaryRoles.set(user_id, role);
    }
    const rows = (profiles.data ?? []).map(p => ({
      ...p, primary_role: roles.data ? primaryRoles.get(p.user_id) ?? "employee" : "Unknown",
      assigned_leads: assignments.data ? assignments.data.get(p.user_id) ?? 0 : null, hasProfile: true,
    }));
    if (profiles.data) {
      const ids = new Set(rows.map(p => p.user_id));
      for (const id of new Set([...(assignments.data?.keys() ?? []), ...adminIds])) {
        if (!ids.has(id)) rows.push({
          id, user_id: id, display_name: (adminIds.has(id) ? "Admin " : "Assignee ") + id, email: null, avatar_url: null,
          admin_notes: null, phone: null, department: null, job_title: null, employee_status: null,
          updated_at: null, created_at: null, primary_role: primaryRoles.get(id) ?? "Unknown",
          assigned_leads: assignments.data ? assignments.data.get(id) ?? 0 : null, hasProfile: false,
        });
      }
    }
    return rows.sort((a, b) => (b.assigned_leads ?? 0) - (a.assigned_leads ?? 0) ||
      (a.display_name || a.email || a.user_id).localeCompare(b.display_name || b.email || b.user_id));
  }, [profiles.data, roles.data, assignments.data, adminIds]);

  const matching = useMemo(() => {
    const needle = term.toLowerCase();
    return employees.filter(p => (directory !== "admins" || adminIds.has(p.user_id)) &&
      (!assignedOnly || (p.assigned_leads ?? 0) > 0) &&
      (filterRole === "all" || p.primary_role === filterRole) &&
      (!needle || [p.display_name, p.email, p.department, p.phone].some(v => v?.toLowerCase().includes(needle))));
  }, [employees, assignedOnly, filterRole, term, directory, adminIds]);
  const lastPage = Math.max(0, Math.ceil(matching.length / 25) - 1);
  const visiblePage = Math.min(page, lastPage);
  const filtered = matching.slice(visiblePage * 25, (visiblePage + 1) * 25);
  const counts = profiles.data ? [
    profiles.data.length, roles.data ? employees.filter(p => p.hasProfile && p.primary_role === "employee").length : null,
    profiles.data.filter(p => (p.employee_status ?? "active") === "active").length,
  ] : null;
  const loading = profiles.isLoading || (assignedOnly && assignments.isLoading) || ((directory === "admins" || filterRole !== "all") && roles.isLoading);
  const failed = [profiles, roles, assignments].filter(query => query.isError);
  const refresh = () => {
    for (const key of ["employee-directory", "employee-directory-stats", "user_roles", "all_profiles", "all_user_roles"]) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };
  const canDelete = (id: string) => {
    const targetRoles = rolesByUserMap.get(id);
    return isOwner && id !== user?.id && !!targetRoles?.length &&
      targetRoles.every(role => ["employee", "user", "telecaller"].includes(role));
  };
  const deleteEmployee = async (p: Profile) => {
    if (deleting || !canDelete(p.user_id)) return;
    const confirmed = await confirm({
      title: `Delete ${p.display_name || p.email || "employee"}?`,
      description: "This permanently removes their login and profile. Their assigned leads become unassigned. The CRM transfers their leads, contacts, deals and activities to you and keeps lead history.",
      confirmLabel: "Delete employee",
      destructive: true,
    });
    if (!confirmed) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc("delete_employee", { _user_id: p.user_id });
      if (error) throw new Error(error.message);
      refresh();
      qc.removeQueries({ queryKey: ["leads-last-full-sync"] });
      toast.success("Employee deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete employee");
    } finally {
      setDeleting(false);
    }
  };
  const openEdit = (p: Profile) => {
    const targetRoles = rolesByUserMap.get(p.user_id) ?? [p.primary_role];
    const permission = canManageTargetAccount({
      callerRoles,
      callerUserId: user?.id,
      targetUserId: p.user_id,
      targetRoles,
    });
    if (!permission.allowed) {
      toast.error(permission.reason || "Only the Owner can edit or manage Admin accounts.");
      return;
    }
    setSelected(p);
    setEditForm({
      display_name: p.display_name || "",
      phone: p.phone || "",
      department: p.department || "",
      job_title: p.job_title || "",
      employee_status: p.employee_status || "active",
      admin_notes: p.admin_notes || "",
      role: p.primary_role === "telecaller" ? "employee" : (p.primary_role || "employee"),
    });
    setNewPassword("");
    setShowPassword(false);
    setEditOpen(true);
  };

  const saveUser = async () => {
    if (!selected || savingUser) return;
    const targetRoles = rolesByUserMap.get(selected.user_id) ?? [selected.primary_role];
    const managePerm = canManageTargetAccount({
      callerRoles,
      callerUserId: user?.id,
      targetUserId: selected.user_id,
      targetRoles,
    });
    if (!managePerm.allowed) {
      return toast.error(managePerm.reason || "Only the Owner can edit or manage Admin accounts.");
    }

    const passwordErr = validateOptionalPassword(newPassword);
    if (passwordErr) return toast.error(passwordErr);

    setSavingUser(true);
    try {
      const roleChanged = editForm.role !== selected.primary_role && ROLES.includes(editForm.role as AppRole);
      if (roleChanged) {
        const assignPerm = canAssignTargetRole(callerRoles, editForm.role);
        if (!assignPerm.allowed) {
          return toast.error(assignPerm.reason || "Only the Owner can assign Admin access.");
        }
      }

      const profileChanged =
        editForm.display_name !== (selected.display_name || "") ||
        editForm.phone !== (selected.phone || "") ||
        editForm.department !== (selected.department || "") ||
        editForm.job_title !== (selected.job_title || "") ||
        editForm.employee_status !== (selected.employee_status || "active") ||
        editForm.admin_notes !== (selected.admin_notes || "");

      if (profileChanged || roleChanged) {
        try {
          await updateEmployeeWithFallback({
            userId: selected.user_id,
            profile: editForm,
            role: roleChanged ? (editForm.role as AppRole) : undefined,
            profileChanged,
            callerRoles,
            callerUserId: user?.id,
            targetRoles,
          });
        } catch (updateError) {
          refresh();
          return toast.error(updateError instanceof Error ? updateError.message : "Could not update employee");
        }
      }

      if (newPassword) {
        try {
          await updateEmployeePassword(selected.user_id, newPassword);
        } catch (passwordError) {
          refresh();
          return toast.error(passwordError instanceof Error ? passwordError.message : "Could not update password.");
        }
      }

      toast.success(newPassword ? "User & password updated" : "User updated");
      setNewPassword("");
      setEditOpen(false);
      setSelected(null);
      refresh();
    } finally {
      setSavingUser(false);
    }
  };

  const sendNotification = async () => {
    if (!selected || !notifTitle.trim() || sendingNotif) return;
    setSendingNotif(true);
    try {
      const { error } = await supabase.from("notifications").insert({
        user_id: selected.user_id, title: notifTitle.trim(), message: notifMsg.trim() || null, type: "info",
      });
      if (error) return toast.error(error.message);
      toast.success("Notification sent");
      setNotifTitle(""); setNotifMsg(""); setNotifOpen(false);
    } finally {
      setSendingNotif(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!canManage) {
    return (
      <Card className="max-w-lg mx-auto mt-12">
        <CardContent className="p-8 text-center text-muted-foreground">
          Only Admin can view all users.
        </CardContent>
      </Card>
    );
  }


  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Users className="h-7 w-7" /> Employees
        </h1>
        <p className="text-muted-foreground">
          {isOwner
            ? "Manage all Owner, Admin, and Employee accounts and CRM access."
            : "Manage Employee accounts. Only the Owner can create, edit, remove, or change passwords for Admin accounts."}
        </p></div>
        <AddEmployee canAssignAdminRole={isOwner} onCreated={() => { setPage(0); setSearch(""); setTerm(""); setFilterRole("all"); setAssignedOnly(false); refresh(); }} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {["Total signups", "Employees", "Active"].map((label, i) => <Card key={label}><CardContent className="p-4"><p className="text-2xl font-bold">{counts?.[i] ?? "..."}</p><p className="text-xs text-muted-foreground">{label}</p></CardContent></Card>)}
      </div>
      <Tabs value={directory} onValueChange={value => {
        setDirectory(value);
        setPage(0);
        setFilterRole("all");
        setAssignedOnly(false);
        setSearch("");
        setTerm("");
      }}>
        <TabsList aria-label="Employee directory">
          <TabsTrigger value="all">All accounts</TabsTrigger>
          <TabsTrigger value="admins">Admins{roles.data && ` (${adminIds.size})`}</TabsTrigger>
        </TabsList>
        <TabsContent value={directory}>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search name, email, phone..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Button variant={assignedOnly ? "secondary" : "outline"} aria-pressed={assignedOnly} onClick={() => { setAssignedOnly(!assignedOnly); setPage(0); }}>
              With assigned leads
            </Button>
            {directory === "all" && <Select value={filterRole} onValueChange={v => { setFilterRole(v); setPage(0); }}>
              <SelectTrigger className="w-40"><SelectValue placeholder="Role" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                {ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead className="text-right">Assigned Leads</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map(p => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar className="h-8 w-8">
                        {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                        <AvatarFallback>{(p.display_name || "?").slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium text-sm">{p.display_name?.trim() || p.email || "Unnamed"}</p>
                        {p.job_title && <p className="text-xs text-muted-foreground">{p.job_title}</p>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{p.assigned_leads?.toLocaleString() ?? "..."}</TableCell>
                  <TableCell className="text-sm">{p.email || "—"}</TableCell>
                  <TableCell><Badge variant="outline">{formatRoleLabel(p.primary_role)}</Badge></TableCell>
                  <TableCell className="text-sm">{p.department || "—"}</TableCell>
                  <TableCell>
                    <Badge variant={p.employee_status === "active" ? "default" : "secondary"}>
                      {p.hasProfile || p.employee_status ? formatStatusLabel(p.employee_status || "active") : "-"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {p.created_at ? new Date(p.created_at).toLocaleDateString() : "-"}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {(() => {
                        const targetRoles = rolesByUserMap.get(p.user_id) ?? [p.primary_role];
                        const managePerm = canManageTargetAccount({
                          callerRoles,
                          callerUserId: user?.id,
                          targetUserId: p.user_id,
                          targetRoles,
                        });
                        return (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            disabled={!p.hasProfile || !roles.data || !managePerm.allowed}
                            title={!managePerm.allowed ? managePerm.reason : "Edit user"}
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.display_name || p.email || "user"}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        );
                      })()}
                      {canDelete(p.user_id) && (
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete employee"
                          disabled={deleting} onClick={() => void deleteEmployee(p)} aria-label={`Delete ${p.display_name || p.email || "employee"}`}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setSelected(p); setNotifOpen(true); }} aria-label={`Notify ${p.display_name || p.email || "user"}`}>
                        <Bell className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {failed.length > 0 && <TableRow><TableCell colSpan={8} role="alert">{failed.map(q => q.error?.message).join(" / ")} <Button variant="link" onClick={() => failed.forEach(q => void q.refetch())}>Retry</Button></TableCell></TableRow>}
              {loading && <TableRow><TableCell colSpan={8}>Loading employees...</TableCell></TableRow>}
              {!failed.length && !loading && filtered.length === 0 && (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">{directory === "admins" && !adminIds.size ? "No admins yet. Edit an employee and assign the Admin role." : "No matching accounts"}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <div className="mt-4 flex items-center justify-between gap-3"><span className="text-sm text-muted-foreground">{profiles.data ? matching.length : "..."} matching accounts</span><div className="flex gap-2"><Button variant="outline" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Previous</Button><Button variant="outline" disabled={visiblePage >= lastPage} onClick={() => setPage(visiblePage + 1)}>Next</Button></div></div>
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit User — {selected?.email}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label>Display Name</Label>
              <Input value={editForm.display_name} onChange={e => setEditForm({ ...editForm, display_name: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>Email (signup)</Label>
              <Input value={selected?.email || ""} disabled className="bg-muted" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>Phone</Label>
                <Input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label>Role</Label>
                <Select value={editForm.role} onValueChange={v => setEditForm({ ...editForm, role: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {!editableRoles.includes(editForm.role as AppRole) && (
                      <SelectItem value={editForm.role}>{formatRoleLabel(editForm.role)}</SelectItem>
                    )}
                    {editableRoles.map(r => <SelectItem key={r} value={r}>{formatRoleLabel(r)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>Department</Label>
                <Select
                  value={editForm.department || "none"}
                  onValueChange={v => setEditForm({ ...editForm, department: v === "none" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not Assigned</SelectItem>
                    {editForm.department && !employeeDepartments.some(d => d === editForm.department) && (
                      <SelectItem value={editForm.department}>{editForm.department}</SelectItem>
                    )}
                    {employeeDepartments.map(dept => (
                      <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Job Title</Label>
                <Input value={editForm.job_title} onChange={e => setEditForm({ ...editForm, job_title: e.target.value })} placeholder="Executive..." />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Status</Label>
              <Select value={editForm.employee_status} onValueChange={v => setEditForm({ ...editForm, employee_status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{STATUSES.map(s => <SelectItem key={s} value={s}>{formatStatusLabel(s)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-employee-password">New Password (optional)</Label>
              <div className="relative">
                <Input
                  id="edit-employee-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Leave blank to keep current password"
                  className="pr-11"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">8–72 characters. Leave empty if you do not want to change the password.</p>
            </div>
            <div className="grid gap-2">
              <Label>Admin Notes</Label>
              <Textarea value={editForm.admin_notes} onChange={e => setEditForm({ ...editForm, admin_notes: e.target.value })} rows={3} placeholder="Internal notes about this user..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={savingUser} onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button disabled={savingUser} onClick={saveUser}>{savingUser ? "Saving..." : "Save Changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Notify {selected?.display_name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Title</Label><Input value={notifTitle} onChange={e => setNotifTitle(e.target.value)} /></div>
            <div><Label>Message</Label><Textarea value={notifMsg} onChange={e => setNotifMsg(e.target.value)} rows={4} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={sendingNotif} onClick={() => setNotifOpen(false)}>Cancel</Button>
            <Button disabled={!notifTitle.trim() || sendingNotif} onClick={sendNotification}>{sendingNotif ? "Sending..." : "Send"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
