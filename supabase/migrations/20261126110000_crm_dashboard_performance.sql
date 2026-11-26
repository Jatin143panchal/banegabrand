-- Keep dashboard transfers proportional to team size. Table policies apply to each aggregate.
CREATE FUNCTION public.crm_dashboard_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH lead_stats AS (
    SELECT count(*) AS total_leads, count(assigned_to) AS assigned_leads,
      count(*) FILTER (WHERE coalesce(business_status,'') IN ('','active') AND coalesce(stage,'') <> 'lost') AS active_leads,
      count(*) FILTER (WHERE business_status = 'no-go') AS no_go_leads,
      count(*) FILTER (WHERE business_status = 'done') AS done_leads
    FROM public.leads
  ), deal_stats AS (
    SELECT count(*) FILTER (WHERE stage NOT IN ('closed_won','closed_lost')) AS open_deals,
      coalesce(sum(value) FILTER (WHERE stage NOT IN ('closed_won','closed_lost')),0) AS pipeline,
      coalesce(sum(value) FILTER (WHERE stage = 'closed_won'),0) AS won_revenue
    FROM public.deals
  ), task_counts AS (
    SELECT assigned_to, count(*) AS total,
      count(*) FILTER (WHERE coalesce(nullif(task_status,''), CASE WHEN completed THEN 'completed' ELSE 'pending' END) = 'completed') AS completed
    FROM public.activities GROUP BY assigned_to
  )
  SELECT to_jsonb(l) || to_jsonb(d) || jsonb_build_object(
    'total_tasks', coalesce(sum(t.total),0), 'completed_tasks', coalesce(sum(t.completed),0),
    'by_employee', coalesce(jsonb_object_agg(t.assigned_to,jsonb_build_object('total',t.total,'completed',t.completed))
      FILTER (WHERE t.assigned_to IS NOT NULL),'{}'::jsonb))
  FROM lead_stats l CROSS JOIN deal_stats d LEFT JOIN task_counts t ON true GROUP BY l,d
$$;
REVOKE ALL ON FUNCTION public.crm_dashboard_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_dashboard_summary() TO authenticated;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_created_id ON public.activities(created_at DESC,id);

CREATE FUNCTION public.employee_assigned_lead_totals()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(assigned_to,total),'{}'::jsonb)
  FROM (SELECT assigned_to,count(*) AS total FROM public.leads
        WHERE assigned_to IS NOT NULL GROUP BY assigned_to) counts
$$;
REVOKE ALL ON FUNCTION public.employee_assigned_lead_totals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.employee_assigned_lead_totals() TO authenticated;
