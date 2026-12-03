-- 0016: per-category overview for the Sales CRM (runs as the caller, so RLS decides what each person can count)
create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 16 $$;

create or replace function public.lead_category_overview(p_channel text default 'call')
returns table (industry_id uuid, label text, total bigint, uncalled bigint, called bigint, interested bigint)
language sql stable security invoker set search_path = '' as $$
  select l.industry_id, coalesce(lv.label, 'No category'), count(*),
         count(*) filter (where l.last_contacted_at is null),
         count(*) filter (where l.last_contacted_at is not null),
         count(*) filter (where l.stage_key in ('interested', 'qualified', 'meeting_booked', 'proposal_sent', 'negotiation', 'won'))
  from public.leads l left join public.lookup_values lv on lv.id = l.industry_id
  where l.archived_at is null and l.channel = p_channel
  group by l.industry_id, lv.label
  order by count(*) desc, 2
$$;
revoke execute on function public.lead_category_overview(text) from public, anon;
grant execute on function public.lead_category_overview(text) to authenticated;
