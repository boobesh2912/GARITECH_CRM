-- =====================================================================
-- Gari Tech HQ — 0006 Departments, engagement dates on invitations,
-- plain-language permissions, extra lead fields (priority, rating, ...).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Departments are an editable list
-- ---------------------------------------------------------------------
alter table public.lookup_values drop constraint if exists lookup_values_kind_check;
alter table public.lookup_values add constraint lookup_values_kind_check
  check (kind in ('lead_source', 'industry', 'service', 'rejection_reason', 'lost_reason', 'department'));

insert into public.lookup_values (kind, label, sort_order) values
  ('department', 'Leadership', 10), ('department', 'Sales', 20),
  ('department', 'Content', 30), ('department', 'Operations', 40)
on conflict (kind, label) do nothing;

-- Lets whoever can invite people create a new department on the spot.
create or replace function public.add_department(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := trim(coalesce(p_name, ''));
begin
  if not (public.has_permission('invitations.manage') or public.has_permission('settings.manage')) then
    raise exception 'You do not have permission to add departments.' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 60 then
    raise exception 'Department name must be 2–60 characters.' using errcode = '22023';
  end if;
  select id into v_id from public.lookup_values where kind = 'department' and lower(label) = lower(v_name);
  if v_id is not null then
    update public.lookup_values set is_active = true where id = v_id;
    return v_id;
  end if;
  insert into public.lookup_values (kind, label, sort_order)
  values ('department', v_name, 100 + (select count(*) from public.lookup_values where kind = 'department'))
  returning id into v_id;
  perform public.log_audit('department.created', 'lookup', v_id, jsonb_build_object('name', v_name));
  return v_id;
end $$;
revoke execute on function public.add_department(text) from public, anon;

-- ---------------------------------------------------------------------
-- Invitations carry the engagement period (start / end / type)
-- ---------------------------------------------------------------------
alter table public.invitations
  add column joining_date date,
  add column end_date date,
  add column engagement_type text check (engagement_type is null or
    engagement_type in ('internship', 'full_time', 'part_time', 'contract', 'freelance')),
  add constraint invitations_dates_check check (end_date is null or joining_date is null or end_date >= joining_date);

drop function if exists public.create_invitation(uuid, text, int, text, text, text);

create or replace function public.create_invitation(
  p_role_id uuid,
  p_email text default null,
  p_valid_hours int default 72,
  p_designation text default null,
  p_department text default null,
  p_note text default null,
  p_joining_date date default null,
  p_end_date date default null,
  p_engagement_type text default null
) returns table (invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.roles;
  v_issued record;
begin
  if not public.has_permission('invitations.manage') then
    raise exception 'You do not have permission to invite employees.' using errcode = '42501';
  end if;
  select * into v_role from public.roles where id = p_role_id;
  if v_role.id is null then
    raise exception 'Role not found.' using errcode = '22023';
  end if;
  if v_role.is_founder then
    raise exception 'The founder role cannot be granted through an invitation.' using errcode = '42501';
  end if;
  if not public.can_grant_role(p_role_id) then
    raise exception 'You cannot invite someone to a role with permissions you do not hold.' using errcode = '42501';
  end if;
  if p_email is not null and trim(p_email) <> '' and position('@' in p_email) = 0 then
    raise exception 'Invalid email address.' using errcode = '22023';
  end if;
  if p_end_date is not null and p_joining_date is not null and p_end_date < p_joining_date then
    raise exception 'End date must be after the start date.' using errcode = '22023';
  end if;
  select i.invitation_id, i.code, i.expires_at into v_issued
  from public._issue_invitation(p_role_id, p_email, p_valid_hours, p_designation, p_department, p_note, auth.uid()) i;
  update public.invitations
     set joining_date = p_joining_date, end_date = p_end_date, engagement_type = nullif(p_engagement_type, '')
   where id = v_issued.invitation_id;
  perform public.log_audit('invitation.created', 'invitation', v_issued.invitation_id,
    jsonb_build_object('role', v_role.key, 'email', nullif(lower(trim(p_email)), ''), 'valid_hours', p_valid_hours,
                       'joining_date', p_joining_date, 'end_date', p_end_date));
  return query select v_issued.invitation_id, v_issued.code, v_issued.expires_at;
end $$;
revoke execute on function public.create_invitation(uuid, text, int, text, text, text, date, date, text) from public, anon;

-- Sign-up trigger: copy the invitation's dates into the private employee record,
-- and default the designation to the role name when none was given.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_code text := new.raw_user_meta_data ->> 'invitation_code';
  v_name text := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_inv public.invitations;
  v_role public.roles;
begin
  if v_code is null or trim(v_code) = '' then
    raise exception 'An invitation code is required to register.' using errcode = '42501';
  end if;

  select * into v_inv from public.invitations
  where code_hash = public.hash_invitation_code(v_code)
  for update;

  if v_inv.id is null then
    raise exception 'Invalid invitation code.' using errcode = '42501';
  elsif v_inv.revoked_at is not null then
    raise exception 'This invitation has been revoked.' using errcode = '42501';
  elsif v_inv.used_at is not null then
    raise exception 'This invitation has already been used.' using errcode = '42501';
  elsif v_inv.expires_at <= now() then
    raise exception 'This invitation has expired.' using errcode = '42501';
  elsif v_inv.email is not null and v_inv.email <> lower(coalesce(new.email, '')) then
    raise exception 'This invitation was issued for a different email address.' using errcode = '42501';
  end if;

  if v_name = '' then
    v_name := split_part(coalesce(new.email, 'New member'), '@', 1);
  end if;

  select * into v_role from public.roles where id = v_inv.role_id;

  update public.invitations set used_at = now(), used_by = new.id where id = v_inv.id;

  insert into public.profiles (id, email, full_name, phone, role_id, status, designation, department, invitation_id, approved_at)
  values (new.id, lower(coalesce(new.email, '')), left(v_name, 120),
          nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 30), ''),
          v_inv.role_id,
          case when v_role.is_founder then 'active'::public.employment_status
               else 'pending_approval'::public.employment_status end,
          coalesce(v_inv.designation, v_role.name), v_inv.department, v_inv.id,
          case when v_role.is_founder then now() end);

  insert into public.employee_details (profile_id, joining_date, end_date, engagement_type)
  values (new.id, v_inv.joining_date, v_inv.end_date, v_inv.engagement_type);

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (new.id, 'employee.registered', 'profile', new.id,
          jsonb_build_object('role', v_role.key, 'invitation_id', v_inv.id));
  return new;
end $$;

-- Extend (or shorten) someone's engagement. Dated, audited.
create or replace function public.extend_engagement(p_profile_id uuid, p_new_end_date date, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old date; v_start date;
begin
  if not public.has_permission('employees.private') then
    raise exception 'You do not have permission to change engagement dates.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception 'Employee not found.' using errcode = '22023';
  end if;
  insert into public.employee_details (profile_id) values (p_profile_id) on conflict do nothing;
  select end_date, joining_date into v_old, v_start from public.employee_details where profile_id = p_profile_id;
  if p_new_end_date is not null and v_start is not null and p_new_end_date < v_start then
    raise exception 'End date cannot be before the start date.' using errcode = '22023';
  end if;
  update public.employee_details set end_date = p_new_end_date, updated_by = auth.uid() where profile_id = p_profile_id;
  perform public.log_audit('employee.engagement_extended', 'profile', p_profile_id,
    jsonb_build_object('from', v_old, 'to', p_new_end_date, 'reason', nullif(trim(p_reason), '')));
end $$;
revoke execute on function public.extend_engagement(uuid, date, text) from public, anon;

-- ---------------------------------------------------------------------
-- Extra lead fields from Google Maps research
-- ---------------------------------------------------------------------
alter table public.leads
  add column call_priority smallint check (call_priority between 1 and 3),   -- 1 hot, 2 warm, 3 normal
  add column call_order smallint check (call_order between 1 and 99),
  add column rating numeric(2, 1) check (rating between 0 and 5),
  add column review_count int check (review_count >= 0),
  add column maps_url text check (maps_url is null or length(maps_url) <= 500),
  add column place_id text check (place_id is null or length(place_id) <= 200),
  add column external_id text check (external_id is null or length(external_id) <= 60);
create index leads_priority_idx on public.leads (call_priority, call_order) where archived_at is null;
create index leads_place_idx on public.leads (place_id) where place_id is not null;

-- ---------------------------------------------------------------------
-- Plain-language permission descriptions (shown to everyone in Profile)
-- ---------------------------------------------------------------------
update public.permissions p set description = d.text
from (values
  ('dashboard.view_team',       'See the whole team''s numbers on the dashboard'),
  ('reports.view',              'Open team reports and see how everyone is doing'),
  ('leads.view',                'See all leads in the CRM'),
  ('leads.create',              'Add new leads'),
  ('leads.edit',                'Edit leads that are yours (or that you added)'),
  ('leads.edit_all',            'Edit any lead, even ones that aren''t yours'),
  ('leads.assign',              'Give leads to teammates or take them back'),
  ('leads.archive',             'Archive and restore leads'),
  ('leads.import',              'Bring in leads from a CSV or Google Sheet'),
  ('leads.export',              'Download leads and calls as CSV'),
  ('calls.log',                 'Log your calls'),
  ('followups.manage_all',      'Manage follow-ups for anyone'),
  ('tasks.create',              'Create tasks and suggest tasks for others'),
  ('tasks.assign',              'Give tasks to anyone without waiting for approval'),
  ('tasks.approve_assignments', 'Approve or reject task suggestions from the team'),
  ('tasks.review',              'Review work people hand in'),
  ('tasks.review_own',          'Approve your own work (founder-level trust)'),
  ('tasks.view_all',            'See every task in the team'),
  ('tasks.manage',              'Edit or cancel any task and manage repeating tasks'),
  ('employees.view',            'See the team directory'),
  ('employees.manage',          'Approve, pause or remove team members'),
  ('employees.private',         'See stipends, private notes and documents'),
  ('invitations.manage',        'Invite new people'),
  ('settings.manage',           'Change lists like lead sources and departments'),
  ('audit.view',                'See the audit log (who changed what)')
) as d(key, text) where p.key = d.key;
