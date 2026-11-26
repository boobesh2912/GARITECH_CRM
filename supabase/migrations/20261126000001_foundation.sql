-- =====================================================================
-- Gari Tech HQ — 0001 Foundation
-- Roles, permissions, profiles, invitations, employee records, audit log.
-- Every table has RLS enabled. Default deny; access is granted explicitly.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Roles & permissions
-- ---------------------------------------------------------------------
create type public.employment_status as enum
  ('invited', 'pending_approval', 'active', 'paused', 'completed', 'exited');

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null check (length(trim(name)) between 1 and 60),
  description text,
  is_founder boolean not null default false,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index roles_single_founder on public.roles (is_founder) where is_founder;
create trigger roles_updated_at before update on public.roles
  for each row execute function public.set_updated_at();

create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  category text not null,
  description text not null
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_id, permission_key)
);

-- ---------------------------------------------------------------------
-- Profiles (one per authenticated user)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  phone text check (phone is null or length(phone) <= 30),
  avatar_url text check (avatar_url is null or length(avatar_url) <= 500),
  role_id uuid not null references public.roles (id),
  status public.employment_status not null default 'pending_approval',
  designation text check (designation is null or length(designation) <= 80),
  department text check (department is null or length(department) <= 80),
  invitation_id uuid,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role_id);
create index profiles_status_idx on public.profiles (status);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Authorisation helpers. SECURITY DEFINER so they can read profiles/roles
-- without recursive RLS evaluation. They only ever answer about auth.uid().
-- ---------------------------------------------------------------------
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active'
  )
$$;

create or replace function public.is_founder()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role_id
    where p.id = auth.uid() and p.status = 'active' and r.is_founder
  )
$$;

create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.id = p.role_id
    left join public.role_permissions rp
      on rp.role_id = r.id and rp.permission_key = p_permission
    where p.id = auth.uid()
      and p.status = 'active'
      and (r.is_founder or rp.permission_key is not null)
  )
$$;

-- Permissions of the current user (used by the UI to decide what to show;
-- the database still enforces every action independently).
create or replace function public.my_permissions()
returns setof text language sql stable security definer set search_path = '' as $$
  select pm.key from public.permissions pm
  where public.has_permission(pm.key)
$$;

-- ---------------------------------------------------------------------
-- Audit log (append-only; written only through public.log_audit)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then
    v_actor := null;
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (v_actor, p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end $$;
revoke execute on function public.log_audit(text, text, uuid, jsonb) from public, anon, authenticated;

-- Client-callable audit entry for user-initiated events such as CSV exports.
create or replace function public.record_client_event(p_action text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  if p_action not in ('export.leads', 'export.calls', 'export.tasks', 'export.followups', 'export.report') then
    raise exception 'Unsupported audit action.' using errcode = '22023';
  end if;
  perform public.log_audit(p_action, 'export', null, p_details);
end $$;

-- ---------------------------------------------------------------------
-- Invitations (single-use, expiring, stored as SHA-256 hash)
-- ---------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  code_hint text not null,
  email text check (email is null or email = lower(email)),
  role_id uuid not null references public.roles (id),
  designation text,
  department text,
  note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id),
  check (expires_at > created_at)
);
create index invitations_created_idx on public.invitations (created_at desc);

alter table public.profiles
  add constraint profiles_invitation_fk foreign key (invitation_id)
  references public.invitations (id) on delete set null;

create or replace function public.normalize_invitation_code(p_code text)
returns text language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function public.hash_invitation_code(p_code text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(public.normalize_invitation_code(p_code), 'sha256'), 'hex')
$$;

-- 16 random characters from an unambiguous alphabet (~80 bits of entropy),
-- formatted as GT-XXXX-XXXX-XXXX-XXXX.
create or replace function public.generate_invitation_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(16);
  v_raw text := '';
  i int;
begin
  for i in 0..15 loop
    v_raw := v_raw || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return 'GT-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-'
              || substr(v_raw, 9, 4) || '-' || substr(v_raw, 13, 4);
end $$;
revoke execute on function public.generate_invitation_code() from public, anon, authenticated;

-- Internal: issue an invitation for a role. Returns the plaintext code once.
create or replace function public._issue_invitation(
  p_role_id uuid, p_email text, p_valid_hours int,
  p_designation text, p_department text, p_note text, p_created_by uuid
) returns table (invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := public.generate_invitation_code();
  v_id uuid;
  v_expires timestamptz;
begin
  if p_valid_hours is null or p_valid_hours < 1 or p_valid_hours > 24 * 30 then
    raise exception 'Invitation validity must be between 1 hour and 30 days.' using errcode = '22023';
  end if;
  v_expires := now() + make_interval(hours => p_valid_hours);
  insert into public.invitations
    (code_hash, code_hint, email, role_id, designation, department, note, created_by, expires_at)
  values
    (public.hash_invitation_code(v_code), right(v_code, 4), nullif(lower(trim(p_email)), ''),
     p_role_id, nullif(trim(p_designation), ''), nullif(trim(p_department), ''),
     nullif(trim(p_note), ''), p_created_by, v_expires)
  returning id into v_id;
  return query select v_id, v_code, v_expires;
end $$;
revoke execute on function public._issue_invitation(uuid, text, int, text, text, text, uuid) from public, anon, authenticated;

-- Founder bootstrap. NOT callable through the API: run it from the Supabase
-- SQL editor (postgres role) once, then register with the returned code.
create or replace function public.create_founder_invitation(p_email text, p_valid_hours int default 24)
returns table (invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_role uuid;
begin
  select id into v_role from public.roles where is_founder;
  if v_role is null then
    raise exception 'Founder role is missing. Run the seed migration first.';
  end if;
  if exists (select 1 from public.profiles where role_id = v_role and status = 'active') then
    raise exception 'An active founder already exists.';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'A founder email address is required.';
  end if;
  return query select * from public._issue_invitation(v_role, p_email, p_valid_hours, 'Founder', 'Leadership', 'Founder bootstrap', null);
end $$;
revoke execute on function public.create_founder_invitation(text, int) from public, anon, authenticated;

-- True when every permission of p_role_id is also held by the caller.
create or replace function public.can_grant_role(p_role_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_founder() or (
    not exists (select 1 from public.roles where id = p_role_id and is_founder)
    and not exists (
      select 1 from public.role_permissions rp
      where rp.role_id = p_role_id and not public.has_permission(rp.permission_key)
    )
  )
$$;

create or replace function public.create_invitation(
  p_role_id uuid,
  p_email text default null,
  p_valid_hours int default 72,
  p_designation text default null,
  p_department text default null,
  p_note text default null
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
  select i.invitation_id, i.code, i.expires_at into v_issued
  from public._issue_invitation(p_role_id, p_email, p_valid_hours, p_designation, p_department, p_note, auth.uid()) i;
  perform public.log_audit('invitation.created', 'invitation', v_issued.invitation_id,
    jsonb_build_object('role', v_role.key, 'email', nullif(lower(trim(p_email)), ''), 'valid_hours', p_valid_hours));
  return query select v_issued.invitation_id, v_issued.code, v_issued.expires_at;
end $$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invitations;
begin
  if not public.has_permission('invitations.manage') then
    raise exception 'You do not have permission to manage invitations.' using errcode = '42501';
  end if;
  select * into v_inv from public.invitations where id = p_invitation_id for update;
  if v_inv.id is null then
    raise exception 'Invitation not found.' using errcode = '22023';
  end if;
  if v_inv.used_at is not null then
    raise exception 'This invitation has already been used.' using errcode = '22023';
  end if;
  if v_inv.revoked_at is not null then
    return;
  end if;
  update public.invitations set revoked_at = now(), revoked_by = auth.uid() where id = p_invitation_id;
  perform public.log_audit('invitation.revoked', 'invitation', p_invitation_id, '{}'::jsonb);
end $$;

-- Public pre-check used by the registration screen for a friendly message.
-- Reveals nothing unless the caller already holds a valid code.
create or replace function public.check_invitation(p_code text)
returns table (valid boolean, reason text, role_name text, email text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_inv public.invitations;
  v_role_name text;
begin
  select * into v_inv from public.invitations where code_hash = public.hash_invitation_code(p_code);
  if v_inv.id is null then
    return query select false, 'This invitation code is not valid.', null::text, null::text; return;
  end if;
  if v_inv.revoked_at is not null then
    return query select false, 'This invitation has been revoked.', null::text, null::text; return;
  end if;
  if v_inv.used_at is not null then
    return query select false, 'This invitation has already been used.', null::text, null::text; return;
  end if;
  if v_inv.expires_at <= now() then
    return query select false, 'This invitation has expired. Ask for a new one.', null::text, null::text; return;
  end if;
  select name into v_role_name from public.roles where id = v_inv.role_id;
  return query select true, null::text, v_role_name, v_inv.email;
end $$;
grant execute on function public.check_invitation(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- New auth user → validate invitation → create profile.
-- Raising here aborts the sign-up, so nobody can register without a valid
-- invitation (including OAuth sign-ups).
-- ---------------------------------------------------------------------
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

  insert into public.profiles (id, email, full_name, phone, role_id, status, designation, department, invitation_id,
                               approved_at)
  values (new.id, lower(coalesce(new.email, '')), left(v_name, 120),
          nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 30), ''),
          v_inv.role_id,
          case when v_role.is_founder then 'active'::public.employment_status
               else 'pending_approval'::public.employment_status end,
          v_inv.designation, v_inv.department, v_inv.id,
          case when v_role.is_founder then now() end);

  insert into public.employee_details (profile_id) values (new.id);

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (new.id, 'employee.registered', 'profile', new.id,
          jsonb_build_object('role', v_role.key, 'invitation_id', v_inv.id));
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Employee details (private), stipends, documents
-- ---------------------------------------------------------------------
create table public.employee_details (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  joining_date date,
  end_date date,
  engagement_type text check (engagement_type in ('internship', 'full_time', 'part_time', 'contract', 'freelance')),
  duration_label text check (duration_label is null or length(duration_label) <= 80),
  private_notes text check (private_notes is null or length(private_notes) <= 5000),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or joining_date is null or end_date >= joining_date)
);
create trigger employee_details_updated_at before update on public.employee_details
  for each row execute function public.set_updated_at();

create table public.stipend_history (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  amount_paise bigint not null check (amount_paise >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  frequency text not null check (frequency in ('monthly', 'weekly', 'one_time', 'unpaid')),
  effective_from date not null,
  note text,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (profile_id, effective_from)
);

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('offer_letter', 'certificate', 'id_document', 'other')),
  title text not null check (length(trim(title)) between 1 and 160),
  storage_path text not null,
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- ---------------------------------------------------------------------
-- Employee administration RPCs
-- ---------------------------------------------------------------------
create or replace function public.set_employee_status(
  p_profile_id uuid, p_status public.employment_status, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_target public.profiles;
  v_target_is_founder boolean;
begin
  if not public.has_permission('employees.manage') then
    raise exception 'You do not have permission to manage employees.' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_profile_id for update;
  if v_target.id is null then
    raise exception 'Employee not found.' using errcode = '22023';
  end if;
  select is_founder into v_target_is_founder from public.roles where id = v_target.role_id;
  if v_target_is_founder then
    raise exception 'The founder account status cannot be changed here.' using errcode = '42501';
  end if;
  if p_profile_id = auth.uid() then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;
  if p_status = 'invited' then
    raise exception 'Invalid status.' using errcode = '22023';
  end if;
  if not public.can_grant_role(v_target.role_id) then
    raise exception 'You cannot manage an employee whose role exceeds your permissions.' using errcode = '42501';
  end if;

  update public.profiles
  set status = p_status,
      approved_by = case when p_status = 'active' and approved_at is null then auth.uid() else approved_by end,
      approved_at = case when p_status = 'active' and approved_at is null then now() else approved_at end
  where id = p_profile_id;

  perform public.log_audit('employee.status_changed', 'profile', p_profile_id,
    jsonb_build_object('from', v_target.status, 'to', p_status, 'reason', p_reason));
end $$;

create or replace function public.change_employee_role(p_profile_id uuid, p_role_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old uuid;
  v_new_role public.roles;
begin
  if not public.is_founder() then
    raise exception 'Only the founder can change roles.' using errcode = '42501';
  end if;
  if p_profile_id = auth.uid() then
    raise exception 'You cannot change your own role.' using errcode = '42501';
  end if;
  select * into v_new_role from public.roles where id = p_role_id;
  if v_new_role.id is null then
    raise exception 'Role not found.' using errcode = '22023';
  end if;
  if v_new_role.is_founder then
    raise exception 'The founder role cannot be assigned.' using errcode = '42501';
  end if;
  select role_id into v_old from public.profiles where id = p_profile_id for update;
  if v_old is null then
    raise exception 'Employee not found.' using errcode = '22023';
  end if;
  update public.profiles set role_id = p_role_id where id = p_profile_id;
  perform public.log_audit('employee.role_changed', 'profile', p_profile_id,
    jsonb_build_object('from_role', (select key from public.roles where id = v_old), 'to_role', v_new_role.key));
end $$;

create or replace function public.update_employee_work_info(
  p_profile_id uuid, p_designation text, p_department text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('employees.manage') then
    raise exception 'You do not have permission to manage employees.' using errcode = '42501';
  end if;
  update public.profiles
  set designation = nullif(trim(p_designation), ''), department = nullif(trim(p_department), '')
  where id = p_profile_id;
  if not found then
    raise exception 'Employee not found.' using errcode = '22023';
  end if;
  perform public.log_audit('employee.work_info_updated', 'profile', p_profile_id,
    jsonb_build_object('designation', p_designation, 'department', p_department));
end $$;

create or replace function public.add_stipend_change(
  p_profile_id uuid, p_amount_paise bigint, p_frequency text, p_effective_from date, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.has_permission('employees.private') then
    raise exception 'You do not have permission to manage stipends.' using errcode = '42501';
  end if;
  insert into public.stipend_history (profile_id, amount_paise, frequency, effective_from, note, created_by)
  values (p_profile_id, p_amount_paise, p_frequency, p_effective_from, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;
  perform public.log_audit('stipend.changed', 'profile', p_profile_id,
    jsonb_build_object('amount_paise', p_amount_paise, 'frequency', p_frequency, 'effective_from', p_effective_from));
  return v_id;
end $$;

-- Role & permission administration (founder only).
create or replace function public.create_role(p_key text, p_name text, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_founder() then
    raise exception 'Only the founder can create roles.' using errcode = '42501';
  end if;
  insert into public.roles (key, name, description) values (lower(trim(p_key)), trim(p_name), nullif(trim(p_description), ''))
  returning id into v_id;
  perform public.log_audit('role.created', 'role', v_id, jsonb_build_object('key', p_key));
  return v_id;
end $$;

create or replace function public.set_role_permissions(p_role_id uuid, p_permission_keys text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role public.roles;
  v_before text[];
begin
  if not public.is_founder() then
    raise exception 'Only the founder can change role permissions.' using errcode = '42501';
  end if;
  select * into v_role from public.roles where id = p_role_id for update;
  if v_role.id is null then
    raise exception 'Role not found.' using errcode = '22023';
  end if;
  if v_role.is_founder then
    raise exception 'The founder role always has every permission.' using errcode = '22023';
  end if;
  select coalesce(array_agg(permission_key order by permission_key), '{}') into v_before
  from public.role_permissions where role_id = p_role_id;
  delete from public.role_permissions where role_id = p_role_id;
  insert into public.role_permissions (role_id, permission_key)
  select p_role_id, k from unnest(coalesce(p_permission_keys, '{}')) as k
  where k in (select key from public.permissions)
  on conflict do nothing;
  perform public.log_audit('role.permissions_changed', 'role', p_role_id,
    jsonb_build_object('role', v_role.key, 'before', v_before, 'after', p_permission_keys));
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.employee_details enable row level security;
alter table public.stipend_history enable row level security;
alter table public.employee_documents enable row level security;
alter table public.audit_logs enable row level security;

-- No anonymous access to any table.
revoke all on public.roles, public.permissions, public.role_permissions, public.profiles,
  public.invitations, public.employee_details, public.stipend_history,
  public.employee_documents, public.audit_logs from anon;

-- Writes go through RPCs or explicit column grants only.
revoke insert, update, delete, truncate on public.roles, public.permissions, public.role_permissions,
  public.invitations, public.audit_logs, public.stipend_history from authenticated;
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;
revoke insert, delete, truncate on public.employee_details from authenticated;

create policy roles_read on public.roles for select to authenticated
  using (public.is_active_user() or id = (select role_id from public.profiles where id = auth.uid()));
create policy permissions_read on public.permissions for select to authenticated
  using (public.is_active_user());
create policy role_permissions_read on public.role_permissions for select to authenticated
  using (public.is_active_user());

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_active_user());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() and status in ('pending_approval', 'active', 'paused'))
  with check (id = auth.uid());

create policy invitations_read on public.invitations for select to authenticated
  using (public.has_permission('invitations.manage'));

create policy employee_details_read on public.employee_details for select to authenticated
  using (public.has_permission('employees.private'));
create policy employee_details_write on public.employee_details for update to authenticated
  using (public.has_permission('employees.private'))
  with check (public.has_permission('employees.private'));

create policy stipend_history_read on public.stipend_history for select to authenticated
  using (public.has_permission('employees.private'));

create policy employee_documents_read on public.employee_documents for select to authenticated
  using (public.has_permission('employees.private') or (profile_id = auth.uid() and public.is_active_user()));
create policy employee_documents_insert on public.employee_documents for insert to authenticated
  with check (public.has_permission('employees.private') and uploaded_by = auth.uid());
create policy employee_documents_update on public.employee_documents for update to authenticated
  using (public.has_permission('employees.private'))
  with check (public.has_permission('employees.private'));

create policy audit_logs_read on public.audit_logs for select to authenticated
  using (public.has_permission('audit.view'));

-- Lock down security-definer functions that must not be called by anon.
revoke execute on function public.create_invitation(uuid, text, int, text, text, text) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
revoke execute on function public.set_employee_status(uuid, public.employment_status, text) from public, anon;
revoke execute on function public.change_employee_role(uuid, uuid) from public, anon;
revoke execute on function public.update_employee_work_info(uuid, text, text) from public, anon;
revoke execute on function public.add_stipend_change(uuid, bigint, text, date, text) from public, anon;
revoke execute on function public.create_role(text, text, text) from public, anon;
revoke execute on function public.set_role_permissions(uuid, text[]) from public, anon;
revoke execute on function public.record_client_event(text, jsonb) from public, anon;
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;

-- Trigger on auth.users (created last because it references employee_details).
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
