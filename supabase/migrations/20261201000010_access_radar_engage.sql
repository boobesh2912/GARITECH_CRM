-- =====================================================================
-- Gari Tech HQ — 0010
--   • schema_version() so the app can tell if the database is up to date
--   • Co-founder role + default department per role
--   • Extra access: per-person permission grants (optionally expiring) + access requests
--   • Founder Radar (leadership-only briefing)
--   • Engagement: daily goal/streak, team wins feed, app settings (targets)
-- =====================================================================

create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 10 $$;
revoke execute on function public.schema_version() from public, anon;
grant execute on function public.schema_version() to authenticated;

-- ---------------------------------------------------------------------
-- Roles: default department + Co-founder
-- ---------------------------------------------------------------------
alter table public.roles add column default_department text check (default_department is null or length(default_department) <= 60);
update public.roles set default_department = case key
  when 'founder' then 'Leadership' when 'manager' then 'Operations'
  when 'sales_intern' then 'Sales' when 'content_intern' then 'Content' end;

insert into public.permissions (key, category, description) values
  ('access.manage', 'People',    'Give people extra access and approve their access requests'),
  ('radar.view',    'Dashboard', 'Open the Founder Radar (private leadership briefing)')
on conflict (key) do nothing;

insert into public.roles (key, name, description, is_founder, is_system, default_department) values
  ('cofounder', 'Co-founder', 'Leadership access to everything except changing roles and their permissions', false, true, 'Leadership')
on conflict (key) do nothing;
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p where r.key = 'cofounder'
on conflict do nothing;

create or replace function public.set_role_default_department(p_role_id uuid, p_department text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_founder() then
    raise exception 'Only the founder can change role defaults.' using errcode = '42501';
  end if;
  update public.roles set default_department = nullif(trim(p_department), '') where id = p_role_id;
  if not found then raise exception 'Role not found.' using errcode = '22023'; end if;
  perform public.log_audit('role.default_department_changed', 'role', p_role_id, jsonb_build_object('department', p_department));
end $$;
revoke execute on function public.set_role_default_department(uuid, text) from public, anon;

-- ---------------------------------------------------------------------
-- Extra access: individual grants on top of the role (optionally expiring)
-- ---------------------------------------------------------------------
create table public.user_permissions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  granted_by uuid references public.profiles (id),
  reason text check (reason is null or length(reason) <= 500),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (profile_id, permission_key)
);
create index user_permissions_profile_idx on public.user_permissions (profile_id);

-- has_permission now also honours unexpired individual grants.
create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.id = p.role_id
    left join public.role_permissions rp on rp.role_id = r.id and rp.permission_key = p_permission
    where p.id = auth.uid() and p.status = 'active'
      and (r.is_founder or rp.permission_key is not null
           or exists (select 1 from public.user_permissions up
                      where up.profile_id = p.id and up.permission_key = p_permission
                        and (up.expires_at is null or up.expires_at > now())))
  )
$$;

create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  permission_keys text[] not null check (cardinality(permission_keys) between 1 and 10),
  reason text not null check (length(trim(reason)) between 3 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'withdrawn')),
  granted_keys text[],
  grant_days int,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now()
);
create index access_requests_status_idx on public.access_requests (status, created_at);
create index access_requests_requester_idx on public.access_requests (requester_id, created_at desc);

-- Internal: apply grants (caller already authorised).
create or replace function public._grant_access(p_profile uuid, p_keys text[], p_days int, p_reason text, p_by uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  foreach k in array p_keys loop
    insert into public.user_permissions (profile_id, permission_key, granted_by, reason, expires_at)
    values (p_profile, k, p_by, nullif(trim(p_reason), ''), case when p_days is null then null else now() + make_interval(days => p_days) end)
    on conflict (profile_id, permission_key) do update
      set granted_by = excluded.granted_by, reason = excluded.reason, expires_at = excluded.expires_at, created_at = now();
  end loop;
end $$;
revoke execute on function public._grant_access(uuid, text[], int, text, uuid) from public, anon, authenticated;

-- Validates keys / grantor limits shared by grant + approve.
create or replace function public._check_grant(p_target uuid, p_keys text[], p_days int)
returns void language plpgsql security definer set search_path = '' as $$
declare k text; v_is_founder boolean;
begin
  if p_keys is null or cardinality(p_keys) = 0 then raise exception 'Choose at least one permission.' using errcode = '22023'; end if;
  if p_days is not null and (p_days < 1 or p_days > 365) then raise exception 'Duration must be 1–365 days (or no expiry).' using errcode = '22023'; end if;
  select r.is_founder into v_is_founder from public.profiles p join public.roles r on r.id = p.role_id where p.id = p_target;
  if v_is_founder is null then raise exception 'Employee not found.' using errcode = '22023'; end if;
  if v_is_founder then raise exception 'The founder already has every permission.' using errcode = '22023'; end if;
  foreach k in array p_keys loop
    if not exists (select 1 from public.permissions where key = k) then raise exception 'Unknown permission: %', k using errcode = '22023'; end if;
    if not public.is_founder() and not public.has_permission(k) then
      raise exception 'You cannot give access you do not have yourself (%).', k using errcode = '42501';
    end if;
  end loop;
end $$;
revoke execute on function public._check_grant(uuid, text[], int) from public, anon, authenticated;

create or replace function public.grant_user_permission(p_profile_id uuid, p_keys text[], p_duration_days int default null, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('access.manage') then
    raise exception 'You do not have permission to give extra access.' using errcode = '42501';
  end if;
  if p_profile_id = auth.uid() and not public.is_founder() then
    raise exception 'You cannot give yourself extra access.' using errcode = '42501';
  end if;
  perform public._check_grant(p_profile_id, p_keys, p_duration_days);
  perform public._grant_access(p_profile_id, p_keys, p_duration_days, p_reason, auth.uid());
  perform public.log_audit('access.granted', 'profile', p_profile_id,
    jsonb_build_object('keys', p_keys, 'days', p_duration_days, 'reason', p_reason));
  perform public.notify(p_profile_id, 'access.granted', 'You were given extra access',
    array_to_string(p_keys, ', ') || case when p_duration_days is null then '' else ' for ' || p_duration_days || ' day(s)' end, '/me');
end $$;

create or replace function public.revoke_user_permission(p_profile_id uuid, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('access.manage') then
    raise exception 'You do not have permission to change access.' using errcode = '42501';
  end if;
  delete from public.user_permissions where profile_id = p_profile_id and permission_key = p_key;
  if not found then raise exception 'That extra access does not exist.' using errcode = '22023'; end if;
  perform public.log_audit('access.revoked', 'profile', p_profile_id, jsonb_build_object('key', p_key));
  perform public.notify(p_profile_id, 'access.revoked', 'Extra access removed', p_key, '/me');
end $$;

create or replace function public.request_access(p_keys text[], p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_missing text[]; v_name text;
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  if p_keys is null or cardinality(p_keys) = 0 then raise exception 'Choose what you need access to.' using errcode = '22023'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Please say why you need it.' using errcode = '22023'; end if;
  select array_agg(k) into v_missing from unnest(p_keys) k
   where exists (select 1 from public.permissions where key = k) and not public.has_permission(k);
  if v_missing is null then raise exception 'You already have all of that access.' using errcode = '22023'; end if;
  if (select count(*) from public.access_requests where requester_id = auth.uid() and status = 'pending') >= 3 then
    raise exception 'You already have 3 requests waiting. Please wait for a reply.' using errcode = '22023';
  end if;
  insert into public.access_requests (requester_id, permission_keys, reason)
  values (auth.uid(), v_missing, trim(p_reason)) returning id into v_id;
  select full_name into v_name from public.profiles where id = auth.uid();
  perform public.notify_permission_holders('access.manage', 'access.requested', 'Access request from ' || v_name,
    array_to_string(v_missing, ', ') || ' — ' || left(trim(p_reason), 120), '/people');
  return v_id;
end $$;

create or replace function public.withdraw_access_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.access_requests set status = 'withdrawn', decided_at = now()
   where id = p_request_id and requester_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Request not found or already decided.' using errcode = '22023'; end if;
end $$;

create or replace function public.decide_access_request(
  p_request_id uuid, p_approve boolean, p_duration_days int default null, p_note text default null, p_keys text[] default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v public.access_requests; v_keys text[];
begin
  if not public.has_permission('access.manage') then
    raise exception 'You do not have permission to decide access requests.' using errcode = '42501';
  end if;
  select * into v from public.access_requests where id = p_request_id for update;
  if v.id is null then raise exception 'Request not found.' using errcode = '22023'; end if;
  if v.status <> 'pending' then raise exception 'This request was already decided.' using errcode = '22023'; end if;
  if v.requester_id = auth.uid() and not public.is_founder() then
    raise exception 'You cannot approve your own request.' using errcode = '42501';
  end if;
  if p_approve then
    v_keys := coalesce(p_keys, v.permission_keys);
    if exists (select 1 from unnest(v_keys) k where k <> all (v.permission_keys)) then
      raise exception 'You can only approve what was asked for.' using errcode = '22023';
    end if;
    perform public._check_grant(v.requester_id, v_keys, p_duration_days);
    perform public._grant_access(v.requester_id, v_keys, p_duration_days, v.reason, auth.uid());
  elsif p_note is null or trim(p_note) = '' then
    raise exception 'Please give a short reason when saying no.' using errcode = '22023';
  end if;
  update public.access_requests
     set status = case when p_approve then 'approved' else 'denied' end, granted_keys = case when p_approve then v_keys end,
         grant_days = case when p_approve then p_duration_days end, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '')
   where id = p_request_id;
  perform public.log_audit(case when p_approve then 'access.request_approved' else 'access.request_denied' end, 'profile', v.requester_id,
    jsonb_build_object('request_id', p_request_id, 'keys', v_keys, 'days', p_duration_days, 'note', p_note));
  perform public.notify(v.requester_id, 'access.decided',
    case when p_approve then 'Access approved ✅' else 'Access request declined' end,
    case when p_approve then array_to_string(v_keys, ', ') || case when p_duration_days is null then '' else ' for ' || p_duration_days || ' day(s)' end
         else coalesce(trim(p_note), '') end, '/me');
end $$;

-- ---------------------------------------------------------------------
-- App settings (daily targets)
-- ---------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values ('daily_call_goal', '25'), ('daily_outreach_goal', '20');

create or replace function public.set_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_founder() then raise exception 'Only the founder can change targets.' using errcode = '42501'; end if;
  if p_key not in ('daily_call_goal', 'daily_outreach_goal') then raise exception 'Unknown setting.' using errcode = '22023'; end if;
  n := (p_value #>> '{}')::int;
  if n < 1 or n > 500 then raise exception 'Choose a number between 1 and 500.' using errcode = '22023'; end if;
  insert into public.app_settings (key, value, updated_by) values (p_key, to_jsonb(n), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  perform public.log_audit('setting.changed', 'setting', null, jsonb_build_object('key', p_key, 'value', n));
end $$;

-- ---------------------------------------------------------------------
-- Engagement: my daily progress + streak
-- ---------------------------------------------------------------------
create or replace function public.my_daily_progress(p_tz text default 'Asia/Kolkata')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone p_tz)::date;
  v_days date[];
  v_day date;
  v_streak int := 0;
  v_calls int; v_outreach int; v_week int;
  v_goal int; v_ogoal int;
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  select array_agg(distinct d) into v_days from (
    select (called_at at time zone p_tz)::date d from public.call_activities where caller_id = v_uid and called_at > now() - interval '400 days'
    union all
    select (occurred_at at time zone p_tz)::date from public.outreach_activities
     where actor_id = v_uid and kind in ('connection_request', 'message_sent', 'inmail') and occurred_at > now() - interval '400 days'
  ) x;
  v_days := coalesce(v_days, '{}');
  v_day := case when v_today = any (v_days) then v_today else v_today - 1 end;   -- today not over yet: the streak isn't broken
  while v_day = any (v_days) and v_streak < 400 loop v_streak := v_streak + 1; v_day := v_day - 1; end loop;
  select count(*) into v_calls from public.call_activities where caller_id = v_uid and (called_at at time zone p_tz)::date = v_today;
  select count(*) into v_outreach from public.outreach_activities
   where actor_id = v_uid and kind in ('connection_request', 'message_sent', 'inmail') and (occurred_at at time zone p_tz)::date = v_today;
  select count(*) into v_week from public.call_activities where caller_id = v_uid and called_at >= (date_trunc('week', now() at time zone p_tz)) at time zone p_tz;
  select coalesce((value #>> '{}')::int, 25) into v_goal from public.app_settings where key = 'daily_call_goal';
  select coalesce((value #>> '{}')::int, 20) into v_ogoal from public.app_settings where key = 'daily_outreach_goal';
  return jsonb_build_object('calls_today', v_calls, 'outreach_today', v_outreach, 'calls_this_week', v_week,
    'call_goal', coalesce(v_goal, 25), 'outreach_goal', coalesce(v_ogoal, 20), 'streak_days', v_streak, 'active_today', v_today = any (v_days));
end $$;

-- ---------------------------------------------------------------------
-- Team wins feed (positive, not a ranking)
-- ---------------------------------------------------------------------
create or replace function public.team_wins(p_limit int default 12)
returns table (kind text, happened_at timestamptz, who text, what text)
language plpgsql stable security definer set search_path = '' as $$
declare v_leads boolean;
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  v_leads := public.has_permission('leads.view');
  return query
  select * from (
    select 'meeting'::text, c.called_at, p.full_name, 'booked a meeting with ' || l.business_name
      from public.call_activities c join public.profiles p on p.id = c.caller_id join public.leads l on l.id = c.lead_id
     where v_leads and c.outcome_key = 'meeting_booked' and c.called_at > now() - interval '14 days'
    union all
    select 'interested', c.called_at, p.full_name, 'got an interested lead: ' || l.business_name
      from public.call_activities c join public.profiles p on p.id = c.caller_id join public.leads l on l.id = c.lead_id
     where v_leads and c.outcome_key in ('interested', 'requested_pricing', 'requested_portfolio') and c.called_at > now() - interval '14 days'
    union all
    select 'reply', o.occurred_at, p.full_name, 'got a LinkedIn reply from ' || coalesce(l.contact_person, l.business_name)
      from public.outreach_activities o join public.profiles p on p.id = o.actor_id join public.leads l on l.id = o.lead_id
     where v_leads and o.kind = 'reply_received' and o.occurred_at > now() - interval '14 days'
    union all
    select 'won', h.created_at, coalesce(p.full_name, 'The team'), 'won ' || l.business_name || ' 🎉'
      from public.lead_stage_history h join public.leads l on l.id = h.lead_id left join public.profiles p on p.id = h.changed_by
     where v_leads and h.to_stage = 'won' and h.created_at > now() - interval '30 days'
    union all
    select 'task', r.created_at, p.full_name, 'had a task approved ✅'
      from public.task_reviews r join public.tasks t on t.id = r.task_id join public.profiles p on p.id = t.assignee_id
     where r.decision = 'approved' and r.created_at > now() - interval '14 days'
  ) w(kind, happened_at, who, what)
  order by happened_at desc limit least(greatest(coalesce(p_limit, 12), 1), 50);
end $$;

-- ---------------------------------------------------------------------
-- Founder Radar: everything that needs a decision, in one call
-- ---------------------------------------------------------------------
create or replace function public.founder_radar(p_tz text default 'Asia/Kolkata')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone p_tz)::date;
  v_day_start timestamptz := (v_today::timestamp) at time zone p_tz;
  v jsonb;
begin
  if not public.has_permission('radar.view') then
    raise exception 'The Radar is a leadership-only view.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'decisions', jsonb_build_object(
      'access_requests', (select count(*) from public.access_requests where status = 'pending'),
      'task_assignments', (select count(*) from public.task_assignment_requests where status = 'pending'),
      'awaiting_review', (select count(*) from public.tasks where status = 'submitted'),
      'pending_people', (select count(*) from public.profiles where status = 'pending_approval'),
      'unassigned_hot_leads', (select count(*) from public.leads where archived_at is null and owner_id is null and call_priority = 1),
      'forgotten_checkouts', (select count(*) from public.attendance_sessions where checked_out_at is null and checked_in_at < now() - interval '16 hours'),
      'internships_ending', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'end_date', d.end_date, 'days_left', d.end_date - v_today) order by d.end_date)
                                      from public.employee_details d join public.profiles p on p.id = d.profile_id
                                      where p.status = 'active' and d.end_date is not null and d.end_date <= v_today + 14), '[]'::jsonb)
    ),
    'momentum', jsonb_build_object(
      'calls_today', (select count(*) from public.call_activities where called_at >= v_day_start),
      'calls_yesterday', (select count(*) from public.call_activities where called_at >= v_day_start - interval '1 day' and called_at < v_day_start),
      'connected_today', (select count(*) from public.call_activities c join public.call_outcomes o on o.key = c.outcome_key where c.called_at >= v_day_start and o.is_connected),
      'leads_added_7d', (select count(*) from public.leads where created_at > now() - interval '7 days'),
      'linkedin_replies_7d', (select count(*) from public.outreach_activities where kind = 'reply_received' and occurred_at > now() - interval '7 days'),
      'meetings_booked_7d', (select count(*) from public.call_activities where outcome_key = 'meeting_booked' and called_at > now() - interval '7 days')
    ),
    'hot_stale', coalesce((
      select jsonb_agg(x order by x.days_quiet desc nulls first) from (
        select l.id, l.business_name as name, l.stage_key, p.full_name as owner,
               (extract(day from now() - coalesce(l.last_contacted_at, l.created_at)))::int as days_quiet
          from public.leads l left join public.profiles p on p.id = l.owner_id
         where l.archived_at is null and l.stage_key in ('interested', 'qualified', 'meeting_booked', 'proposal_sent', 'negotiation', 'li_replied')
           and coalesce(l.last_contacted_at, l.created_at) < now() - interval '3 days'
         order by coalesce(l.last_contacted_at, l.created_at) limit 8) x), '[]'::jsonb),
    'checked_in_now', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'since', s.checked_in_at) order by s.checked_in_at)
                                from public.attendance_sessions s join public.profiles p on p.id = s.profile_id where s.checked_out_at is null), '[]'::jsonb),
    'money', (select jsonb_build_object(
        'invested_paise', coalesce(sum(amount_paise) filter (where kind = 'investment'), 0),
        'returns_paise', coalesce(sum(amount_paise) filter (where kind = 'return'), 0),
        'expenses_paise', coalesce(sum(amount_paise) filter (where kind = 'expense'), 0)) from public.finance_entries where archived_at is null)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.user_permissions enable row level security;
alter table public.access_requests enable row level security;
alter table public.app_settings enable row level security;
revoke all on public.user_permissions, public.access_requests, public.app_settings from anon;
revoke insert, update, delete, truncate on public.user_permissions, public.access_requests, public.app_settings from authenticated;

create policy user_permissions_read on public.user_permissions for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('access.manage'));
create policy access_requests_read on public.access_requests for select to authenticated
  using (requester_id = auth.uid() or public.has_permission('access.manage'));
create policy app_settings_read on public.app_settings for select to authenticated using (public.is_active_user());

revoke execute on function public.grant_user_permission(uuid, text[], int, text) from public, anon;
revoke execute on function public.revoke_user_permission(uuid, text) from public, anon;
revoke execute on function public.request_access(text[], text) from public, anon;
revoke execute on function public.withdraw_access_request(uuid) from public, anon;
revoke execute on function public.decide_access_request(uuid, boolean, int, text, text[]) from public, anon;
revoke execute on function public.set_setting(text, jsonb) from public, anon;
revoke execute on function public.my_daily_progress(text) from public, anon;
revoke execute on function public.team_wins(int) from public, anon;
revoke execute on function public.founder_radar(text) from public, anon;
