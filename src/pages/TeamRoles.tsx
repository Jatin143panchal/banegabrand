import {
  canAssignTargetRole,
  canManageTargetAccount,
  canRemoveTargetRole,
  formatRoleLabel,
  getAssignableRolesForCaller,
} from "@/lib/roles";
import { setPrimaryRoleWithFallback } from "@/lib/supabaseFallbacks";
import { useAuth } from "@/contexts/AuthContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useIsOwner, useIsOwnerOrAdmin, useUserRoles, AppRole } from "@/hooks/useAdmin";

const roleColor: Record<string, string> = {
  admin: "bg-red-500/10 text-red-700 dark:text-red-300 font-semibold",
  employee: "bg-green-500/10 text-green-700 dark:text-green-300",
  // Fallbacks for any legacy rows in database
  owner: "bg-red-500/10 text-red-700 dark:text-red-300 font-semibold",
  tl: "bg-red-500/10 text-red-700 dark:text-red-300 font-semibold",
  hr_manager: "bg-green-500/10 text-green-700 dark:text-green-300",
  user: "bg-green-500/10 text-green-700 dark:text-green-300",
};

interface Profile { id: string; user_id: string; display_name: string | null; }
interface UserRole { id: string; user_id: string; role: AppRole; }

export default function TeamRoles() {
  const { user } = useAuth();
  const { data: isAdmin } = useIsOwnerOrAdmin();
  const { data: isOwner = false } = useIsOwner();
  const { data: callerRoles = [] } = useUserRoles();
  const editableRoles = getAssignableRolesForCaller(callerRoles);
  const qc = useQueryClient();
  const confirmAction = useConfirm();
  const [selected, setSelected] = useState<Record<string, AppRole>>({});

  const { data: profiles = [], isLoading: pl, isError: profilesError, refetch: refetchProfiles } = useQuery({
    queryKey: ["all_profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*");
      if (error) throw error;
      return data as Profile[];
    },
    enabled: isAdmin,
  });

  const { data: roles = [], isLoading: rl, isError: rolesError, refetch: refetchRoles } = useQuery({
    queryKey: ["all_user_roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("*");
      if (error) throw error;
      return data as UserRole[];
    },
    enabled: isAdmin,
  });

  const refreshRoles = () => {
    for (const key of ["all_user_roles", "user_roles", "employee-directory"]) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };

  const assign = useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: AppRole }) => {
      const targetRoles = roles.filter((r) => r.user_id === user_id).map((r) => r.role);
      const managePerm = canManageTargetAccount({ callerRoles, callerUserId: user?.id, targetUserId: user_id, targetRoles });
      if (!managePerm.allowed) throw new Error(managePerm.reason || "Only Owner can modify Admin accounts.");
      const assignPerm = canAssignTargetRole(callerRoles, role);
      if (!assignPerm.allowed) throw new Error(assignPerm.reason || "Only Owner can assign Admin role.");
      const exists = roles.find((r) => r.user_id === user_id && r.role === role);
      if (exists) throw new Error("Role already assigned");
      await setPrimaryRoleWithFallback(user_id, role);
    },
    onSuccess: () => { refreshRoles(); toast.success("Role assigned"); },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const row = roles.find((r) => r.id === id);
      if (row) {
        const perm = canRemoveTargetRole({
          callerRoles,
          callerUserId: user?.id,
          targetUserId: row.user_id,
          targetRoleToRemove: row.role,
        });
        if (!perm.allowed) throw new Error(perm.reason || "Only Owner can remove Admin or Owner roles.");
      }
      const { error } = await supabase.from("user_roles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { refreshRoles(); toast.success("Role removed"); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!isAdmin) {
    return (
      <Card className="max-w-lg mx-auto mt-12">
        <CardContent className="p-8 text-center space-y-2">
          <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground" />
          <p className="font-medium">Restricted</p>
          <p className="text-sm text-muted-foreground">Only Owners or Admins can manage team roles.</p>
        </CardContent>
      </Card>
    );
  }

  if (pl || rl) return <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (profilesError || rolesError) {
    return (
      <div role="alert" className="p-6 text-sm text-destructive flex items-center gap-3">
        <span>Could not load team members or roles.</span>
        <Button variant="outline" size="sm" onClick={() => { void refetchProfiles(); void refetchRoles(); }}>Retry</Button>
      </div>
    );
  }

  const rolesByUser = (uid: string) => roles.filter((r) => r.user_id === uid);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Team Roles</h1>
        <p className="text-muted-foreground">
          {isOwner
            ? "Owner access: assign or remove Owner, Admin, and Employee access."
            : "Admin access: manage Employee roles only. Admin and Owner accounts can only be modified by the Owner."}
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Members ({profiles.length})</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Current Roles</TableHead>
                <TableHead>Assign Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => {
                const userRoles = rolesByUser(p.user_id);
                const targetRoleList = userRoles.map((r) => r.role);
                const managePerm = canManageTargetAccount({
                  callerRoles,
                  callerUserId: user?.id,
                  targetUserId: p.user_id,
                  targetRoles: targetRoleList,
                });
                return (
                  <TableRow key={p.user_id}>
                    <TableCell className="font-medium">{p.display_name || "Unnamed"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {userRoles.length === 0 && <span className="text-xs text-muted-foreground">No roles</span>}
                        {userRoles.map((r) => {
                          const removePerm = canRemoveTargetRole({
                            callerRoles,
                            callerUserId: user?.id,
                            targetUserId: p.user_id,
                            targetRoleToRemove: r.role,
                          });
                          return (
                            <span key={r.id} className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded ${roleColor[r.role] || "bg-muted"}`}>
                              {formatRoleLabel(r.role)}
                              {removePerm.allowed && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${formatRoleLabel(r.role)} role from ${p.display_name || "user"}`}
                                  onClick={async () => {
                                    const ok = await confirmAction({
                                      title: `Remove ${formatRoleLabel(r.role)} role?`,
                                      description: `Remove ${formatRoleLabel(r.role)} access from ${p.display_name || "this member"}?`,
                                      confirmLabel: "Remove Role",
                                      destructive: true,
                                    });
                                    if (ok) remove.mutate(r.id);
                                  }}
                                  className="hover:opacity-70"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      {!managePerm.allowed ? (
                        <span className="text-xs text-muted-foreground" title={managePerm.reason}>
                          Owner managed
                        </span>
                      ) : (
                        <div className="flex gap-2">
                          <Select
                            value={selected[p.user_id] || ""}
                            onValueChange={(v) => setSelected({ ...selected, [p.user_id]: v as AppRole })}
                          >
                            <SelectTrigger className="w-36 h-8"><SelectValue placeholder="Pick role" /></SelectTrigger>
                            <SelectContent>
                              {editableRoles.map((r) => <SelectItem key={r} value={r}>{formatRoleLabel(r)}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            disabled={!selected[p.user_id] || assign.isPending}
                            onClick={() => assign.mutate({ user_id: p.user_id, role: selected[p.user_id] })}
                          >
                            Add
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Role Definitions</CardTitle></CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-3 text-sm">
          <div><Badge className={roleColor.owner}>owner</Badge> Full access — owns the company workspace.</div>
          <div><Badge className={roleColor.admin}>admin</Badge> System admin — manage data, users, settings.</div>
          <div><Badge className={roleColor.hr_manager}>hr_manager</Badge> Manages attendance and leaves.</div>
          <div><Badge className={roleColor.tl}>tl</Badge> Team Lead — assigns tasks, oversees team work.</div>
          <div><Badge className={roleColor.employee}>employee</Badge> Standard employee with daily check-in/out.</div>
        </CardContent>
      </Card>
    </div>
  );
}
