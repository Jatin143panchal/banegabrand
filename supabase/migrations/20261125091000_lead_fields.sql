ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS assign_date timestamptz,
  ADD COLUMN IF NOT EXISTS lost_date timestamptz,
  ADD COLUMN IF NOT EXISTS lost_reason text,
  ADD COLUMN IF NOT EXISTS temperature text,
  ADD COLUMN IF NOT EXISTS in_shared_pool boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS claimed_from_pool boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_leads_assigned_created_at ON public.leads (assigned_to, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_created_at_desc ON public.leads (created_at DESC);
