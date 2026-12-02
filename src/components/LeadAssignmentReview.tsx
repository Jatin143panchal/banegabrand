import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crmToday } from "@/lib/followups";
import {
  decideLeadAssignmentWithFallback,
  fetchEmployeeFollowupCountsWithFallback,
} from "@/lib/supabaseFallbacks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export type AssignmentRequest = { recipient: string; ids: string[] };
type Props = {
  request: AssignmentRequest | null;
  profiles: { user_id: string; display_name: string | null; email?: string | null }[];
  showCounts: boolean;
  onClose: () => void;
  onSaved: (assigned: boolean) => void;
};

export function LeadAssignmentReview({ request, profiles, showCounts, onClose, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [day, setDay] = useState(crmToday);
  const counts = useQuery({
    queryKey: ["employee-followup-counts", day],
    enabled: !!day && (!!request || showCounts),
    refetchOnMount: "always",
    queryFn: () => fetchEmployeeFollowupCountsWithFallback(day),
  });
  const ready = !!day && counts.isSuccess && !counts.isFetching;
  const pending = request ? counts.data?.[request.recipient] ?? 0 : 0;
  const save = useMutation({
    mutationFn: async (action: "assign" | "call") => {
      const changed = await decideLeadAssignmentWithFallback({
        recipient: request!.recipient,
        ids: request!.ids,
        day,
        expected: pending,
        action,
      });
      return { action, changed };
    },
    onError: (error: Error) => { toast.error(error.message); void counts.refetch(); },
    onSuccess: ({ action, changed }) => {
      toast.success(action === "call" ? "Follow-up instruction sent" : changed ? `${changed} lead(s) assigned. Employee notified.` : "These leads are already assigned to this employee");
      if (action === "assign") {
        queryClient.removeQueries({ queryKey: ["leads-last-full-sync"] });
        void queryClient.invalidateQueries({ queryKey: ["global_leads_cache"] });
        void queryClient.invalidateQueries({ queryKey: ["employee-directory"] });
        void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard-summary"] });
        void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
        void queryClient.invalidateQueries({ queryKey: ["my-day"] });
      }
      onSaved(action === "assign");
      onClose();
      void counts.refetch();
    },
  });
  const dateField = <label className="grid gap-1 text-sm">Work date
    <Input type="date" value={day} disabled={save.isPending} onChange={event => setDay(event.target.value)} />
  </label>;
  const status = !day ? "Choose a work date." : counts.isError ? "Could not load follow-up counts." : "Loading follow-up counts...";
  const formatProfileNameAndEmail = (p?: { display_name: string | null; email?: string | null } | null) => {
    const name = p?.display_name?.trim();
    const email = p?.email?.trim();
    if (name && email && name.toLowerCase() !== email.toLowerCase()) return `${name} (${email})`;
    return name || email || "Employee";
  };
  const profile = profiles.find(item => item.user_id === request?.recipient);
  return <>
    {showCounts && <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">Scheduled follow-ups by employee</h2>
      {dateField}
      {ready ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{profiles.map(p =>
        <li key={p.user_id} className="flex justify-between gap-2"><span>{formatProfileNameAndEmail(p)}</span><strong>{counts.data[p.user_id] ?? 0}</strong></li>
      )}</ul> : <p role="status">{status}</p>}
      {counts.isError && <Button onClick={() => counts.refetch()}>Retry</Button>}
    </section>}
    <Dialog open={!!request} onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Review lead assignment</DialogTitle>
          <DialogDescription>{formatProfileNameAndEmail(profile)} · {request?.ids.length} selected lead(s)</DialogDescription>
        </DialogHeader>
        {dateField}
        <p role="status">{ready ? `${pending} follow-up(s) scheduled for ${day}.` : status}</p>
        {counts.isError && <Button onClick={() => counts.refetch()}>Retry</Button>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!ready || save.isPending} onClick={() => save.mutate("assign")}>Assign new leads</Button>
          {ready && pending > 0 && <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate("call")}>Ask to call follow-ups</Button>}
          <Button variant="ghost" disabled={save.isPending} onClick={onClose}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
