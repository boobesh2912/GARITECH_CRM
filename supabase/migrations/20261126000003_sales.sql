-- =====================================================================
-- Gari Tech HQ — 0003 Sales CRM
-- Leads, assignment history, duplicate detection, call activities,
-- follow-ups, configurable lookup lists, CSV import batches.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Configurable lists
-- ---------------------------------------------------------------------
create table public.lookup_values (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lead_source', 'industry', 'service', 'rejection_reason', 'lost_reason')),
  label text not null check (length(trim(label)) between 1 and 80),
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (kind, label)
);

create table public.pipeline_stages (
  key text primary key check (key ~ '^[a-z_]+$'),
  label text not null,
  sort_order int not null,
  is_closed boolean not null default false,
  is_won boolean not null default false
);

create table public.call_outcomes (
  key text primary key check (key ~ '^[a-z_]+$'),
  label text not null,
  sort_order int not null,
  -- Counts as a connected call: a person at the lead was actually reached.
  is_connected boolean not null,
  -- Offer the rejection-reason field (optional to fill in).
  asks_reason boolean not null default false,
  -- Stage the UI pre-selects after this outcome. The user can change it.
  suggested_stage text references public.pipeline_stages (key),
  is_active boolean not null default true
);

insert into public.pipeline_stages (key, label, sort_order, is_closed, is_won) values
  ('new', 'New', 10, false, false),
  ('researching', 'Researching', 20, false, false),
  ('ready_to_call', 'Ready to Call', 30, false, false),
  ('attempted_contact', 'Attempted Contact', 40, false, false),
  ('connected', 'Connected', 50, false, false),
  ('interested', 'Interested', 60, false, false),
  ('qualified', 'Qualified', 70, false, false),
  ('meeting_booked', 'Meeting Booked', 80, false, false),
  ('proposal_sent', 'Proposal Sent', 90, false, false),
  ('negotiation', 'Negotiation', 100, false, false),
  ('won', 'Won', 110, true, true),
  ('lost', 'Lost', 120, true, false),
  ('nurture', 'Nurture / Follow Later', 130, false, false);

insert into public.call_outcomes (key, label, sort_order, is_connected, asks_reason, suggested_stage) values
  ('connected', 'Connected', 10, true, false, 'connected'),
  ('not_answered', 'Not Answered', 20, false, false, 'attempted_contact'),
  ('busy', 'Busy', 30, false, false, 'attempted_contact'),
  ('switched_off', 'Switched Off', 40, false, false, 'attempted_contact'),
  ('wrong_number', 'Wrong Number', 50, false, false, null),
  ('call_back', 'Call Back', 60, true, false, 'connected'),
  ('interested', 'Interested', 70, true, false, 'interested'),
  ('not_interested', 'Not Interested', 80, true, true, 'lost'),
  ('no_requirement', 'No Requirement', 90, true, true, 'nurture'),
  ('meeting_booked', 'Meeting Booked', 100, true, false, 'meeting_booked'),
  ('requested_portfolio', 'Requested Portfolio', 110, true, false, 'interested'),
  ('requested_pricing', 'Requested Pricing', 120, true, false, 'interested'),
  ('follow_up_required', 'Follow-up Required', 130, true, false, null),
  ('do_not_contact', 'Do Not Contact', 140, true, false, 'lost'),
  ('other', 'Other', 150, false, false, null);

insert into public.lookup_values (kind, label, sort_order) values
  ('lead_source', 'Google Maps', 10), ('lead_source', 'Cold calling', 20),
  ('lead_source', 'Review research', 30), ('lead_source', 'Referral', 40),
  ('lead_source', 'LinkedIn', 50), ('lead_source', 'Instagram', 60),
  ('lead_source', 'Email', 70), ('lead_source', 'Website enquiry', 80),
  ('lead_source', 'Paid ads', 90), ('lead_source', 'Other', 999),
  ('industry', 'Doctor / Healthcare practitioner', 10), ('industry', 'Clinic', 20),
  ('industry', 'Nutritionist', 30), ('industry', 'Psychologist / Counsellor', 40),
  ('industry', 'Mentor', 50), ('industry', 'Coach', 60),
  ('industry', 'Small business', 70), ('industry', 'Other', 999),
  ('service', 'Website development', 10), ('service', 'Content marketing', 20),
  ('service', 'Video content', 30), ('service', 'Social media management', 40),
  ('service', 'Paid advertising', 50), ('service', 'Not sure yet', 999),
  ('rejection_reason', 'No current need', 10), ('rejection_reason', 'Already working with an agency', 20),
  ('rejection_reason', 'Budget concern', 30), ('rejection_reason', 'Not the decision-maker', 40),
  ('rejection_reason', 'Not interested in marketing', 50), ('rejection_reason', 'Timing not suitable', 60),
  ('rejection_reason', 'Service mismatch', 70), ('rejection_reason', 'Other', 999),
  ('lost_reason', 'Chose another provider', 10), ('lost_reason', 'Budget', 20),
  ('lost_reason', 'No response', 30), ('lost_reason', 'Not a fit', 40), ('lost_reason', 'Other', 999);

-- ---------------------------------------------------------------------
-- Normalisation helpers (mirrored in src/lib/normalize.ts)
-- ---------------------------------------------------------------------
create or replace function public.normalize_phone(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  if length(d) = 12 and left(d, 2) = '91' then d := right(d, 10);
  elsif length(d) = 11 and left(d, 1) = '0' then d := right(d, 10);
  elsif length(d) = 13 and left(d, 3) = '091' then d := right(d, 10);
  end if;
  if length(d) < 6 then return null; end if;
  return d;
end $$;

create or replace function public.normalize_domain(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(p, ''))), '^[a-z]+://', ''),
        '^www\.', ''),
      '[/?#:].*$', ''),
    '')
$$;

create or replace function public.normalize_name(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]', '', 'g'), '')
$$;

-- ---------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------
create table public.lead_import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  total_rows int not null check (total_rows >= 0),
  imported_rows int not null default 0 check (imported_rows >= 0),
  skipped_rows int not null default 0 check (skipped_rows >= 0),
  created_by uuid not null references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (length(trim(business_name)) between 1 and 200),
  contact_person text check (contact_person is null or length(contact_person) <= 120),
  phone text check (phone is null or length(phone) <= 40),
  alt_phone text check (alt_phone is null or length(alt_phone) <= 40),
  email text check (email is null or (length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  website text check (website is null or length(website) <= 300),
  instagram_url text check (instagram_url is null or length(instagram_url) <= 300),
  linkedin_url text check (linkedin_url is null or length(linkedin_url) <= 300),
  other_links text check (other_links is null or length(other_links) <= 1000),
  address text check (address is null or length(address) <= 500),
  city text check (city is null or length(city) <= 80),
  service_area text check (service_area is null or length(service_area) <= 120),
  industry_id uuid references public.lookup_values (id),
  source_id uuid references public.lookup_values (id),
  stage_key text not null default 'new' references public.pipeline_stages (key),
  interest_level text not null default 'unknown' check (interest_level in ('unknown', 'low', 'medium', 'high')),
  service_interest text[] not null default '{}',
  requirement text check (requirement is null or length(requirement) <= 4000),
  estimated_value_paise bigint check (estimated_value_paise is null or estimated_value_paise >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  notes text check (notes is null or length(notes) <= 10000),
  lost_reason text check (lost_reason is null or length(lost_reason) <= 300),
  do_not_contact boolean not null default false,
  last_contacted_at timestamptz,
  next_follow_up_at timestamptz,
  owner_id uuid references public.profiles (id),
  created_by uuid not null references public.profiles (id) default auth.uid(),
  import_batch_id uuid references public.lead_import_batches (id),
  archived_at timestamptz,
  archived_by uuid references public.profiles (id),
  -- Derived fields for duplicate matching (maintained by trigger).
  phone_normalized text,
  alt_phone_normalized text,
  email_normalized text,
  website_domain text,
  name_normalized text,
  city_normalized text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_stage_idx on public.leads (stage_key) where archived_at is null;
create index leads_owner_idx on public.leads (owner_id) where archived_at is null;
create index leads_created_idx on public.leads (created_at desc);
create index leads_created_by_idx on public.leads (created_by);
create index leads_source_idx on public.leads (source_id);
create index leads_industry_idx on public.leads (industry_id);
create index leads_next_follow_up_idx on public.leads (next_follow_up_at) where archived_at is null;
create index leads_phone_norm_idx on public.leads (phone_normalized);
create index leads_alt_phone_norm_idx on public.leads (alt_phone_normalized);
create index leads_email_norm_idx on public.leads (email_normalized);
create index leads_domain_idx on public.leads (website_domain);
create index leads_name_city_idx on public.leads (name_normalized, city_normalized);

create or replace function public.leads_derive_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.business_name := trim(new.business_name);
  new.email := nullif(lower(trim(new.email)), '');
  new.phone := nullif(trim(new.phone), '');
  new.alt_phone := nullif(trim(new.alt_phone), '');
  new.website := nullif(trim(new.website), '');
  new.city := nullif(trim(new.city), '');
  new.phone_normalized := public.normalize_phone(new.phone);
  new.alt_phone_normalized := public.normalize_phone(new.alt_phone);
  new.email_normalized := new.email;
  new.website_domain := public.normalize_domain(new.website);
  new.name_normalized := public.normalize_name(new.business_name);
  new.city_normalized := public.normalize_name(new.city);
  return new;
end $$;
create trigger leads_derive before insert or update on public.leads
  for each row execute function public.leads_derive_fields();
create trigger leads_updated_at before update on public.leads
  for each row execute function public.set_updated_at();

create table public.lead_assignments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  from_owner_id uuid references public.profiles (id),
  to_owner_id uuid references public.profiles (id),
  assigned_by uuid references public.profiles (id),
  note text,
  created_at timestamptz not null default now()
);
create index lead_assignments_lead_idx on public.lead_assignments (lead_id, created_at desc);

create table public.lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  from_stage text references public.pipeline_stages (key),
  to_stage text not null references public.pipeline_stages (key),
  changed_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index lead_stage_history_lead_idx on public.lead_stage_history (lead_id, created_at desc);

create table public.lead_duplicate_decisions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  matched_lead_ids uuid[] not null,
  match_reasons text[] not null default '{}',
  decided_by uuid not null references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- Can the current user edit this lead's details?
create or replace function public.can_edit_lead(p_owner uuid, p_created_by uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission('leads.edit_all')
      or (public.has_permission('leads.edit') and (p_owner = auth.uid() or p_created_by = auth.uid()))
$$;

-- Guard ownership / archive / immutable columns and record history.
create or replace function public.leads_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    -- Backend/service contexts (no JWT) are trusted.
    if v_uid is not null then
      if new.created_by is distinct from v_uid then
        raise exception 'created_by must be the current user.' using errcode = '42501';
      end if;
      if new.owner_id is not null and new.owner_id <> v_uid and not public.has_permission('leads.assign') then
        raise exception 'You can only assign new leads to yourself.' using errcode = '42501';
      end if;
      if new.archived_at is not null then
        raise exception 'Cannot create an archived lead.' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at
     or new.import_batch_id is distinct from old.import_batch_id then
    raise exception 'Lead creator, creation time and import batch cannot be changed.' using errcode = '42501';
  end if;
  if v_uid is not null then
    if new.owner_id is distinct from old.owner_id
       and not public.has_permission('leads.assign')
       and not (old.owner_id is null and new.owner_id = v_uid and public.has_permission('leads.edit')) then
      raise exception 'You do not have permission to reassign this lead.' using errcode = '42501';
    end if;
    if (new.archived_at is distinct from old.archived_at) and not public.has_permission('leads.archive') then
      raise exception 'You do not have permission to archive leads.' using errcode = '42501';
    end if;
  end if;
  if new.archived_at is distinct from old.archived_at then
    new.archived_by := case when new.archived_at is null then null else v_uid end;
  end if;
  return new;
end $$;
create trigger leads_guard_trg before insert or update on public.leads
  for each row execute function public.leads_guard();

create or replace function public.leads_record_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(current_setting('app.assignment_note', true), '');
begin
  if v_uid is not null and not exists (select 1 from public.profiles where id = v_uid) then v_uid := null; end if;
  if tg_op = 'INSERT' then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage, changed_by)
    values (new.id, null, new.stage_key, v_uid);
    if new.owner_id is not null then
      insert into public.lead_assignments (lead_id, from_owner_id, to_owner_id, assigned_by, note)
      values (new.id, null, new.owner_id, coalesce(v_uid, new.created_by), 'Initial owner');
    end if;
    return new;
  end if;
  if new.stage_key is distinct from old.stage_key then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage, changed_by)
    values (new.id, old.stage_key, new.stage_key, v_uid);
  end if;
  if new.owner_id is distinct from old.owner_id then
    insert into public.lead_assignments (lead_id, from_owner_id, to_owner_id, assigned_by, note)
    values (new.id, old.owner_id, new.owner_id, v_uid, v_note);
    perform public.log_audit('lead.reassigned', 'lead', new.id,
      jsonb_build_object('from', old.owner_id, 'to', new.owner_id, 'note', v_note));
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform public.log_audit(case when new.archived_at is null then 'lead.restored' else 'lead.archived' end,
      'lead', new.id, '{}'::jsonb);
  end if;
  return new;
end $$;
create trigger leads_history_trg after insert or update on public.leads
  for each row execute function public.leads_record_history();

-- Reassign with an optional note, optionally moving pending follow-ups.
create or replace function public.assign_lead(
  p_lead_id uuid, p_owner_id uuid, p_note text default null, p_transfer_follow_ups boolean default true
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_lead public.leads;
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then
    raise exception 'Lead not found.' using errcode = '22023';
  end if;
  if not public.has_permission('leads.assign')
     and not (v_lead.owner_id is null and p_owner_id = auth.uid() and public.has_permission('leads.edit')) then
    raise exception 'You do not have permission to reassign this lead.' using errcode = '42501';
  end if;
  if p_owner_id is not null and not exists (
    select 1 from public.profiles where id = p_owner_id and status = 'active') then
    raise exception 'Leads can only be assigned to active employees.' using errcode = '22023';
  end if;
  if v_lead.owner_id is not distinct from p_owner_id then
    return;
  end if;
  perform set_config('app.assignment_note', coalesce(p_note, ''), true);
  update public.leads set owner_id = p_owner_id where id = p_lead_id;
  perform set_config('app.assignment_note', '', true);
  if p_transfer_follow_ups and p_owner_id is not null and v_lead.owner_id is not null then
    update public.follow_ups set owner_id = p_owner_id
    where lead_id = p_lead_id and status = 'pending' and owner_id = v_lead.owner_id;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Duplicate detection (SECURITY INVOKER — respects lead visibility)
-- ---------------------------------------------------------------------
create or replace function public.find_lead_duplicates(
  p_business_name text default null,
  p_city text default null,
  p_phone text default null,
  p_email text default null,
  p_website text default null,
  p_exclude_id uuid default null
) returns table (
  id uuid, business_name text, city text, phone text, email text, website text,
  stage_key text, owner_id uuid, archived_at timestamptz, created_at timestamptz, match_reasons text[]
) language sql stable set search_path = '' as $$
  with input as (
    select public.normalize_phone(p_phone) as ph,
           nullif(lower(trim(p_email)), '') as em,
           public.normalize_domain(p_website) as dom,
           public.normalize_name(p_business_name) as nm,
           public.normalize_name(p_city) as ct
  )
  select l.id, l.business_name, l.city, l.phone, l.email, l.website, l.stage_key, l.owner_id,
         l.archived_at, l.created_at,
         array_remove(array[
           case when i.ph is not null and (l.phone_normalized = i.ph or l.alt_phone_normalized = i.ph) then 'phone' end,
           case when i.em is not null and l.email_normalized = i.em then 'email' end,
           case when i.dom is not null and l.website_domain = i.dom then 'website' end,
           case when i.nm is not null and l.name_normalized = i.nm
                 and (i.ct is null or l.city_normalized is null or l.city_normalized = i.ct) then 'name_location' end
         ], null) as match_reasons
  from public.leads l, input i
  where (p_exclude_id is null or l.id <> p_exclude_id)
    and (
      (i.ph is not null and (l.phone_normalized = i.ph or l.alt_phone_normalized = i.ph))
      or (i.em is not null and l.email_normalized = i.em)
      or (i.dom is not null and l.website_domain = i.dom)
      or (i.nm is not null and l.name_normalized = i.nm
          and (i.ct is null or l.city_normalized is null or l.city_normalized = i.ct))
    )
  order by l.created_at desc
  limit 10
$$;

-- Batch check for CSV import. p_rows: [{"business_name","city","phone","email","website"}, ...]
create or replace function public.check_import_duplicates(p_rows jsonb)
returns table (row_index int, matches jsonb)
language sql stable set search_path = '' as $$
  select (r.ord - 1)::int as row_index,
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', d.id, 'business_name', d.business_name, 'city', d.city,
                    'match_reasons', d.match_reasons)), '[]'::jsonb)
          from public.find_lead_duplicates(r.v ->> 'business_name', r.v ->> 'city', r.v ->> 'phone',
                                           r.v ->> 'email', r.v ->> 'website', null) d) as matches
  from jsonb_array_elements(p_rows) with ordinality as r(v, ord)
  where jsonb_array_length(p_rows) <= 500
$$;

-- ---------------------------------------------------------------------
-- Follow-ups (first-class records)
-- ---------------------------------------------------------------------
create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  call_id uuid,
  owner_id uuid not null references public.profiles (id),
  created_by uuid not null references public.profiles (id) default auth.uid(),
  due_at timestamptz not null,
  note text check (note is null or length(note) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'completed', 'rescheduled', 'cancelled')),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id),
  outcome_note text check (outcome_note is null or length(outcome_note) <= 2000),
  rescheduled_from uuid references public.follow_ups (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index follow_ups_owner_due_idx on public.follow_ups (owner_id, due_at) where status = 'pending';
create index follow_ups_due_idx on public.follow_ups (due_at) where status = 'pending';
create index follow_ups_lead_idx on public.follow_ups (lead_id, due_at desc);
create trigger follow_ups_updated_at before update on public.follow_ups
  for each row execute function public.set_updated_at();

create or replace function public.refresh_lead_next_follow_up(p_lead_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.leads l
  set next_follow_up_at = (select min(f.due_at) from public.follow_ups f where f.lead_id = l.id and f.status = 'pending')
  where l.id = p_lead_id
$$;
revoke execute on function public.refresh_lead_next_follow_up(uuid) from public, anon, authenticated;

create or replace function public.follow_ups_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_lead_next_follow_up(coalesce(new.lead_id, old.lead_id));
  return null;
end $$;
create trigger follow_ups_refresh_lead after insert or update or delete on public.follow_ups
  for each row execute function public.follow_ups_after_change();

create or replace function public.can_manage_follow_up(p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and (p_owner = auth.uid() or public.has_permission('followups.manage_all'))
$$;

create or replace function public.complete_follow_up(p_id uuid, p_outcome_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.follow_ups;
begin
  select * into v from public.follow_ups where id = p_id for update;
  if v.id is null then raise exception 'Follow-up not found.' using errcode = '22023'; end if;
  if not public.can_manage_follow_up(v.owner_id) then
    raise exception 'You can only complete your own follow-ups.' using errcode = '42501';
  end if;
  if v.status <> 'pending' then raise exception 'This follow-up is already closed.' using errcode = '22023'; end if;
  update public.follow_ups
  set status = 'completed', completed_at = now(), completed_by = auth.uid(), outcome_note = nullif(trim(p_outcome_note), '')
  where id = p_id;
end $$;

create or replace function public.reschedule_follow_up(p_id uuid, p_due_at timestamptz, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.follow_ups; v_new uuid;
begin
  select * into v from public.follow_ups where id = p_id for update;
  if v.id is null then raise exception 'Follow-up not found.' using errcode = '22023'; end if;
  if not public.can_manage_follow_up(v.owner_id) then
    raise exception 'You can only reschedule your own follow-ups.' using errcode = '42501';
  end if;
  if v.status <> 'pending' then raise exception 'This follow-up is already closed.' using errcode = '22023'; end if;
  if p_due_at is null then raise exception 'A new date is required.' using errcode = '22023'; end if;
  update public.follow_ups
  set status = 'rescheduled', completed_at = now(), completed_by = auth.uid(), outcome_note = nullif(trim(p_note), '')
  where id = p_id;
  insert into public.follow_ups (lead_id, call_id, owner_id, created_by, due_at, note, rescheduled_from)
  values (v.lead_id, v.call_id, v.owner_id, auth.uid(), p_due_at, coalesce(nullif(trim(p_note), ''), v.note), v.id)
  returning id into v_new;
  return v_new;
end $$;

create or replace function public.cancel_follow_up(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.follow_ups;
begin
  select * into v from public.follow_ups where id = p_id for update;
  if v.id is null then raise exception 'Follow-up not found.' using errcode = '22023'; end if;
  if not public.can_manage_follow_up(v.owner_id) then
    raise exception 'You can only cancel your own follow-ups.' using errcode = '42501';
  end if;
  if v.status <> 'pending' then raise exception 'This follow-up is already closed.' using errcode = '22023'; end if;
  update public.follow_ups
  set status = 'cancelled', completed_at = now(), completed_by = auth.uid(), outcome_note = nullif(trim(p_reason), '')
  where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- Call activities (append-only: each attempt is its own record)
-- ---------------------------------------------------------------------
create table public.call_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete restrict,
  caller_id uuid not null references public.profiles (id),
  called_at timestamptz not null default now(),
  outcome_key text not null references public.call_outcomes (key),
  duration_seconds int check (duration_seconds is null or duration_seconds between 0 and 36000),
  notes text check (notes is null or length(notes) <= 4000),
  next_action text check (next_action is null or length(next_action) <= 500),
  rejection_reason_id uuid references public.lookup_values (id),
  stage_before text references public.pipeline_stages (key),
  stage_after text references public.pipeline_stages (key),
  follow_up_id uuid references public.follow_ups (id),
  meeting_id uuid,
  client_ref uuid unique,
  created_at timestamptz not null default now()
);
create index call_activities_called_at_idx on public.call_activities (called_at desc);
create index call_activities_caller_idx on public.call_activities (caller_id, called_at desc);
create index call_activities_lead_idx on public.call_activities (lead_id, called_at desc);
create index call_activities_outcome_idx on public.call_activities (outcome_key);

alter table public.follow_ups
  add constraint follow_ups_call_fk foreign key (call_id) references public.call_activities (id) on delete set null;

-- Records one call attempt atomically, optionally moving the stage and
-- creating a follow-up. Idempotent on p_client_ref (retries are safe).
create or replace function public.log_call(
  p_lead_id uuid,
  p_outcome_key text,
  p_called_at timestamptz default null,
  p_duration_seconds int default null,
  p_notes text default null,
  p_next_action text default null,
  p_rejection_reason_id uuid default null,
  p_new_stage text default null,
  p_follow_up_at timestamptz default null,
  p_follow_up_note text default null,
  p_client_ref uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_lead public.leads;
  v_outcome public.call_outcomes;
  v_call_id uuid;
  v_follow_up_id uuid;
  v_called_at timestamptz := coalesce(p_called_at, now());
begin
  if not public.has_permission('calls.log') or not public.has_permission('leads.view') then
    raise exception 'You do not have permission to log calls.' using errcode = '42501';
  end if;
  if p_client_ref is not null then
    select id into v_call_id from public.call_activities where client_ref = p_client_ref;
    if v_call_id is not null then return v_call_id; end if;
  end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'Lead not found.' using errcode = '22023'; end if;
  if v_lead.archived_at is not null then raise exception 'This lead is archived.' using errcode = '22023'; end if;
  select * into v_outcome from public.call_outcomes where key = p_outcome_key and is_active;
  if v_outcome.key is null then raise exception 'Unknown call outcome.' using errcode = '22023'; end if;
  if v_called_at > now() + interval '5 minutes' then
    raise exception 'Call time cannot be in the future.' using errcode = '22023';
  end if;
  if p_rejection_reason_id is not null and not exists (
    select 1 from public.lookup_values where id = p_rejection_reason_id and kind = 'rejection_reason') then
    raise exception 'Unknown rejection reason.' using errcode = '22023';
  end if;
  if p_new_stage is not null and p_new_stage <> v_lead.stage_key then
    if not public.can_edit_lead(v_lead.owner_id, v_lead.created_by) then
      raise exception 'You cannot change the stage of a lead you do not own.' using errcode = '42501';
    end if;
    if not exists (select 1 from public.pipeline_stages where key = p_new_stage) then
      raise exception 'Unknown pipeline stage.' using errcode = '22023';
    end if;
  end if;

  insert into public.call_activities
    (lead_id, caller_id, called_at, outcome_key, duration_seconds, notes, next_action,
     rejection_reason_id, stage_before, stage_after, client_ref)
  values
    (p_lead_id, v_uid, v_called_at, p_outcome_key, p_duration_seconds, nullif(trim(p_notes), ''),
     nullif(trim(p_next_action), ''), case when v_outcome.asks_reason then p_rejection_reason_id end,
     v_lead.stage_key, coalesce(p_new_stage, v_lead.stage_key), p_client_ref)
  returning id into v_call_id;

  if p_follow_up_at is not null then
    insert into public.follow_ups (lead_id, call_id, owner_id, created_by, due_at, note)
    values (p_lead_id, v_call_id, v_uid, v_uid, p_follow_up_at,
            coalesce(nullif(trim(p_follow_up_note), ''), nullif(trim(p_next_action), '')))
    returning id into v_follow_up_id;
    update public.call_activities set follow_up_id = v_follow_up_id where id = v_call_id;
  end if;

  update public.leads
  set last_contacted_at = greatest(coalesce(last_contacted_at, v_called_at), v_called_at),
      stage_key = coalesce(p_new_stage, stage_key),
      do_not_contact = do_not_contact or p_outcome_key = 'do_not_contact'
  where id = p_lead_id;

  return v_call_id;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.lookup_values enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.call_outcomes enable row level security;
alter table public.lead_import_batches enable row level security;
alter table public.leads enable row level security;
alter table public.lead_assignments enable row level security;
alter table public.lead_stage_history enable row level security;
alter table public.lead_duplicate_decisions enable row level security;
alter table public.follow_ups enable row level security;
alter table public.call_activities enable row level security;

revoke all on public.lookup_values, public.pipeline_stages, public.call_outcomes, public.lead_import_batches,
  public.leads, public.lead_assignments, public.lead_stage_history, public.lead_duplicate_decisions,
  public.follow_ups, public.call_activities from anon;
revoke insert, update, delete, truncate on public.pipeline_stages, public.call_outcomes,
  public.lead_assignments, public.lead_stage_history, public.call_activities from authenticated;
revoke delete, truncate on public.leads, public.lead_duplicate_decisions, public.follow_ups,
  public.lead_import_batches from authenticated;
revoke update on public.lead_duplicate_decisions from authenticated;
-- Follow-up state changes go through complete/reschedule/cancel RPCs.
revoke update on public.follow_ups from authenticated;
grant update (note, due_at) on public.follow_ups to authenticated;

create policy lookup_read on public.lookup_values for select to authenticated using (public.is_active_user());
create policy lookup_insert on public.lookup_values for insert to authenticated
  with check (public.has_permission('settings.manage'));
create policy lookup_update on public.lookup_values for update to authenticated
  using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
create policy lookup_delete on public.lookup_values for delete to authenticated
  using (public.has_permission('settings.manage'));
grant delete on public.lookup_values to authenticated;

create policy stages_read on public.pipeline_stages for select to authenticated using (public.is_active_user());
create policy outcomes_read on public.call_outcomes for select to authenticated using (public.is_active_user());

create policy leads_read on public.leads for select to authenticated using (public.has_permission('leads.view'));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.has_permission('leads.create') and created_by = auth.uid());
create policy leads_update on public.leads for update to authenticated
  using (public.can_edit_lead(owner_id, created_by)
         or (owner_id is null and public.has_permission('leads.edit'))
         or public.has_permission('leads.assign') or public.has_permission('leads.archive'))
  with check (public.can_edit_lead(owner_id, created_by)
              or public.has_permission('leads.assign') or public.has_permission('leads.archive'));

create policy lead_assignments_read on public.lead_assignments for select to authenticated
  using (public.has_permission('leads.view'));
create policy lead_stage_history_read on public.lead_stage_history for select to authenticated
  using (public.has_permission('leads.view'));
create policy lead_dup_read on public.lead_duplicate_decisions for select to authenticated
  using (public.has_permission('leads.view'));
create policy lead_dup_insert on public.lead_duplicate_decisions for insert to authenticated
  with check (public.has_permission('leads.create') and decided_by = auth.uid());

create policy import_batches_read on public.lead_import_batches for select to authenticated
  using (public.has_permission('leads.import'));
create policy import_batches_insert on public.lead_import_batches for insert to authenticated
  with check (public.has_permission('leads.import') and created_by = auth.uid());
create policy import_batches_update on public.lead_import_batches for update to authenticated
  using (public.has_permission('leads.import') and created_by = auth.uid())
  with check (public.has_permission('leads.import') and created_by = auth.uid());

create policy follow_ups_read on public.follow_ups for select to authenticated
  using (public.has_permission('leads.view') or (owner_id = auth.uid() and public.is_active_user()));
create policy follow_ups_insert on public.follow_ups for insert to authenticated
  with check (public.has_permission('leads.view') and public.is_active_user()
              and created_by = auth.uid() and status = 'pending'
              and (owner_id = auth.uid() or public.has_permission('followups.manage_all')));
create policy follow_ups_update on public.follow_ups for update to authenticated
  using (status = 'pending' and public.can_manage_follow_up(owner_id))
  with check (status = 'pending' and public.can_manage_follow_up(owner_id));

create policy calls_read on public.call_activities for select to authenticated
  using (public.has_permission('leads.view'));

revoke execute on function public.assign_lead(uuid, uuid, text, boolean) from public, anon;
revoke execute on function public.log_call(uuid, text, timestamptz, int, text, text, uuid, text, timestamptz, text, uuid) from public, anon;
revoke execute on function public.complete_follow_up(uuid, text) from public, anon;
revoke execute on function public.reschedule_follow_up(uuid, timestamptz, text) from public, anon;
revoke execute on function public.cancel_follow_up(uuid, text) from public, anon;
revoke execute on function public.find_lead_duplicates(text, text, text, text, text, uuid) from public, anon;
revoke execute on function public.check_import_duplicates(jsonb) from public, anon;
