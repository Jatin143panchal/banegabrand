-- Both historical triggers used the same profile insert function.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Only the Auth admin API can populate app metadata. Existing role rows are preserved.
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, CASE WHEN NEW.raw_app_meta_data->>'employee_role' = 'admin'
    THEN 'admin'::app_role ELSE 'employee'::app_role END);
  RETURN NEW;
END;
$$;

CREATE VIEW public.employee_directory WITH (security_invoker = true) AS
SELECT p.*,
  COALESCE((SELECT r.role::text FROM public.user_roles r WHERE r.user_id = p.user_id
    ORDER BY CASE r.role::text WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'hr_manager' THEN 3 WHEN 'tl' THEN 4 ELSE 5 END
    LIMIT 1), 'employee') AS primary_role,
  concat_ws(' ', p.display_name, p.email, p.phone, p.department) AS search_text
FROM public.profiles p
WHERE public.has_role(auth.uid(), 'owner') OR public.has_role(auth.uid(), 'admin');
GRANT SELECT ON public.employee_directory TO authenticated;

CREATE FUNCTION public.update_employee(_user_id uuid, _profile jsonb, _role app_role DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'owner')) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  UPDATE public.profiles SET display_name = _profile->>'display_name',
    phone = nullif(_profile->>'phone', ''), department = nullif(_profile->>'department', ''),
    job_title = nullif(_profile->>'job_title', ''), employee_status = _profile->>'employee_status',
    admin_notes = nullif(_profile->>'admin_notes', '') WHERE user_id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee no longer available'; END IF;
  IF _role IS NOT NULL THEN PERFORM public.set_user_primary_role(_user_id, _role); END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_employee(uuid,jsonb,app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_employee(uuid,jsonb,app_role) TO authenticated;
