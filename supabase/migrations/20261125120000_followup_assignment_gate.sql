-- Use the CRM business day consistently for employees and managers.
CREATE FUNCTION public.followup_is_due(due_date date, lead_stage text, lead_status text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT due_date IS NOT NULL AND due_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
    AND coalesce(lower(lead_stage),'') NOT IN ('lost','converted')
    AND coalesce(lower(lead_status),'') NOT IN ('lost','converted')
$$;

ALTER TABLE public.leads ADD COLUMN followup_call_id uuid REFERENCES public.lead_comments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_lead_call_attempts ON public.lead_activity_log(lead_id,user_id,created_at DESC)
WHERE action = 'called';

CREATE FUNCTION public.guard_due_followup_edit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.assigned_to IS NOT NULL AND public.followup_is_due(OLD.next_call_date, OLD.stage, OLD.status::text)
     AND (NEW.next_call_date IS DISTINCT FROM OLD.next_call_date OR
          NOT public.followup_is_due(NEW.next_call_date, NEW.stage, NEW.status::text)) THEN
    IF NOT EXISTS (SELECT FROM public.lead_activity_log a WHERE a.lead_id = OLD.id AND a.user_id = OLD.assigned_to
      AND a.action = 'called' AND a.created_at >= (OLD.next_call_date::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND (OLD.assign_date IS NULL OR a.created_at >= OLD.assign_date)) THEN
      RAISE EXCEPTION 'Use Call on this lead before saving the follow-up outcome.';
    END IF;
    IF NEW.followup_call_id IS NOT DISTINCT FROM OLD.followup_call_id OR NOT EXISTS (
      SELECT FROM public.lead_comments c WHERE c.id = NEW.followup_call_id AND c.lead_id = OLD.id
        AND c.user_id = OLD.assigned_to AND c.user_id = auth.uid()
        AND c.xmin = pg_current_xact_id()::xid AND c.next_call_date IS NOT DISTINCT FROM NEW.next_call_date
        AND c.call_outcome IN ('answered','no_answer','busy','unreachable') AND btrim(c.comment) <> ''
    ) THEN
      RAISE EXCEPTION 'The assigned employee must log the follow-up call before completing or rescheduling this lead.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_due_followup_edit BEFORE UPDATE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.guard_due_followup_edit();

CREATE FUNCTION public.finish_followup_call(_lead_id uuid, _expected_date date, _outcome text, _note text, _next_date date)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  target public.leads%ROWTYPE;
  comment_id uuid;
BEGIN
  SELECT * INTO target FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR target.assigned_to IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the assigned employee can log this follow-up.';
  END IF;
  IF target.next_call_date IS DISTINCT FROM _expected_date OR
     NOT public.followup_is_due(target.next_call_date,target.stage,target.status::text) THEN
    RAISE EXCEPTION 'Follow-up changed. Refresh the lead before logging another call.';
  END IF;
  IF _outcome IS NULL OR _outcome NOT IN ('answered','no_answer','busy','unreachable')
     OR nullif(btrim(_note),'') IS NULL THEN RAISE EXCEPTION 'Enter a call outcome and note.'; END IF;
  IF _next_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'Choose a future follow-up date.';
  END IF;
  INSERT INTO public.lead_comments(lead_id,user_id,comment,call_outcome,next_call_date)
    VALUES (_lead_id,auth.uid(),btrim(_note),_outcome,_next_date) RETURNING id INTO comment_id;
  UPDATE public.leads SET next_call_date = _next_date, followup_call_id = comment_id WHERE id = _lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Could not update follow-up.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_followup_call(uuid,date,text,text,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finish_followup_call(uuid,date,text,text,date) TO authenticated;

-- Transition tables keep a bulk assignment atomic and evaluate existing follow-ups
-- separately from leads arriving together in this statement.
CREATE FUNCTION public.guard_new_assignments() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  recipient uuid;
  recipients uuid[];
  incoming uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n.assigned_to ORDER BY n.assigned_to), array_agg(n.id)
      INTO recipients,incoming FROM new_rows n WHERE n.assigned_to IS NOT NULL;
  ELSE
    SELECT array_agg(DISTINCT n.assigned_to ORDER BY n.assigned_to), array_agg(n.id)
      INTO recipients,incoming FROM new_rows n JOIN old_rows o USING(id)
      WHERE n.assigned_to IS NOT NULL AND n.assigned_to IS DISTINCT FROM o.assigned_to;
  END IF;
  IF recipients IS NULL THEN RETURN NULL; END IF;
  FOREACH recipient IN ARRAY recipients LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(recipient::text, 18));
    IF EXISTS (SELECT FROM public.leads l WHERE l.assigned_to = recipient AND l.id <> ALL(incoming)
      AND public.followup_is_due(l.next_call_date,l.stage,l.status::text)) THEN
      RAISE EXCEPTION 'Assignment blocked. This employee must log calls for all due follow-ups and complete them or choose a future date.';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER guard_new_leads AFTER INSERT ON public.leads REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.guard_new_assignments();
CREATE TRIGGER guard_reassigned_leads AFTER UPDATE ON public.leads REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.guard_new_assignments();
