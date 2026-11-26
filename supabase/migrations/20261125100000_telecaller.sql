ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'telecaller';

CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  requested text := NEW.raw_app_meta_data->>'employee_role';
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, CASE WHEN requested IN ('admin', 'telecaller') THEN requested ELSE 'employee' END::public.app_role);
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.is_telecaller() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT FROM public.user_roles WHERE user_id = (SELECT auth.uid()) AND role::text = 'telecaller')
$$;
REVOKE ALL ON FUNCTION public.is_telecaller() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_telecaller() TO authenticated;

CREATE POLICY telecaller_assigned_leads ON public.leads AS RESTRICTIVE
FOR ALL TO authenticated
USING (NOT (SELECT public.is_telecaller()) OR assigned_to = (SELECT auth.uid()))
WITH CHECK (NOT (SELECT public.is_telecaller()) OR assigned_to = (SELECT auth.uid()));

-- Intersect existing CRM table policies with the two-module access scope.
DO $$
DECLARE
  module_table text;
BEGIN
  FOREACH module_table IN ARRAY ARRAY['contacts','deals','holidays','complaints','attendance','campaigns',
    'daily_reports','weekly_reports','email_settings','notifications','conversations','messages',
    'quotations','project_payments','project_documents','project_notes'] LOOP
    IF to_regclass(format('public.%I', module_table)) IS NOT NULL THEN
      EXECUTE format('CREATE POLICY telecaller_module_access ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
        USING (NOT (SELECT public.is_telecaller())) WITH CHECK (NOT (SELECT public.is_telecaller()))', module_table);
    END IF;
  END LOOP;

  IF to_regclass('public.project_tasks') IS NOT NULL THEN
    EXECUTE 'CREATE POLICY telecaller_assigned_tasks ON public.project_tasks AS RESTRICTIVE
      FOR ALL TO authenticated USING (NOT (SELECT public.is_telecaller()) OR assigned_to_email = (SELECT auth.jwt()->>''email''))';
  END IF;
END;
$$;
