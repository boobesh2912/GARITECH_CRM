-- 0013: Supabase rejects DELETE without a WHERE clause; set_push_config cleared old devices that way.
create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 13 $$;

create or replace function public.set_push_config(p_public_key text, p_functions_url text, p_anon_key text, p_site_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_founder() then raise exception 'Only the founder can set up notifications.' using errcode = '42501'; end if;
  insert into public.push_config (id, public_key, functions_url, anon_key, webhook_secret, site_url, enabled, updated_by)
  values (true, p_public_key, p_functions_url, p_anon_key, encode(extensions.gen_random_bytes(24), 'hex'), p_site_url, true, auth.uid())
  on conflict (id) do update set public_key = excluded.public_key, functions_url = excluded.functions_url, anon_key = excluded.anon_key,
    webhook_secret = excluded.webhook_secret, site_url = excluded.site_url, enabled = true, updated_by = auth.uid(), updated_at = now();
  -- new keys invalidate every existing browser subscription
  delete from public.push_subscriptions where true;
  perform public.log_audit('push.configured', 'push_config', null, '{}'::jsonb);
end $$;
revoke execute on function public.set_push_config(text, text, text, text) from public, anon;
