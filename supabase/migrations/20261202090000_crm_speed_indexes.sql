-- Performance indexes for high-frequency CRM queries (My Day, Follow-up gating, Dedupe, Leaderboards)
CREATE INDEX IF NOT EXISTS idx_leads_assigned_next_call
  ON public.leads (assigned_to, next_call_date)
  WHERE assigned_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_status_stage_created
  ON public.leads (business_status, stage, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_phone_nonnull
  ON public.leads (phone)
  WHERE phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_email_lower
  ON public.leads (lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_activity_log_lead_created
  ON public.lead_activity_log (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_lead_id
  ON public.projects (lead_id)
  WHERE lead_id IS NOT NULL;

