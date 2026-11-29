-- =====================================================================
-- Gari Tech HQ — 0009 LinkedIn outreach channel
-- Interns find prospects in LinkedIn Sales Navigator (manually), save them
-- here, work them through outreach stages, nurture, hand over to close.
-- No scraping: people are saved by hand or imported from the team's own sheet.
-- =====================================================================

create or replace function public.normalize_linkedin(p text)
returns text language sql immutable set search_path = '' as $$
  -- lowercase → drop protocol → drop www./country prefix → drop ?query/#hash → drop trailing slashes
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(lower(trim(coalesce(p, ''))), '^[a-z]+://', ''),
          '^(www\.|[a-z]{2}\.)', ''),
        '[?#].*$', ''),
      '/+$', ''),
    '')
$$;

alter table public.leads
  add column channel text not null default 'call' check (channel in ('call', 'linkedin')),
  add column headline text check (headline is null or length(headline) <= 300),
  add column company text check (company is null or length(company) <= 200),
  add column linkedin_normalized text;
create index leads_channel_idx on public.leads (channel) where archived_at is null;
create index leads_linkedin_idx on public.leads (linkedin_normalized) where linkedin_normalized is not null;

create or replace function public.leads_derive_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.business_name := trim(new.business_name);
  new.email := nullif(lower(trim(new.email)), '');
  new.phone := nullif(trim(new.phone), '');
  new.alt_phone := nullif(trim(new.alt_phone), '');
  new.website := nullif(trim(new.website), '');
  new.city := nullif(trim(new.city), '');
  new.linkedin_url := nullif(trim(new.linkedin_url), '');
  new.phone_normalized := public.normalize_phone(new.phone);
  new.alt_phone_normalized := public.normalize_phone(new.alt_phone);
  new.email_normalized := new.email;
  new.website_domain := public.normalize_domain(new.website);
  new.name_normalized := public.normalize_name(new.business_name);
  new.city_normalized := public.normalize_name(new.city);
  new.linkedin_normalized := public.normalize_linkedin(new.linkedin_url);
  return new;
end $$;
update public.leads set linkedin_url = linkedin_url where linkedin_url is not null;   -- backfill derived column

-- ---------------------------------------------------------------------
-- Pipeline stages per channel
-- ---------------------------------------------------------------------
alter table public.pipeline_stages add column channels text[] not null default '{call,linkedin}'
  check (channels <@ array['call', 'linkedin']);
update public.pipeline_stages set channels = '{call}' where key in ('new', 'researching', 'ready_to_call', 'attempted_contact', 'connected');
insert into public.pipeline_stages (key, label, sort_order, is_closed, is_won, channels) values
  ('li_found',        'Found on LinkedIn',  11, false, false, '{linkedin}'),
  ('li_request_sent', 'Request sent',       12, false, false, '{linkedin}'),
  ('li_connected',    'Connected',          13, false, false, '{linkedin}'),
  ('li_messaged',     'Messaged',           14, false, false, '{linkedin}'),
  ('li_replied',      'Replied',            15, false, false, '{linkedin}')
on conflict (key) do nothing;

insert into public.lookup_values (kind, label, sort_order) values
  ('lead_source', 'LinkedIn Sales Navigator', 55)
on conflict (kind, label) do nothing;

-- ---------------------------------------------------------------------
-- Outreach activities (separate from calls so call metrics stay honest)
-- ---------------------------------------------------------------------
create table public.outreach_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete restrict,
  actor_id uuid references public.profiles (id),
  occurred_at timestamptz not null default now(),
  kind text not null check (kind in ('connection_request', 'connection_accepted', 'message_sent', 'reply_received',
                                     'inmail', 'comment', 'profile_view', 'meeting', 'note')),
  notes text check (notes is null or length(notes) <= 4000),
  stage_before text references public.pipeline_stages (key),
  stage_after text references public.pipeline_stages (key),
  follow_up_id uuid references public.follow_ups (id),
  client_ref uuid unique,
  created_at timestamptz not null default now()
);
create index outreach_lead_idx on public.outreach_activities (lead_id, occurred_at desc);
create index outreach_actor_idx on public.outreach_activities (actor_id, occurred_at desc);
create index outreach_time_idx on public.outreach_activities (occurred_at desc);

create or replace function public.log_outreach(
  p_lead_id uuid, p_kind text, p_occurred_at timestamptz default null, p_notes text default null,
  p_new_stage text default null, p_follow_up_at timestamptz default null, p_follow_up_note text default null,
  p_client_ref uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_lead public.leads;
  v_id uuid;
  v_fu uuid;
  v_at timestamptz := coalesce(p_occurred_at, now());
begin
  if not public.has_permission('calls.log') or not public.has_permission('leads.view') then
    raise exception 'You do not have permission to log outreach.' using errcode = '42501';
  end if;
  if p_client_ref is not null then
    select id into v_id from public.outreach_activities where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'Lead not found.' using errcode = '22023'; end if;
  if v_lead.archived_at is not null then raise exception 'This lead is archived.' using errcode = '22023'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'Time cannot be in the future.' using errcode = '22023'; end if;
  if p_new_stage is not null and p_new_stage <> v_lead.stage_key then
    if not public.can_edit_lead(v_lead.owner_id, v_lead.created_by) then
      raise exception 'You cannot change the stage of a lead you do not own.' using errcode = '42501';
    end if;
    if not exists (select 1 from public.pipeline_stages where key = p_new_stage) then
      raise exception 'Unknown pipeline stage.' using errcode = '22023';
    end if;
  end if;

  insert into public.outreach_activities (lead_id, actor_id, occurred_at, kind, notes, stage_before, stage_after, client_ref)
  values (p_lead_id, v_uid, v_at, p_kind, nullif(trim(p_notes), ''), v_lead.stage_key, coalesce(p_new_stage, v_lead.stage_key), p_client_ref)
  returning id into v_id;

  if p_follow_up_at is not null then
    insert into public.follow_ups (lead_id, owner_id, created_by, due_at, note)
    values (p_lead_id, v_uid, v_uid, p_follow_up_at, coalesce(nullif(trim(p_follow_up_note), ''), nullif(trim(p_notes), '')))
    returning id into v_fu;
    update public.outreach_activities set follow_up_id = v_fu where id = v_id;
  end if;

  update public.leads
     set stage_key = coalesce(p_new_stage, stage_key),
         last_contacted_at = case when p_kind in ('connection_request', 'message_sent', 'inmail', 'reply_received')
                                  then greatest(coalesce(last_contacted_at, v_at), v_at) else last_contacted_at end
   where id = p_lead_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Duplicate detection now also matches the LinkedIn profile URL
-- ---------------------------------------------------------------------
drop function if exists public.check_import_duplicates(jsonb);
drop function if exists public.find_lead_duplicates(text, text, text, text, text, uuid);

create or replace function public.find_lead_duplicates(
  p_business_name text default null, p_city text default null, p_phone text default null,
  p_email text default null, p_website text default null, p_exclude_id uuid default null,
  p_linkedin text default null
) returns table (
  id uuid, business_name text, city text, phone text, email text, website text,
  stage_key text, owner_id uuid, archived_at timestamptz, created_at timestamptz, match_reasons text[]
) language sql stable set search_path = '' as $$
  with input as (
    select public.normalize_phone(p_phone) as ph,
           nullif(lower(trim(p_email)), '') as em,
           public.normalize_domain(p_website) as dom,
           public.normalize_name(p_business_name) as nm,
           public.normalize_name(p_city) as ct,
           public.normalize_linkedin(p_linkedin) as li
  )
  select l.id, l.business_name, l.city, l.phone, l.email, l.website, l.stage_key, l.owner_id,
         l.archived_at, l.created_at,
         array_remove(array[
           case when i.ph is not null and (l.phone_normalized = i.ph or l.alt_phone_normalized = i.ph) then 'phone' end,
           case when i.em is not null and l.email_normalized = i.em then 'email' end,
           case when i.dom is not null and l.website_domain = i.dom then 'website' end,
           case when i.li is not null and l.linkedin_normalized = i.li then 'linkedin' end,
           case when i.nm is not null and l.name_normalized = i.nm
                 and (i.ct is null or l.city_normalized is null or l.city_normalized = i.ct) then 'name_location' end
         ], null) as match_reasons
  from public.leads l, input i
  where (p_exclude_id is null or l.id <> p_exclude_id)
    and (
      (i.ph is not null and (l.phone_normalized = i.ph or l.alt_phone_normalized = i.ph))
      or (i.em is not null and l.email_normalized = i.em)
      or (i.dom is not null and l.website_domain = i.dom)
      or (i.li is not null and l.linkedin_normalized = i.li)
      or (i.nm is not null and l.name_normalized = i.nm
          and (i.ct is null or l.city_normalized is null or l.city_normalized = i.ct))
    )
  order by l.created_at desc
  limit 10
$$;

create or replace function public.check_import_duplicates(p_rows jsonb)
returns table (row_index int, matches jsonb)
language sql stable set search_path = '' as $$
  select (r.ord - 1)::int as row_index,
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', d.id, 'business_name', d.business_name, 'city', d.city,
                    'match_reasons', d.match_reasons)), '[]'::jsonb)
          from public.find_lead_duplicates(r.v ->> 'business_name', r.v ->> 'city', r.v ->> 'phone',
                                           r.v ->> 'email', r.v ->> 'website', null, r.v ->> 'linkedin') d) as matches
  from jsonb_array_elements(p_rows) with ordinality as r(v, ord)
  where jsonb_array_length(p_rows) <= 500
$$;

-- ---------------------------------------------------------------------
-- LinkedIn metrics (counts state their meaning in docs/DATABASE.md)
-- ---------------------------------------------------------------------
create or replace function public.linkedin_metrics(p_from timestamptz, p_to timestamptz, p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_active_user() or not public.has_permission('leads.view') then
    raise exception 'You do not have access to LinkedIn outreach.' using errcode = '42501';
  end if;
  if (p_user is null or p_user <> auth.uid()) and not public.has_permission('dashboard.view_team') then
    raise exception 'You can only view your own metrics.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  with a as (
    select o.* from public.outreach_activities o join public.leads l on l.id = o.lead_id
    where l.channel = 'linkedin' and o.occurred_at >= p_from and o.occurred_at < p_to and (p_user is null or o.actor_id = p_user)
  ),
  ll as (select * from public.leads where channel = 'linkedin' and archived_at is null and (p_user is null or owner_id = p_user))
  select jsonb_build_object(
    'prospects_added', (select count(*) from public.leads l where l.channel = 'linkedin' and l.created_at >= p_from and l.created_at < p_to
                          and (p_user is null or l.created_by = p_user)),
    'requests_sent', (select count(*) from a where kind = 'connection_request'),
    'accepted', (select count(*) from a where kind = 'connection_accepted'),
    'messages_sent', (select count(*) from a where kind in ('message_sent', 'inmail')),
    'replies', (select count(*) from a where kind = 'reply_received'),
    'meetings_booked', (select count(distinct h.lead_id) from public.lead_stage_history h join public.leads l on l.id = h.lead_id
                         where l.channel = 'linkedin' and h.to_stage = 'meeting_booked' and h.created_at >= p_from and h.created_at < p_to
                           and (p_user is null or h.changed_by = p_user)),
    'in_pipeline', (select count(*) from ll),
    'by_stage', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'label', s.label, 'count', (select count(*) from ll where ll.stage_key = s.key)) order by s.sort_order)
                          from public.pipeline_stages s where 'linkedin' = any (s.channels)), '[]'::jsonb),
    'by_person', case when p_user is null then coalesce((
        select jsonb_agg(row_to_json(x)::jsonb order by x.requests_sent desc, x.full_name)
        from (select p.id, p.full_name,
                     (select count(*) from a where a.actor_id = p.id and a.kind = 'connection_request') as requests_sent,
                     (select count(*) from a where a.actor_id = p.id and a.kind = 'connection_accepted') as accepted,
                     (select count(*) from a where a.actor_id = p.id and a.kind in ('message_sent', 'inmail')) as messages_sent,
                     (select count(*) from a where a.actor_id = p.id and a.kind = 'reply_received') as replies,
                     (select count(*) from public.leads l where l.channel = 'linkedin' and l.created_by = p.id and l.created_at >= p_from and l.created_at < p_to) as prospects_added
              from public.profiles p where p.status = 'active') x), '[]'::jsonb) else '[]'::jsonb end
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- RLS / grants
-- ---------------------------------------------------------------------
alter table public.outreach_activities enable row level security;
revoke all on public.outreach_activities from anon;
revoke insert, update, delete, truncate on public.outreach_activities from authenticated;
create policy outreach_read on public.outreach_activities for select to authenticated using (public.has_permission('leads.view'));

revoke execute on function public.log_outreach(uuid, text, timestamptz, text, text, timestamptz, text, uuid) from public, anon;
revoke execute on function public.find_lead_duplicates(text, text, text, text, text, uuid, text) from public, anon;
revoke execute on function public.check_import_duplicates(jsonb) from public, anon;
revoke execute on function public.linkedin_metrics(timestamptz, timestamptz, uuid) from public, anon;
