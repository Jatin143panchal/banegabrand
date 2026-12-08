-- Staff can record leads they personally source while working through follow-ups.
CREATE OR REPLACE FUNCTION public.guard_new_assignments() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  recipient uuid;
  recipients uuid[];
  incoming uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n.assigned_to ORDER BY n.assigned_to), array_agg(n.id)
      INTO recipients,incoming FROM new_rows n
      WHERE n.assigned_to IS NOT NULL
        AND NOT (n.user_id IS NOT DISTINCT FROM auth.uid()
          AND n.assigned_to IS NOT DISTINCT FROM auth.uid());
  ELSE
    SELECT array_agg(DISTINCT n.assigned_to ORDER BY n.assigned_to), array_agg(n.id)
      INTO recipients,incoming FROM new_rows n JOIN old_rows o USING(id)
      WHERE n.assigned_to IS NOT NULL AND n.assigned_to IS DISTINCT FROM o.assigned_to;
  END IF;
  IF recipients IS NULL THEN RETURN NULL; END IF;
  FOREACH recipient IN ARRAY recipients LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(recipient::text, 18));
    IF TG_OP = 'UPDATE' AND current_setting('crm.reviewed_recipient',true) = recipient::text
       AND EXISTS (SELECT FROM public.user_roles WHERE user_id = auth.uid()
         AND role::text IN ('admin','owner','manager','hr_manager','tl')) THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT FROM public.leads l WHERE l.assigned_to = recipient AND l.id <> ALL(incoming)
      AND public.followup_is_due(l.next_call_date,l.stage,l.status::text)) THEN
      RAISE EXCEPTION 'Assignment blocked. This employee must log calls for all due follow-ups and complete them or choose a future date.';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
