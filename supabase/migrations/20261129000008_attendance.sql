-- =====================================================================
-- Gari Tech HQ — 0008 Check-in / check-out
-- Voluntary and self-reported: one click to check in, one to check out.
-- It stays "checked in" across tabs, devices and logouts until checkout.
-- No screen/activity tracking.
-- =====================================================================

insert into public.permissions (key, category, description) values
  ('attendance.view_team', 'Team', 'See who is checked in and everyone''s hours')
on conflict (key) do nothing;
insert into public.role_permissions (role_id, permission_key)
select r.id, 'attendance.view_team' from public.roles r where r.key = 'manager'
on conflict do nothing;

create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz,
  work_note text check (work_note is null or length(work_note) <= 1000),
  closed_by uuid references public.profiles (id),   -- set when someone else closed it
  created_at timestamptz not null default now(),
  check (checked_out_at is null or checked_out_at >= checked_in_at)
);
create unique index attendance_one_open_per_person on public.attendance_sessions (profile_id) where checked_out_at is null;
create index attendance_profile_idx on public.attendance_sessions (profile_id, checked_in_at desc);
create index attendance_in_idx on public.attendance_sessions (checked_in_at desc);

create or replace function public.check_in()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  select id into v_id from public.attendance_sessions where profile_id = auth.uid() and checked_out_at is null;
  if v_id is not null then return v_id; end if;   -- already checked in: idempotent
  insert into public.attendance_sessions (profile_id) values (auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.check_out(p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  update public.attendance_sessions
     set checked_out_at = now(), work_note = nullif(trim(p_note), '')
   where profile_id = auth.uid() and checked_out_at is null
  returning id into v_id;
  if v_id is null then raise exception 'You are not checked in.' using errcode = '22023'; end if;
  return v_id;
end $$;

-- Someone forgot to check out: the founder (or anyone who manages employees) can close it.
create or replace function public.force_check_out(p_session_id uuid, p_out_at timestamptz default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.attendance_sessions; v_out timestamptz;
begin
  if not public.has_permission('employees.manage') then
    raise exception 'You do not have permission to close someone else''s session.' using errcode = '42501';
  end if;
  select * into v from public.attendance_sessions where id = p_session_id for update;
  if v.id is null or v.checked_out_at is not null then
    raise exception 'That session is not open.' using errcode = '22023';
  end if;
  v_out := least(coalesce(p_out_at, now()), now());
  if v_out < v.checked_in_at then raise exception 'Check-out cannot be before check-in.' using errcode = '22023'; end if;
  update public.attendance_sessions
     set checked_out_at = v_out, closed_by = auth.uid(),
         work_note = coalesce(nullif(trim(p_note), ''), 'Closed by ' || (select full_name from public.profiles where id = auth.uid()))
   where id = p_session_id;
  perform public.log_audit('attendance.force_closed', 'attendance_session', p_session_id, jsonb_build_object('profile_id', v.profile_id));
end $$;

-- Per-person totals. Open sessions count up to "now" (or the end of the range).
create or replace function public.attendance_summary(p_from timestamptz, p_to timestamptz, p_tz text default 'Asia/Kolkata')
returns table (profile_id uuid, full_name text, seconds_worked bigint, days_present bigint, sessions bigint,
               checked_in_now boolean, since timestamptz, looks_forgotten boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('attendance.view_team') then
    raise exception 'You do not have permission to see team attendance.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  return query
  select p.id, p.full_name,
    coalesce(sum(extract(epoch from (least(coalesce(s.checked_out_at, now()), p_to) - greatest(s.checked_in_at, p_from)))) filter (where s.id is not null), 0)::bigint,
    count(distinct (s.checked_in_at at time zone p_tz)::date),
    count(s.id),
    bool_or(s.checked_out_at is null and s.id is not null),
    max(s.checked_in_at) filter (where s.checked_out_at is null),
    coalesce(bool_or(s.checked_out_at is null and s.checked_in_at < now() - interval '16 hours'), false)
  from public.profiles p
  left join public.attendance_sessions s
    on s.profile_id = p.id and s.checked_in_at < p_to and coalesce(s.checked_out_at, now()) > p_from
  where p.status = 'active'
  group by p.id, p.full_name
  order by p.full_name;
end $$;

alter table public.attendance_sessions enable row level security;
revoke all on public.attendance_sessions from anon;
revoke insert, update, delete, truncate on public.attendance_sessions from authenticated;
create policy attendance_read on public.attendance_sessions for select to authenticated
  using ((profile_id = auth.uid() and public.is_active_user()) or public.has_permission('attendance.view_team'));

revoke execute on function public.check_in() from public, anon;
revoke execute on function public.check_out(text) from public, anon;
revoke execute on function public.force_check_out(uuid, timestamptz, text) from public, anon;
revoke execute on function public.attendance_summary(timestamptz, timestamptz, text) from public, anon;
