import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { distributeLeadsRoundRobin } from "@/lib/roundRobin";
import { Shuffle, Loader2, AlertCircle } from "lucide-react";

interface EmployeeProfile {
  user_id: string;
  display_name: string | null;
  email?: string | null;
}

interface RoundRobinAssignDialogProps {
  open: boolean;
  leadIds: string[];
  profiles: EmployeeProfile[];
  pendingDueCounts: Map<string, number>;
  assignedCounts: Map<string, number>;
  onClose: () => void;
  onDistribute: (assignments: Map<string, string[]>) => Promise<void>;
}

export function RoundRobinAssignDialog({
  open,
  leadIds,
  profiles,
  pendingDueCounts,
  assignedCounts,
  onClose,
  onDistribute,
}: RoundRobinAssignDialogProps) {
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const eligibleProfiles = useMemo(
    () => profiles.filter((p) => !!p.user_id && !pendingDueCounts.has(p.user_id)),
    [profiles, pendingDueCounts],
  );

  const blockedCount = profiles.length - eligibleProfiles.length;

  const toggleUser = (userId: string) => {
    setSelectedUsers((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const selectAllEligible = () => {
    setSelectedUsers(new Set(eligibleProfiles.map((p) => p.user_id)));
  };

  const previewMap = useMemo(() => {
    const active = Array.from(selectedUsers).filter((id) => !pendingDueCounts.has(id));
    return distributeLeadsRoundRobin(leadIds, active);
  }, [leadIds, selectedUsers, pendingDueCounts]);

  const handleConfirm = async () => {
    if (previewMap.size === 0 || leadIds.length === 0) return;
    setSubmitting(true);
    try {
      await onDistribute(previewMap);
      setSelectedUsers(new Set());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !submitting) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shuffle className="h-5 w-5 text-primary" />
            Auto-Distribute {leadIds.length} Lead{leadIds.length === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>
            Split leads evenly (round-robin) among selected team members. Employees with pending overdue follow-ups are skipped automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {eligibleProfiles.length} eligible · {blockedCount} blocked by due follow-ups
            </span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={selectAllEligible}>
                Select all eligible
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setSelectedUsers(new Set())}>
                Clear
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {profiles.map((p) => {
              const dueCount = pendingDueCounts.get(p.user_id) ?? 0;
              const blocked = dueCount > 0;
              const checked = selectedUsers.has(p.user_id) && !blocked;
              const willReceive = previewMap.get(p.user_id)?.length ?? 0;
              return (
                <label
                  key={p.user_id}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 text-sm ${
                    blocked ? "opacity-60 bg-muted/40 cursor-not-allowed" : "cursor-pointer hover:bg-muted/20"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Checkbox
                      checked={checked}
                      disabled={blocked}
                      onCheckedChange={() => !blocked && toggleUser(p.user_id)}
                    />
                    <div className="min-w-0">
                      <p className="font-medium truncate">{p.display_name || p.email || "Employee"}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Current: {assignedCounts.get(p.user_id) ?? 0} leads
                        {blocked && (
                          <span className="text-destructive ml-2 inline-flex items-center gap-0.5">
                            <AlertCircle className="h-3 w-3" /> {dueCount} follow-ups due
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  {willReceive > 0 && (
                    <Badge variant="default" className="text-xs shrink-0">
                      +{willReceive}
                    </Badge>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting || previewMap.size === 0 || leadIds.length === 0}
          >
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Distribute Evenly
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

