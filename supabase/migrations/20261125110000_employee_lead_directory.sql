-- Older Auth accounts may own leads without a matching directory profile.
INSERT INTO public.profiles (user_id, display_name, email)
SELECT u.id, COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'), ''),
                      NULLIF(split_part(u.email, '@', 1), ''), u.id::text), u.email
FROM auth.users u
WHERE EXISTS (SELECT FROM public.leads l WHERE l.assigned_to = u.id)
  AND NOT EXISTS (SELECT FROM public.profiles p WHERE p.user_id = u.id)
ON CONFLICT (user_id) DO NOTHING;

CREATE VIEW public.employee_lead_directory WITH (security_invoker = true) AS
SELECT d.*, COALESCE(t.assigned_leads, 0) AS assigned_leads
FROM public.employee_directory d
LEFT JOIN (
  SELECT assigned_to, count(*) AS assigned_leads
  FROM public.leads
  WHERE assigned_to IS NOT NULL
  GROUP BY assigned_to
) t ON t.assigned_to = d.user_id;
GRANT SELECT ON public.employee_lead_directory TO authenticated;
