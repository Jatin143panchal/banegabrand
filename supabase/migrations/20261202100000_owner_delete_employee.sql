-- Keep lead history when its author leaves the CRM.
ALTER TABLE public.lead_comments
  ALTER COLUMN user_id DROP NOT NULL,
  DROP CONSTRAINT lead_comments_user_id_fkey,
  ADD CONSTRAINT lead_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.lead_activity_log
  ALTER COLUMN user_id DROP NOT NULL,
  DROP CONSTRAINT lead_activity_log_user_id_fkey,
  ADD CONSTRAINT lead_activity_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.delete_employee(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_id uuid := auth.uid();
BEGIN
  PERFORM 1 FROM public.user_roles
    WHERE user_id = owner_id AND role = 'owner' FOR SHARE;
  IF NOT FOUND OR _user_id = owner_id THEN
    RAISE EXCEPTION 'Only an owner can delete another employee.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee account was not found.'; END IF;
  PERFORM 1 FROM public.user_roles WHERE user_id = _user_id FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM public.user_roles WHERE user_id = _user_id
      AND role::text NOT IN ('employee', 'user', 'telecaller')) THEN
    RAISE EXCEPTION 'Only employee accounts can be deleted.' USING ERRCODE = '42501';
  END IF;

  -- Transfer CRM records before the Auth foreign keys can cascade.
  UPDATE public.leads SET user_id = owner_id WHERE user_id = _user_id;
  UPDATE public.contacts SET user_id = owner_id WHERE user_id = _user_id;
  UPDATE public.deals SET user_id = owner_id WHERE user_id = _user_id;
  UPDATE public.activities SET user_id = owner_id WHERE user_id = _user_id;
  DELETE FROM auth.users WHERE id = _user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_employee(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_employee(uuid) TO authenticated;
