import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage } from "@/lib/errorMessage";
import { findDuplicateLeads } from "@/lib/leadDedupe";
import { type DbLead, DEFAULT_LEAD_STAGE, LEAD_TYPES, BUDGETS, LEAD_TEMPERATURE, LEAD_STAGES, getSubStagesForStage } from "@/lib/leadConstants";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_LEAD_FORM = {
  name: "", email: "", phone: "", company: "", source: "Website", value: "",
  lead_type: "Herbal & Ayurvedic", address: "", cx_comment: "",
  budget: "₹50k - ₹1l", stage: DEFAULT_LEAD_STAGE, sub_stage: "", remark: "",
  temperature: "warm",
};

export function AddLeadDialog({ dialogOpen, setDialogOpen, leads, openLeadDetail, onCreated }: {
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  leads: DbLead[];
  openLeadDetail: (lead: DbLead) => void;
  onCreated: (lead: DbLead) => void;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY_LEAD_FORM);
  const [saving, setSaving] = useState(false);
  const addLeadDuplicates = useMemo(() => {
    if (!dialogOpen) return [];
    return findDuplicateLeads(leads, { phone: form.phone, email: form.email });
  }, [dialogOpen, leads, form.phone, form.email]);

  const handleAddLead = async () => {
    if (saving) return;
    if (!form.name || !form.email) {
      toast.error("Name and Email are required");
      return;
    }

    setSaving(true);
    try {
      if (!user?.id) throw new Error("Sign in to add a lead.");
      const assign_date = new Date().toISOString();

      // Self-created leads are exempt from the reassignment follow-up check.
      const payload = {
        user_id: user.id,
        name: form.name,
        email: form.email,
        phone: form.phone || null,
        company: form.company || null,
        source: form.source,
        value: Number(form.value) || 0,
        status: "new" as const,
        lead_type: form.lead_type,
        address: form.address || null,
        cx_comment: form.cx_comment || null,
        budget: form.budget,
        stage: form.stage,
        sub_stage: form.sub_stage || null,
        remark: form.remark || null,
        temperature: form.temperature,
        assigned_to: user.id,
        assign_date,
      };

      const { data, error } = await supabase
        .from("leads")
        .insert(payload)
        .select("*")
        .single();

      if (error) throw error;

      onCreated(data.stage === "New" ? { ...data, stage: "new" } : data);
      setForm(EMPTY_LEAD_FORM);
      setDialogOpen(false);
      toast.success("Lead added & assigned to you");
    } catch (error: unknown) {
      console.error("Add lead error:", error);
      toast.error(errorMessage(error, "Failed to add lead"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="flex-1 sm:flex-none"><Plus className="mr-2 h-4 w-4" />Add Lead</Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Lead</DialogTitle>
          <DialogDescription className="sr-only">Enter a name and email to create a lead assigned to you.</DialogDescription>
        </DialogHeader>
        {addLeadDuplicates.length > 0 && (
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>
              Possible duplicate: <strong>{addLeadDuplicates[0].name}</strong>
              {addLeadDuplicates[0].phone ? ` (${addLeadDuplicates[0].phone})` : ""} already exists.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs bg-white"
              onClick={() => {
                setDialogOpen(false);
                openLeadDetail(addLeadDuplicates[0]);
              }}
            >
              Open Existing
            </Button>
          </div>
        )}
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          {[
            { label: "Name *",    key: "name"    },
            { label: "Email *",   key: "email"   },
            { label: "Number",    key: "phone"   },
            { label: "Company",   key: "company" },
            { label: "City / Address",   key: "address" },
            { label: "Value (₹)", key: "value"   },
          ].map(f => (
            <div key={f.key} className="grid gap-2">
              <Label>{f.label}</Label>
              <Input aria-label={f.label} value={form[f.key as keyof typeof form]} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
            </div>
          ))}
          <div className="grid gap-2">
            <Label>Lead Type</Label>
            <Select value={form.lead_type} onValueChange={v => setForm({ ...form, lead_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{LEAD_TYPES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Budget</Label>
            <Select value={form.budget} onValueChange={v => setForm({ ...form, budget: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{BUDGETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Lead Temperature</Label>
            <Select value={form.temperature} onValueChange={v => setForm({ ...form, temperature: v })}>
              <SelectTrigger><SelectValue placeholder="Select temperature" /></SelectTrigger>
              <SelectContent>
                {LEAD_TEMPERATURE.map(t => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Brand Stage</Label>
            <Select value={form.stage} onValueChange={v => setForm({ ...form, stage: v, sub_stage: "" })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{LEAD_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Sub Stage</Label>
            <Select value={form.sub_stage || "none"} onValueChange={v => setForm({ ...form, sub_stage: v === "none" ? "" : v })}>
              <SelectTrigger><SelectValue placeholder="Select sub stage" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">-- None --</SelectItem>
                {getSubStagesForStage(form.stage).map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Source</Label>
            <Select value={form.source} onValueChange={v => setForm({ ...form, source: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["Website","Referral","LinkedIn","Cold Call","Trade Show","Excel Import","WhatsApp","Facebook Ads","Google Ads"].map(s =>
                  <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label>Remark (for call scheduling, e.g., "call at 2:30 PM")</Label>
            <Textarea
              value={form.remark}
              onChange={e => setForm({ ...form, remark: e.target.value })}
              placeholder="Add remarks or schedule calls (e.g., call at 2:30 PM)..."
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label>CX Comment</Label>
            <Textarea value={form.cx_comment} onChange={e => setForm({ ...form, cx_comment: e.target.value })} placeholder="Customer interaction notes..." />
          </div>
          <Button disabled={saving} onClick={handleAddLead} className="mt-2 sm:col-span-2">{saving ? "Saving..." : "Add Lead"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
