-- 0014: websites that are really shared platforms (Google Maps, Facebook, Instagram, link pages…)
-- say nothing about whether two businesses are the same, so they no longer count as a "same website" duplicate.
create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 14 $$;

create or replace function public.normalize_domain(p text)
returns text language sql immutable set search_path = '' as $$
  select case when d is null
                or d ~ '(^|\.)(google\.[a-z.]+|goo\.gl|g\.page|facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|wa\.me|whatsapp\.com|business\.site|youtube\.com|youtu\.be|justdial\.com|linkedin\.com|twitter\.com|x\.com|bit\.ly|maps\.app\.goo\.gl)$'
              then null else d end
  from (select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(p, ''))), '^[a-z]+://', ''),
        '^www\.', ''),
      '[/?#:].*$', ''),
    '') as d) s
$$;

-- clear the shared-platform domains already stored on leads
update public.leads set website_domain = null
where website_domain ~ '(^|\.)(google\.[a-z.]+|goo\.gl|g\.page|facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|wa\.me|whatsapp\.com|business\.site|youtube\.com|youtu\.be|justdial\.com|linkedin\.com|twitter\.com|x\.com|bit\.ly)$';
