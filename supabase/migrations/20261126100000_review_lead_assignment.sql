CREATE FUNCTION public.employee_followup_counts(_day date)
RETURNS TABLE(employee_id uuid, total bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT assigned_to, count(*) FROM public.leads
  WHERE next_call_date = _day AND assigned_to IS NOT NULL
    AND lower(coalesce(stage,'')) NOT IN ('lost','converted')
    AND lower(coalesce(status::text,'')) NOT IN ('lost','converted')
  GROUP BY assigned_to
$$;

CREATE FUNCTION public.decide_lead_assignment(_recipient uuid, _ids uuid[], _day date,
  _expected bigint, _action text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  pending bigint;
  changed integer;
  locked integer;
BEGIN
  IF NOT EXISTS (SELECT FROM public.user_roles WHERE user_id = auth.uid()
    AND role::text IN ('admin','owner','manager','hr_manager','tl')) THEN
    RAISE EXCEPTION 'Only an administrator can decide lead assignments.';
  END IF;
  IF _day IS NULL OR _action IS NULL OR _action NOT IN ('assign','call')
    OR coalesce(cardinality(_ids),0) = 0 OR NOT EXISTS
    (SELECT FROM public.profiles WHERE user_id = _recipient) THEN
    RAISE EXCEPTION 'Choose an employee, leads and a work date.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_recipient::text,18));
  PERFORM id FROM public.leads WHERE id = ANY(_ids) ORDER BY id FOR UPDATE;
  GET DIAGNOSTICS locked = ROW_COUNT;
  IF locked <> cardinality(_ids) THEN RAISE EXCEPTION 'Selected leads changed. Refresh and retry.'; END IF;
  SELECT coalesce((SELECT total FROM public.employee_followup_counts(_day)
    WHERE employee_id = _recipient),0) INTO pending;
  IF pending IS DISTINCT FROM _expected THEN
    RAISE EXCEPTION 'Follow-up count changed. Review the updated count.';
  END IF;
  IF _action = 'call' THEN
    IF pending = 0 THEN RAISE EXCEPTION 'No follow-ups scheduled for this date.'; END IF;
    INSERT INTO public.notifications(user_id,title,message) VALUES (_recipient,'Call your follow-ups',
      format('Please call your %s follow-up(s) scheduled for %s.',pending,to_char(_day,'DD Mon YYYY')));
    RETURN 0;
  END IF;

  PERFORM set_config('crm.reviewed_recipient',_recipient::text,true);
  UPDATE public.leads SET assigned_to = _recipient, assign_date = now(),
    in_shared_pool = false, claimed_from_pool = false
    WHERE id = ANY(_ids) AND assigned_to IS DISTINCT FROM _recipient;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('crm.reviewed_recipient','',true);
  IF changed > 0 THEN
    INSERT INTO public.notifications(user_id,title,message) VALUES (_recipient,'New leads assigned',
      format('Please work on the %s new lead(s) assigned to you for %s.',changed,to_char(_day,'DD Mon YYYY')));
  END IF;
  RETURN changed;
END;
$$;
REVOKE ALL ON FUNCTION public.decide_lead_assignment(uuid,uuid[],date,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decide_lead_assignment(uuid,uuid[],date,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_new_assignments() RETURNS trigger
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

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'notifications') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END;
$$;
