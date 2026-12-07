-- 0017: founder visibility into calling.
--   * leads remember their latest call (who, when, outcome) → real filters on the lead list
--   * call_actions: "I dealt with what the intern asked for" (call log itself stays append-only)
--   * action_inbox(): the intern requests (send pricing / portfolio, book meeting, call back…), most urgent first
--   * team_call_summary(): per person per day (IST): calls, connected, interested, first/last call, check-in/out
create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 17 $$;

alter table public.leads
  add column last_call_at timestamptz,
  add column last_call_outcome text references public.call_outcomes (key),
  add column last_caller_id uuid references public.profiles (id);
create index leads_last_caller_idx on public.leads (last_caller_id) where last_caller_id is not null;
create index leads_last_outcome_idx on public.leads (last_call_outcome) where last_call_outcome is not null;

update public.leads l set last_call_at = c.called_at, last_call_outcome = c.outcome_key, last_caller_id = c.caller_id
from (select distinct on (lead_id) lead_id, called_at, outcome_key, caller_id
      from public.call_activities order by lead_id, called_at desc, created_at desc) c
where c.lead_id = l.id;

create or replace function public.call_activities_track_last()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.leads set last_call_at = new.called_at, last_call_outcome = new.outcome_key, last_caller_id = new.caller_id
  where id = new.lead_id and (last_call_at is null or new.called_at >= last_call_at);
  return null;
end $$;
create trigger call_activities_last after insert on public.call_activities
  for each row execute function public.call_activities_track_last();
revoke execute on function public.call_activities_track_last() from public, anon, authenticated;

-- ---- call_actions -----------------------------------------------------------------------------------------
create table public.call_actions (
  call_id uuid primary key references public.call_activities (id) on delete cascade,
  done_by uuid not null references public.profiles (id),
  done_at timestamptz not null default now(),
  note text check (note is null or length(note) <= 1000)
);
alter table public.call_actions enable row level security;
revoke all on public.call_actions from anon;
revoke insert, update, delete, truncate on public.call_actions from authenticated;
create policy call_actions_read on public.call_actions for select to authenticated using (public.has_permission('leads.edit_all'));

create or replace function public.mark_call_actioned(p_call_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('leads.edit_all') then raise exception 'You do not have permission to do that.' using errcode = '42501'; end if;
  if not exists (select 1 from public.call_activities where id = p_call_id) then raise exception 'Call not found.' using errcode = '22023'; end if;
  insert into public.call_actions (call_id, done_by, note) values (p_call_id, auth.uid(), nullif(trim(p_note), ''))
  on conflict (call_id) do update set done_by = auth.uid(), done_at = now(), note = nullif(trim(p_note), '');
  perform public.log_audit('call.actioned', 'call_activity', p_call_id, '{}'::jsonb);
end $$;

create or replace function public.reopen_call_action(p_call_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('leads.edit_all') then raise exception 'You do not have permission to do that.' using errcode = '42501'; end if;
  delete from public.call_actions where call_id = p_call_id;
end $$;

-- ---- the inbox ------------------------------------------------------------------------------------------------
create or replace function public.action_inbox(p_status text default 'open', p_limit int default 200)
returns table (call_id uuid, lead_id uuid, business_name text, phone text, caller_id uuid, caller_name text, called_at timestamptz,
               outcome_key text, outcome_label text, notes text, next_action text, urgency int, waiting_hours int,
               done_at timestamptz, done_by_name text, done_note text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.has_permission('leads.edit_all') then raise exception 'You do not have permission to do that.' using errcode = '42501'; end if;
  return query
  with latest as (
    select distinct on (c.lead_id) c.* from public.call_activities c
    where c.called_at > now() - interval '90 days' order by c.lead_id, c.called_at desc, c.created_at desc)
  select c.id, l.id, l.business_name, l.phone, c.caller_id, p.full_name, c.called_at, c.outcome_key, o.label, c.notes, c.next_action,
         case when c.outcome_key in ('requested_pricing', 'requested_portfolio') then 1
              when c.outcome_key = 'meeting_booked' then 2 when c.outcome_key = 'interested' then 3
              when c.outcome_key in ('call_back', 'follow_up_required') then 4 else 5 end,
         (extract(epoch from (now() - c.called_at)) / 3600)::int,
         a.done_at, ap.full_name, a.note
  from latest c
  join public.leads l on l.id = c.lead_id and l.archived_at is null
  join public.call_outcomes o on o.key = c.outcome_key
  join public.profiles p on p.id = c.caller_id
  left join public.call_actions a on a.call_id = c.id
  left join public.profiles ap on ap.id = a.done_by
  where (c.outcome_key in ('requested_pricing', 'requested_portfolio', 'meeting_booked', 'interested', 'call_back', 'follow_up_required')
         or nullif(trim(coalesce(c.next_action, '')), '') is not null)
    and ((p_status = 'open' and a.call_id is null) or (p_status = 'done' and a.call_id is not null) or p_status = 'all')
  order by (a.call_id is not null), 12, c.called_at
  limit least(greatest(p_limit, 1), 500);
end $$;

-- ---- team activity -----------------------------------------------------------------------------------------------
create or replace function public.team_call_summary(p_from timestamptz, p_to timestamptz, p_caller uuid default null)
returns table (profile_id uuid, full_name text, day date, calls int, connected int, interested int,
               first_call timestamptz, last_call timestamptz, first_check_in timestamptz, last_check_out timestamptz, minutes_in int)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.has_permission('reports.view') then raise exception 'You do not have permission to do that.' using errcode = '42501'; end if;
  return query
  with c as (
    select a.caller_id as pid, (a.called_at at time zone 'Asia/Kolkata')::date as d, count(*)::int as n,
           count(*) filter (where o.is_connected)::int as conn,
           count(*) filter (where a.outcome_key in ('interested', 'requested_pricing', 'requested_portfolio', 'meeting_booked'))::int as hot,
           min(a.called_at) as f, max(a.called_at) as l
    from public.call_activities a join public.call_outcomes o on o.key = a.outcome_key
    where a.called_at >= p_from and a.called_at < p_to and (p_caller is null or a.caller_id = p_caller)
    group by 1, 2),
  s as (
    select t.profile_id as pid, (t.checked_in_at at time zone 'Asia/Kolkata')::date as d, min(t.checked_in_at) as fin,
           max(t.checked_out_at) as lout,
           (sum(extract(epoch from (coalesce(t.checked_out_at, least(now(), t.checked_in_at + interval '12 hours')) - t.checked_in_at))) / 60)::int as mins
    from public.attendance_sessions t
    where t.checked_in_at >= p_from and t.checked_in_at < p_to and (p_caller is null or t.profile_id = p_caller)
    group by 1, 2)
  select pr.id, pr.full_name, coalesce(c.d, s.d), coalesce(c.n, 0), coalesce(c.conn, 0), coalesce(c.hot, 0), c.f, c.l, s.fin, s.lout, coalesce(s.mins, 0)
  from c full outer join s on s.pid = c.pid and s.d = c.d
  join public.profiles pr on pr.id = coalesce(c.pid, s.pid)
  order by coalesce(c.d, s.d) desc, pr.full_name;
end $$;

revoke execute on function public.mark_call_actioned(uuid, text) from public, anon;
revoke execute on function public.reopen_call_action(uuid) from public, anon;
revoke execute on function public.action_inbox(text, int) from public, anon;
revoke execute on function public.team_call_summary(timestamptz, timestamptz, uuid) from public, anon;
