-- =====================================================================
-- Gari Tech HQ — 0005 Dashboard metrics, employee performance, storage
-- Metric definitions are documented in docs/DATABASE.md (“Metric definitions”).
-- =====================================================================

-- Outcomes that signal interest from the prospect.
create or replace function public.interest_outcomes()
returns text[] language sql immutable set search_path = '' as $$
  select array['interested', 'requested_portfolio', 'requested_pricing', 'meeting_booked']
$$;

-- ---------------------------------------------------------------------
-- Sales / operations metrics for a period.
--   p_user NULL  → team-wide (requires dashboard.view_team)
--   p_user = me  → personal metrics (any active user)
-- ---------------------------------------------------------------------
create or replace function public.dashboard_metrics(
  p_from timestamptz, p_to timestamptz, p_user uuid default null, p_tz text default 'Asia/Kolkata'
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_today_start timestamptz;
  v_today_end timestamptz;
  v_result jsonb;
  v_can_sales boolean;
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  if (p_user is null or p_user <> v_uid) and not public.has_permission('dashboard.view_team') then
    raise exception 'You can only view your own metrics.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  v_can_sales := public.has_permission('leads.view');
  v_today_start := (date_trunc('day', now() at time zone p_tz)) at time zone p_tz;
  v_today_end := v_today_start + interval '1 day';

  with calls as (
    select c.*, o.is_connected
    from public.call_activities c join public.call_outcomes o on o.key = c.outcome_key
    where v_can_sales and c.called_at >= p_from and c.called_at < p_to
      and (p_user is null or c.caller_id = p_user)
  ),
  leads_scope as (
    select l.* from public.leads l
    where v_can_sales and l.archived_at is null and (p_user is null or l.owner_id = p_user)
  ),
  fu as (
    select f.* from public.follow_ups f
    where v_can_sales and (p_user is null or f.owner_id = p_user)
  ),
  tk as (
    select t.* from public.tasks t
    where (p_user is null or t.assignee_id = p_user)
      and t.status not in ('assignment_rejected')
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'timezone', p_tz, 'user_id', p_user),
    'calls', jsonb_build_object(
      'attempts', (select count(*) from calls),
      'unique_leads', (select count(distinct lead_id) from calls),
      'connected', (select count(*) from calls where is_connected),
      'not_connected', (select count(*) from calls where not is_connected),
      'interested_leads', (select count(distinct lead_id) from calls where outcome_key = any (public.interest_outcomes())),
      'meetings_booked', (select count(*) from calls where outcome_key = 'meeting_booked'),
      'wrong_numbers', (select count(*) from calls where outcome_key = 'wrong_number'),
      'do_not_contact', (select count(*) from calls where outcome_key = 'do_not_contact'),
      'follow_ups_generated', (select count(*) from calls where follow_up_id is not null),
      'by_outcome', coalesce((
        select jsonb_agg(jsonb_build_object('key', o.key, 'label', o.label, 'is_connected', o.is_connected,
                                            'count', (select count(*) from calls c where c.outcome_key = o.key))
                         order by o.sort_order)
        from public.call_outcomes o), '[]'::jsonb),
      'rejection_reasons', coalesce((
        select jsonb_agg(jsonb_build_object('label', x.label, 'count', x.n) order by x.n desc)
        from (select coalesce(lv.label, 'No reason given') as label, count(*) as n
              from calls c left join public.lookup_values lv on lv.id = c.rejection_reason_id
              where c.outcome_key in ('not_interested', 'no_requirement')
              group by 1) x), '[]'::jsonb)
    ),
    'leads', jsonb_build_object(
      'total', (select count(*) from leads_scope),
      'added_in_period', (select count(*) from public.leads l
                          where v_can_sales and l.created_at >= p_from and l.created_at < p_to
                            and (p_user is null or l.created_by = p_user)),
      'added_today', (select count(*) from public.leads l
                      where v_can_sales and l.created_at >= v_today_start and l.created_at < v_today_end
                        and (p_user is null or l.created_by = p_user)),
      'unassigned', (select count(*) from leads_scope where owner_id is null),
      'by_stage', coalesce((
        select jsonb_agg(jsonb_build_object('key', s.key, 'label', s.label,
                                            'count', (select count(*) from leads_scope l where l.stage_key = s.key))
                         order by s.sort_order)
        from public.pipeline_stages s), '[]'::jsonb)
    ),
    'follow_ups', jsonb_build_object(
      'due_today', (select count(*) from fu where status = 'pending' and due_at >= v_today_start and due_at < v_today_end),
      'overdue', (select count(*) from fu where status = 'pending' and due_at < now()),
      'upcoming', (select count(*) from fu where status = 'pending' and due_at >= v_today_end),
      'completed_in_period', (select count(*) from fu where status = 'completed' and completed_at >= p_from and completed_at < p_to),
      'completed_on_time_in_period', (select count(*) from fu where status = 'completed'
                                        and completed_at >= p_from and completed_at < p_to and completed_at <= due_at + interval '1 day')
    ),
    'tasks', jsonb_build_object(
      'awaiting_approval', (select count(*) from tk where status = 'awaiting_approval'),
      'pending', (select count(*) from tk where status in ('not_started', 'in_progress', 'revision_required')),
      'in_progress', (select count(*) from tk where status = 'in_progress'),
      'submitted', (select count(*) from tk where status = 'submitted'),
      'revision_required', (select count(*) from tk where status = 'revision_required'),
      'blocked', (select count(*) from tk where status = 'blocked'),
      'overdue', (select count(*) from tk where due_at < now()
                    and status in ('not_started', 'in_progress', 'revision_required', 'blocked')),
      'done_in_period', (select count(*) from tk where status in ('approved', 'completed')
                           and coalesce(approved_at, completed_at) >= p_from and coalesce(approved_at, completed_at) < p_to)
    ),
    'by_employee', case when p_user is null then coalesce((
      select jsonb_agg(row_to_json(e)::jsonb order by e.attempts desc, e.full_name)
      from (
        select p.id, p.full_name,
               (select count(*) from calls c where c.caller_id = p.id) as attempts,
               (select count(*) from calls c where c.caller_id = p.id and c.is_connected) as connected,
               (select count(distinct c.lead_id) from calls c where c.caller_id = p.id) as unique_leads,
               (select count(distinct c.lead_id) from calls c where c.caller_id = p.id
                  and c.outcome_key = any (public.interest_outcomes())) as interested_leads,
               (select count(*) from calls c where c.caller_id = p.id and c.outcome_key = 'meeting_booked') as meetings_booked,
               (select count(*) from public.leads l where v_can_sales and l.created_by = p.id
                  and l.created_at >= p_from and l.created_at < p_to) as leads_added
        from public.profiles p
        where p.status = 'active'
      ) e), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result;
  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- Employee performance (measurable work records only)
-- ---------------------------------------------------------------------
create or replace function public.employee_performance(p_from timestamptz, p_to timestamptz)
returns table (
  profile_id uuid, full_name text, role_name text, status public.employment_status,
  leads_added bigint, leads_owned bigint, leads_added_complete bigint, leads_added_with_duplicate_warning bigint,
  call_attempts bigint, connected_calls bigint, unique_leads_called bigint, interested_leads bigint,
  qualified_leads bigint, meetings_booked bigint,
  follow_ups_completed bigint, follow_ups_completed_on_time bigint, follow_ups_overdue bigint,
  tasks_assigned bigint, tasks_done bigint, tasks_done_on_time bigint, revisions_requested bigint, tasks_overdue bigint
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('reports.view') then
    raise exception 'You do not have permission to view performance reports.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  return query
  select p.id, p.full_name, r.name, p.status,
    (select count(*) from public.leads l where l.created_by = p.id and l.created_at >= p_from and l.created_at < p_to),
    (select count(*) from public.leads l where l.owner_id = p.id and l.archived_at is null),
    (select count(*) from public.leads l where l.created_by = p.id and l.created_at >= p_from and l.created_at < p_to
       and (l.phone is not null or l.email is not null) and l.industry_id is not null and l.source_id is not null and l.city is not null),
    (select count(distinct d.lead_id) from public.lead_duplicate_decisions d join public.leads l on l.id = d.lead_id
       where l.created_by = p.id and l.created_at >= p_from and l.created_at < p_to),
    (select count(*) from public.call_activities c where c.caller_id = p.id and c.called_at >= p_from and c.called_at < p_to),
    (select count(*) from public.call_activities c join public.call_outcomes o on o.key = c.outcome_key
       where c.caller_id = p.id and o.is_connected and c.called_at >= p_from and c.called_at < p_to),
    (select count(distinct c.lead_id) from public.call_activities c where c.caller_id = p.id and c.called_at >= p_from and c.called_at < p_to),
    (select count(distinct c.lead_id) from public.call_activities c where c.caller_id = p.id
       and c.outcome_key = any (public.interest_outcomes()) and c.called_at >= p_from and c.called_at < p_to),
    (select count(distinct h.lead_id) from public.lead_stage_history h join public.leads l on l.id = h.lead_id
       where h.to_stage = 'qualified' and h.created_at >= p_from and h.created_at < p_to
         and (l.owner_id = p.id or h.changed_by = p.id)),
    (select count(*) from public.call_activities c where c.caller_id = p.id and c.outcome_key = 'meeting_booked'
       and c.called_at >= p_from and c.called_at < p_to),
    (select count(*) from public.follow_ups f where f.owner_id = p.id and f.status = 'completed'
       and f.completed_at >= p_from and f.completed_at < p_to),
    (select count(*) from public.follow_ups f where f.owner_id = p.id and f.status = 'completed'
       and f.completed_at >= p_from and f.completed_at < p_to and f.completed_at <= f.due_at + interval '1 day'),
    (select count(*) from public.follow_ups f where f.owner_id = p.id and f.status = 'pending' and f.due_at < now()),
    (select count(*) from public.tasks t where t.assignee_id = p.id and t.created_at >= p_from and t.created_at < p_to
       and t.status not in ('awaiting_approval', 'assignment_rejected')),
    (select count(*) from public.tasks t where t.assignee_id = p.id and t.status in ('approved', 'completed')
       and coalesce(t.approved_at, t.completed_at) >= p_from and coalesce(t.approved_at, t.completed_at) < p_to),
    (select count(*) from public.tasks t where t.assignee_id = p.id and t.status in ('approved', 'completed')
       and coalesce(t.approved_at, t.completed_at) >= p_from and coalesce(t.approved_at, t.completed_at) < p_to
       and (t.due_at is null or coalesce(t.submitted_at, t.completed_at) <= t.due_at)),
    (select count(*) from public.task_reviews tr join public.tasks t on t.id = tr.task_id
       where t.assignee_id = p.id and tr.decision = 'revision_required' and tr.created_at >= p_from and tr.created_at < p_to),
    (select count(*) from public.tasks t where t.assignee_id = p.id and t.due_at < now()
       and t.status in ('not_started', 'in_progress', 'revision_required', 'blocked'))
  from public.profiles p join public.roles r on r.id = p.role_id
  where p.status in ('active', 'paused', 'completed')
  order by p.full_name;
end $$;

revoke execute on function public.dashboard_metrics(timestamptz, timestamptz, uuid, text) from public, anon;
revoke execute on function public.employee_performance(timestamptz, timestamptz) from public, anon;

-- ---------------------------------------------------------------------
-- Storage buckets and policies
-- ---------------------------------------------------------------------
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('task-files', 'task-files', false, 26214400, null),
  ('employee-docs', 'employee-docs', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Avatars: public read (unguessable paths), owner-only writes in <uid>/...
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Task files: <task_id>/<file>; visible to anyone who can view the task.
create policy task_files_read on storage.objects for select to authenticated
  using (bucket_id = 'task-files' and public.can_view_task(public.try_uuid((storage.foldername(name))[1])));
create policy task_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'task-files' and public.can_view_task(public.try_uuid((storage.foldername(name))[1])));
create policy task_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'task-files' and owner = auth.uid());

-- Employee documents: <profile_id>/<file>; private.
create policy employee_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and (public.has_permission('employees.private')
         or ((storage.foldername(name))[1] = auth.uid()::text and public.is_active_user())));
create policy employee_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-docs' and public.has_permission('employees.private'));
create policy employee_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'employee-docs' and public.has_permission('employees.private'));
