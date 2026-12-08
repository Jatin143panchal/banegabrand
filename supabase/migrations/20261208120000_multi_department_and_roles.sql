-- Support multiple departments and multiple roles per employee/user

-- 1. Add normalized departments array column on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS departments text[] NOT NULL DEFAULT '{}'::text[];

-- Backfill departments[] from existing comma/semicolon-separated department text
UPDATE public.profiles
SET departments = ARRAY(
  SELECT DISTINCT btrim(x)
  FROM unnest(regexp_split_to_array(coalesce(department, ''), '[,;]+')) AS x
  WHERE btrim(x) <> ''
)
WHERE coalesce(department, '') <> ''
  AND (departments IS NULL OR cardinality(departments) = 0);

CREATE INDEX IF NOT EXISTS idx_profiles_departments_gin
  ON public.profiles USING gin (departments);

-- 2. Keep profiles.department (text) and profiles.departments (text[]) in sync automatically
CREATE OR REPLACE FUNCTION public.sync_profile_departments()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  parsed text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.departments IS NOT NULL AND cardinality(NEW.departments) > 0 THEN
      NEW.departments := ARRAY(
        SELECT DISTINCT btrim(x) FROM unnest(NEW.departments) AS x WHERE btrim(x) <> ''
      );
      IF coalesce(btrim(NEW.department), '') = '' THEN
        NEW.department := array_to_string(NEW.departments, ', ');
      END IF;
    ELSIF coalesce(btrim(NEW.department), '') <> '' THEN
      NEW.departments := ARRAY(
        SELECT DISTINCT btrim(x)
        FROM unnest(regexp_split_to_array(NEW.department, '[,;]+')) AS x
        WHERE btrim(x) <> ''
      );
    ELSE
      NEW.departments := '{}'::text[];
    END IF;
    RETURN NEW;
  END IF;

  -- On UPDATE, prefer whichever field changed
  IF NEW.departments IS DISTINCT FROM OLD.departments THEN
    NEW.departments := ARRAY(
      SELECT DISTINCT btrim(x) FROM unnest(coalesce(NEW.departments, '{}'::text[])) AS x WHERE btrim(x) <> ''
    );
    NEW.department := nullif(array_to_string(NEW.departments, ', '), '');
  ELSIF NEW.department IS DISTINCT FROM OLD.department THEN
    IF coalesce(btrim(NEW.department), '') = '' THEN
      NEW.departments := '{}'::text[];
    ELSE
      parsed := ARRAY(
        SELECT DISTINCT btrim(x)
        FROM unnest(regexp_split_to_array(NEW.department, '[,;]+')) AS x
        WHERE btrim(x) <> ''
      );
      NEW.departments := parsed;
      NEW.department := nullif(array_to_string(parsed, ', '), '');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_departments ON public.profiles;
CREATE TRIGGER trg_sync_profile_departments
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_departments();

-- 3. Multi-role assignment RPC (respecting Owner RBAC hierarchy)
CREATE OR REPLACE FUNCTION public.set_user_roles(_user_id uuid, _roles app_role[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  caller_is_owner boolean;
  caller_is_admin boolean;
  target_is_privileged boolean;
  r app_role;
BEGIN
  caller_is_owner := public.has_role(auth.uid(), 'owner'::app_role);
  caller_is_admin := public.has_role(auth.uid(), 'admin'::app_role);

  IF NOT (caller_is_owner OR caller_is_admin) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF _roles IS NULL OR cardinality(_roles) = 0 THEN
    RAISE EXCEPTION 'At least one role is required';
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
    IF EXISTS (SELECT 1 FROM unnest(_roles) AS x WHERE x::text IN ('owner', 'admin')) THEN
      RAISE EXCEPTION 'Only the Owner can assign Admin or Owner roles';
    END IF;
  END IF;

  IF caller_is_owner
     AND _user_id = auth.uid()
     AND public.has_role(_user_id, 'owner'::app_role)
     AND NOT EXISTS (SELECT 1 FROM unnest(_roles) AS x WHERE x::text = 'owner') THEN
    RAISE EXCEPTION 'Owner cannot remove their own Owner role';
  END IF;

  DELETE FROM public.user_roles WHERE user_id = _user_id;
  FOREACH r IN ARRAY _roles LOOP
    INSERT INTO public.user_roles (user_id, role)
    VALUES (_user_id, r)
    ON CONFLICT (user_id, role) DO NOTHING;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_user_roles(uuid, app_role[]) TO authenticated;

-- 4. Ensure update_employee RPC and profiles UPDATE RLS policy exist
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
    IF target_is_privileged AND _user_id <> auth.uid() THEN
      RAISE EXCEPTION 'Only the Owner can edit an Admin or Owner account';
    END IF;
    IF _role IS NOT NULL AND _role::text IN ('owner', 'admin') AND _user_id <> auth.uid() THEN
      RAISE EXCEPTION 'Only the Owner can assign Admin or Owner roles';
    END IF;
  END IF;

  UPDATE public.profiles
  SET display_name = _profile->>'display_name',
      phone = nullif(_profile->>'phone', ''),
      department = nullif(_profile->>'department', ''),
      job_title = nullif(_profile->>'job_title', ''),
      employee_status = coalesce(nullif(_profile->>'employee_status', ''), employee_status),
      admin_notes = nullif(_profile->>'admin_notes', '')
  WHERE user_id = _user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee no longer available';
  END IF;

  IF _role IS NOT NULL THEN
    PERFORM public.set_user_roles(_user_id, ARRAY[_role]::app_role[]);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_employee(uuid, jsonb, app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_employee(uuid, jsonb, app_role) TO authenticated;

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
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner'::app_role)
  OR auth.uid() = user_id
  OR (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.has_role(user_id, 'owner'::app_role)
    AND NOT public.has_role(user_id, 'admin'::app_role)
  )
);
