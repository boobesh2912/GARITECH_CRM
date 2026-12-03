-- =====================================================================
-- Gari Tech HQ — 0012
--   • Log several calls at once (and catch-up entries on behalf of a teammate)
--   • Web push notifications (phone / desktop alerts): subscriptions + a trigger that
--     hands each new in-app notification to the `send-push` Edge Function
-- =====================================================================

create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 12 $$;

insert into public.permissions (key, category, description) values
  ('calls.log_for_others', 'Sales', 'Log or catch up calls on behalf of a teammate')
on conflict (key) do nothing;
insert into public.role_permissions (role_id, permission_key)
select r.id, 'calls.log_for_others' from public.roles r where r.key in ('manager', 'cofounder')
on conflict do nothing;

-- Same logic as has_permission(), but for any user (used when logging on someone's behalf).
create or replace function public._user_has_permission(p_uid uuid, p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role_id
    left join public.role_permissions rp on rp.role_id = r.id and rp.permission_key = p_key
    where p.id = p_uid and p.status = 'active'
      and (r.is_founder or rp.permission_key is not null
           or exists (select 1 from public.user_permissions up where up.profile_id = p.id and up.permission_key = p_key
                      and (up.expires_at is null or up.expires_at > now())))
  )
$$;
revoke execute on function public._user_has_permission(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- log_calls_batch: [{lead_id, outcome_key, called_at?, notes?, client_ref?}] (max 50)
-- Each item is its own call attempt. New leads move forward automatically along the early calling stages
-- (new → researching → ready to call → attempted contact → connected) — never backwards, never past "connected".
-- ---------------------------------------------------------------------
create or replace function public.log_calls_batch(p_caller uuid, p_calls jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_caller uuid := coalesce(p_caller, auth.uid());
  v_item jsonb; v_lead public.leads; v_outcome public.call_outcomes; v_at timestamptz; v_ref uuid;
  v_cur int; v_sug int; v_stage text; v_n int := 0; v_skipped int := 0;
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  if v_caller <> v_me and not public.has_permission('calls.log_for_others') then
    raise exception 'You can only log your own calls.' using errcode = '42501';
  end if;
  if not public._user_has_permission(v_caller, 'calls.log') or not public._user_has_permission(v_caller, 'leads.view') then
    raise exception 'That person is not allowed to log calls.' using errcode = '42501';
  end if;
  if p_calls is null or jsonb_typeof(p_calls) <> 'array' or jsonb_array_length(p_calls) = 0 then
    raise exception 'Add at least one call.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_calls) > 50 then raise exception 'You can log up to 50 calls at a time.' using errcode = '22023'; end if;

  for v_item in select * from jsonb_array_elements(p_calls) loop
    v_ref := nullif(v_item ->> 'client_ref', '')::uuid;
    if v_ref is not null and exists (select 1 from public.call_activities where client_ref = v_ref) then
      v_skipped := v_skipped + 1; continue;
    end if;
    select * into v_lead from public.leads where id = (v_item ->> 'lead_id')::uuid for update;
    if v_lead.id is null or v_lead.archived_at is not null then raise exception 'A lead in the list was not found or is archived.' using errcode = '22023'; end if;
    select * into v_outcome from public.call_outcomes where key = v_item ->> 'outcome_key' and is_active;
    if v_outcome.key is null then raise exception 'Unknown call outcome.' using errcode = '22023'; end if;
    v_at := coalesce(nullif(v_item ->> 'called_at', '')::timestamptz, now());
    if v_at > now() + interval '5 minutes' then raise exception 'Call time cannot be in the future.' using errcode = '22023'; end if;
    if v_at < now() - interval '60 days' then raise exception 'Calls older than 60 days cannot be added.' using errcode = '22023'; end if;

    v_stage := v_lead.stage_key;
    if v_lead.channel = 'call' and v_outcome.suggested_stage is not null then
      select sort_order into v_cur from public.pipeline_stages where key = v_lead.stage_key;
      select sort_order into v_sug from public.pipeline_stages where key = v_outcome.suggested_stage and 'call' = any (channels);
      if v_cur is not null and v_sug is not null and v_cur <= 50 and v_sug > v_cur and v_sug <= 50 then v_stage := v_outcome.suggested_stage; end if;
    end if;

    insert into public.call_activities (lead_id, caller_id, called_at, outcome_key, notes, stage_before, stage_after, client_ref)
    values (v_lead.id, v_caller, v_at, v_outcome.key, nullif(trim(v_item ->> 'notes'), ''), v_lead.stage_key, v_stage, v_ref);
    update public.leads set last_contacted_at = greatest(coalesce(last_contacted_at, v_at), v_at), stage_key = v_stage,
           do_not_contact = do_not_contact or v_outcome.key = 'do_not_contact' where id = v_lead.id;
    v_n := v_n + 1;
  end loop;

  if v_caller <> v_me and v_n > 0 then
    perform public.log_audit('call.logged_for', 'profile', v_caller, jsonb_build_object('count', v_n));
    perform public.notify(v_caller, 'calls.added_for_you', v_n || ' call' || case when v_n = 1 then '' else 's' end || ' added to your log',
      'Your calls were added to the CRM for you.', '/calls');
  end if;
  return jsonb_build_object('inserted', v_n, 'skipped', v_skipped);
end $$;
revoke execute on function public.log_calls_batch(uuid, jsonb) from public, anon;

-- ---------------------------------------------------------------------
-- Web push
-- ---------------------------------------------------------------------
do $$ begin
  begin create extension if not exists pg_net; exception when others then null; end;   -- present on Supabase; absent on plain Postgres
end $$;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1500),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 10 and 100),
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id);

-- Single row. Never readable by the app: only the trigger and the Edge Function (service role) use it.
create table public.push_config (
  id boolean primary key default true check (id),
  public_key text check (public_key is null or public_key ~ '^[A-Za-z0-9_-]{86,88}$'),
  functions_url text check (functions_url is null or functions_url ~ '^https://.+/functions/v1/send-push$'),
  anon_key text,
  webhook_secret text,
  site_url text check (site_url is null or site_url ~ '^https://'),
  enabled boolean not null default false,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create or replace function public.get_push_public_key()
returns text language sql stable security definer set search_path = '' as $$
  select case when public.is_active_user() then (select public_key from public.push_config where enabled) end
$$;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update set profile_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, last_seen_at = now();
  -- keep the 8 most recent devices per person
  delete from public.push_subscriptions where profile_id = auth.uid() and id not in (
    select id from public.push_subscriptions where profile_id = auth.uid() order by last_seen_at desc limit 8);
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and profile_id = auth.uid()
$$;

create or replace function public.set_push_config(p_public_key text, p_functions_url text, p_anon_key text, p_site_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_founder() then raise exception 'Only the founder can set up notifications.' using errcode = '42501'; end if;
  insert into public.push_config (id, public_key, functions_url, anon_key, webhook_secret, site_url, enabled, updated_by)
  values (true, p_public_key, p_functions_url, p_anon_key, encode(extensions.gen_random_bytes(24), 'hex'), p_site_url, true, auth.uid())
  on conflict (id) do update set public_key = excluded.public_key, functions_url = excluded.functions_url, anon_key = excluded.anon_key,
    webhook_secret = excluded.webhook_secret, site_url = excluded.site_url, enabled = true, updated_by = auth.uid(), updated_at = now();
  -- new keys invalidate every existing browser subscription
  delete from public.push_subscriptions;
  perform public.log_audit('push.configured', 'push_config', null, '{}'::jsonb);
end $$;

create or replace function public.disable_push()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_founder() then raise exception 'Only the founder can change notifications.' using errcode = '42501'; end if;
  update public.push_config set enabled = false, updated_at = now() where id;
  perform public.log_audit('push.disabled', 'push_config', null, '{}'::jsonb);
end $$;

create or replace function public.push_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('radar.view') then raise exception 'Leadership only.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'configured', exists (select 1 from public.push_config where public_key is not null),
    'enabled', coalesce((select enabled from public.push_config), false),
    'people', (select count(distinct profile_id) from public.push_subscriptions),
    'devices', (select count(*) from public.push_subscriptions),
    'net_available', to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null);
end $$;

create or replace function public.send_test_notification()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then raise exception 'Your account is not active.' using errcode = '42501'; end if;
  insert into public.notifications (recipient_id, kind, title, body, link)
  values (auth.uid(), 'test', 'Test notification 🔔', 'If you can read this on your phone, alerts are working!', '/me');
end $$;

-- Every new in-app notification is also handed to the Edge Function (only when someone has a subscribed device).
create or replace function public.notifications_push_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.push_config;
begin
  select * into c from public.push_config where id;
  if c.id is null or not c.enabled or c.functions_url is null or c.webhook_secret is null then return new; end if;
  if not exists (select 1 from public.push_subscriptions where profile_id = new.recipient_id) then return new; end if;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return new; end if;
  begin
    perform net.http_post(
      url := c.functions_url,
      body := jsonb_build_object('notification_id', new.id, 'recipient_id', new.recipient_id, 'title', new.title, 'body', new.body, 'link', new.link, 'kind', new.kind),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(c.anon_key, ''), 'x-webhook-secret', c.webhook_secret),
      timeout_milliseconds := 4000);
  exception when others then
    null;   -- a push problem must never stop the notification itself
  end;
  return new;
end $$;
create trigger notifications_push after insert on public.notifications for each row execute function public.notifications_push_trigger();

-- RLS / grants
alter table public.push_subscriptions enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_subscriptions, public.push_config from anon;
revoke all on public.push_config from authenticated;
revoke insert, update, delete, truncate on public.push_subscriptions from authenticated;
create policy push_subscriptions_own on public.push_subscriptions for select to authenticated using (profile_id = auth.uid());

revoke execute on function public.get_push_public_key() from public, anon;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke execute on function public.delete_push_subscription(text) from public, anon;
revoke execute on function public.set_push_config(text, text, text, text) from public, anon;
revoke execute on function public.disable_push() from public, anon;
revoke execute on function public.push_status() from public, anon;
revoke execute on function public.send_test_notification() from public, anon;
revoke execute on function public.notifications_push_trigger() from public, anon, authenticated;
