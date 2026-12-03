-- 0015: "NO WEBSITE" and other non-addresses were being stored as a website domain, so every lead without a website
-- looked like a duplicate of every other. A website domain must now look like a real hostname (letters/digits/dashes with a dot).
create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 15 $$;

create or replace function public.normalize_domain(p text)
returns text language sql immutable set search_path = '' as $$
  select case when d is null or d !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'
                or d ~ '(^|\.)(google\.[a-z.]+|goo\.gl|g\.page|facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|wa\.me|whatsapp\.com|business\.site|youtube\.com|youtu\.be|justdial\.com|linkedin\.com|twitter\.com|x\.com|bit\.ly)$'
              then null else d end
  from (select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(p, ''))), '^[a-z]+://', ''),
        '^www\.', ''),
      '[/?#:].*$', ''),
    '') as d) s
$$;

-- recompute stored domains (the leads_derive trigger runs on update)
update public.leads set website_domain = public.normalize_domain(website) where website_domain is distinct from public.normalize_domain(website);
