CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  requested text := NEW.raw_app_meta_data->>'employee_role';
BEGIN
  IF requested IS NULL OR requested NOT IN ('owner','admin','hr_manager','tl','employee','telecaller') THEN
    RAISE EXCEPTION 'Staff provisioning required';
  END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, requested::public.app_role);
  RETURN NEW;
END;
$$;

CREATE TABLE public.mail_send_limits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  used integer NOT NULL
);
ALTER TABLE public.mail_send_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mail_send_limits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.reserve_crm_email(task_notice boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  bucket timestamptz := date_trunc('hour', now());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = actor AND (role IN ('owner','admin') OR task_notice)) THEN
    RETURN 'forbidden';
  END IF;
  INSERT INTO public.mail_send_limits AS limits VALUES (actor, bucket, 1)
  ON CONFLICT (user_id) DO UPDATE SET window_start = bucket,
    used = CASE WHEN limits.window_start < bucket THEN 1 ELSE limits.used + 1 END
  WHERE limits.window_start < bucket OR limits.used < 60;
  IF FOUND THEN RETURN 'allowed'; END IF;
  RETURN 'limited';
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_crm_email(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_crm_email(boolean) TO authenticated;
