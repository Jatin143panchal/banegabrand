-- Strict RBAC Hierarchy:
-- 1. Only Owner can create, edit, demote, promote, or remove Admin/Owner accounts.
-- 2. Admins cannot edit, demote, or delete other Admins or Owner accounts, nor promote users to Admin.
-- 3. Admins can manage standard Employees and update their own profile.

CREATE OR REPLACE FUNCTION public.set_user_primary_role(_user_id uuid, _role app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  caller_is_owner boolean;
  caller_is_admin boolean;
  target_is_privileged boolean;
BEGIN
  caller_is_owner := public.has_role(auth.uid(), 'owner'::app_role);
  caller_is_admin := public.has_role(auth.uid(), 'admin'::app_role);

  IF NOT (caller_is_owner OR caller_is_admin) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role::text IN ('owner', 'admin')
  ) INTO target_is_privileged;

  IF NOT caller_is_owner THEN
    IF target_is_privileged THEN
      RAISE EXCEPTION 'Only the Owner can edit or remove an Admin or Owner account';
    END IF;
    IF _role::text IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Only the Owner can assign Admin or Owner roles';
    END IF;
  END IF;

  IF caller_is_owner AND _user_id = auth.uid() AND _role::text <> 'owner' AND public.has_role(_user_id, 'owner'::app_role) THEN
    RAISE EXCEPTION 'Owner cannot remove their own Owner role';
  END IF;

  DELETE FROM public.user_roles WHERE user_id = _user_id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_user_primary_role(uuid, app_role) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_employee(_user_id uuid, _profile jsonb, _role app_role DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  caller_is_owner boolean;
  caller_is_admin boolean;
  target_is_privileged boolean;
BEGIN
  caller_is_owner := public.has_role(auth.uid(), 'owner'::app_role);
  caller_is_admin := public.has_role(auth.uid(), 'admin'::app_role);

  IF NOT (caller_is_owner OR caller_is_admin) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role::text IN ('owner', 'admin')
  ) INTO target_is_privileged;

  IF NOT caller_is_owner THEN
    IF target_is_privileged THEN
      RAISE EXCEPTION 'Only the Owner can edit an Admin or Owner account';
    END IF;
    IF _role IS NOT NULL AND _role::text IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Only the Owner can assign Admin or Owner roles';
    END IF;
  END IF;

  UPDATE public.profiles
  SET display_name = _profile->>'display_name',
      phone = nullif(_profile->>'phone', ''),
      department = nullif(_profile->>'department', ''),
      job_title = nullif(_profile->>'job_title', ''),
      employee_status = _profile->>'employee_status',
      admin_notes = nullif(_profile->>'admin_notes', '')
  WHERE user_id = _user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee no longer available';
  END IF;

  IF _role IS NOT NULL THEN
    PERFORM public.set_user_primary_role(_user_id, _role);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_employee(uuid, jsonb, app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_employee(uuid, jsonb, app_role) TO authenticated;

-- Tighten RLS policies on user_roles
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can manage employee roles" ON public.user_roles;
CREATE POLICY "Admins can manage employee roles"
ON public.user_roles FOR ALL
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  AND NOT public.has_role(user_id, 'owner'::app_role)
  AND NOT public.has_role(user_id, 'admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  AND role::text NOT IN ('owner', 'admin')
  AND NOT public.has_role(user_id, 'owner'::app_role)
  AND NOT public.has_role(user_id, 'admin'::app_role)
);

DROP POLICY IF EXISTS "Owners can manage roles" ON public.user_roles;
CREATE POLICY "Owners can manage roles"
ON public.user_roles FOR ALL
USING (public.has_role(auth.uid(), 'owner'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role));

-- Tighten RLS policies on profiles: Owner updates any profile; Admins can update own profile or non-admin employees
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Admins can update all profiles"
ON public.profiles FOR UPDATE
USING (
  public.has_role(auth.uid(), 'owner'::app_role)
  OR auth.uid() = user_id
  OR (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.has_role(user_id, 'owner'::app_role)
    AND NOT public.has_role(user_id, 'admin'::app_role)
  )
);
