import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function HelpGuideDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="CRM Help and Shortcuts" title="Help & Quick Guide">
          <HelpCircle className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>CRM Quick Guide</DialogTitle>
          <DialogDescription>
            Key workflows, rules, and shortcuts across BanegaBrand Sales CRM.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Leads &amp; Tabs</h3>
            <p className="text-muted-foreground">
              Use the top tabs to switch between <strong>Lead list</strong>, <strong>Follow-ups</strong>,{" "}
              <strong>Meetings Booked</strong>, <strong>Converted</strong>, <strong>Lost Leads</strong>, and{" "}
              <strong>Deleted Leads</strong>. Deleted leads can be restored anytime from the Deleted Leads tab.
            </p>
          </section>
          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Follow-up Call Rule</h3>
            <p className="text-muted-foreground">
              If a lead has a due follow-up call today or earlier, open the lead and record the call outcome before
              rescheduling or closing it as Converted/Lost.
            </p>
          </section>
          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Tasks &amp; Notifications</h3>
            <p className="text-muted-foreground">
              Tasks assigned under <strong>Assign tasks</strong> appear in <strong>My tasks</strong> and trigger a live
              notification pop-up. Click any notification in the bell menu to view its full details.
            </p>
          </section>
          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Employees &amp; Passwords (Admin)</h3>
            <p className="text-muted-foreground">
              Admins can create accounts with Department &amp; Role under <strong>Employees → Add Employee</strong>, and
              reset an employee&apos;s password from <strong>Edit User</strong>.
            </p>
          </section>
          <section className="space-y-1 rounded-lg border bg-muted/40 p-3">
            <h3 className="font-semibold text-foreground">Quick Tips</h3>
            <ul className="list-disc pl-4 space-y-1 text-xs text-muted-foreground">
              <li>Click any top metric card on Leads or My Tasks to filter immediately.</li>
              <li>Press <strong>Esc</strong> to close any dialog or pop-up without saving changes.</li>
              <li>Press <strong>Enter</strong> inside task remarks to send an update quickly.</li>
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
