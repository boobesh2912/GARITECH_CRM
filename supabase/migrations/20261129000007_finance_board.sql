-- =====================================================================
-- Gari Tech HQ — 0007 Team money board (investment / returns / expenses)
-- and the team board (meeting links, announcements).
-- =====================================================================

insert into public.permissions (key, category, description) values
  ('finance.view',      'Money',   'See the team money board (invested, returns, expenses)'),
  ('finance.manage',    'Money',   'Add and archive money entries'),
  ('announcements.post','Team',    'Post meeting links and updates to the team board')
on conflict (key) do nothing;

-- Everyone sees the money board at first (founder's choice). Remove it per role in Settings.
insert into public.role_permissions (role_id, permission_key)
select r.id, 'finance.view' from public.roles r where r.key in ('manager', 'sales_intern', 'content_intern')
on conflict do nothing;
insert into public.role_permissions (role_id, permission_key)
select r.id, 'announcements.post' from public.roles r where r.key = 'manager'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Money entries (never hard-deleted; archived with a reason)
-- ---------------------------------------------------------------------
create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('investment', 'return', 'expense')),
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  entry_date date not null,
  period_start date,
  category text check (category is null or length(category) <= 60),
  note text check (note is null or length(note) <= 500),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references public.profiles (id),
  archive_reason text,
  check (period_start is null or period_start <= entry_date)
);
create index finance_entries_date_idx on public.finance_entries (entry_date desc) where archived_at is null;

create or replace function public.add_finance_entry(
  p_kind text, p_amount_paise bigint, p_entry_date date,
  p_category text default null, p_note text default null, p_period_start date default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_permission('finance.manage') then
    raise exception 'You do not have permission to add money entries.' using errcode = '42501';
  end if;
  insert into public.finance_entries (kind, amount_paise, entry_date, category, note, period_start, created_by)
  values (p_kind, p_amount_paise, p_entry_date, nullif(trim(p_category), ''), nullif(trim(p_note), ''), p_period_start, auth.uid())
  returning id into v_id;
  perform public.log_audit('finance.entry_added', 'finance_entry', v_id,
    jsonb_build_object('kind', p_kind, 'amount_paise', p_amount_paise, 'entry_date', p_entry_date, 'category', p_category));
  return v_id;
end $$;

create or replace function public.archive_finance_entry(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('finance.manage') then
    raise exception 'You do not have permission to change money entries.' using errcode = '42501';
  end if;
  update public.finance_entries
     set archived_at = now(), archived_by = auth.uid(), archive_reason = nullif(trim(p_reason), '')
   where id = p_id and archived_at is null;
  if not found then raise exception 'Entry not found.' using errcode = '22023'; end if;
  perform public.log_audit('finance.entry_archived', 'finance_entry', p_id, jsonb_build_object('reason', p_reason));
end $$;

-- Summary for the dashboard / money page. balance = investment + returns − expenses.
create or replace function public.finance_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.has_permission('finance.view') then
    raise exception 'You do not have access to the money board.' using errcode = '42501';
  end if;
  with e as (select * from public.finance_entries where archived_at is null),
  tot as (
    select coalesce(sum(amount_paise) filter (where kind = 'investment'), 0) as invested,
           coalesce(sum(amount_paise) filter (where kind = 'return'), 0) as returns,
           coalesce(sum(amount_paise) filter (where kind = 'expense'), 0) as expenses,
           count(*) as entries
    from e
  )
  select jsonb_build_object(
    'invested_paise', tot.invested, 'returns_paise', tot.returns, 'expenses_paise', tot.expenses,
    'balance_paise', tot.invested + tot.returns - tot.expenses,
    'return_on_investment_pct', case when tot.invested > 0 then round(tot.returns * 100.0 / tot.invested, 1) end,
    'entries', tot.entries,
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category', coalesce(category, 'Other'), 'amount_paise', s) order by s desc)
                             from (select category, sum(amount_paise) s from e where kind = 'expense' group by category) x), '[]'::jsonb),
    'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'invested_paise', i, 'returns_paise', r, 'expenses_paise', x) order by m)
                          from (select to_char(date_trunc('month', entry_date), 'YYYY-MM') m,
                                       sum(amount_paise) filter (where kind = 'investment') i,
                                       sum(amount_paise) filter (where kind = 'return') r,
                                       sum(amount_paise) filter (where kind = 'expense') x
                                from e group by 1) q), '[]'::jsonb)
  ) into v from tot;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Team board
-- ---------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'update' check (kind in ('meeting', 'link', 'update')),
  title text not null check (length(trim(title)) between 1 and 160),
  body text check (body is null or length(body) <= 2000),
  url text check (url is null or (length(url) <= 1000 and url ~* '^https?://')),
  starts_at timestamptz,
  audience uuid[],                       -- null = everyone
  pinned boolean not null default false,
  created_by uuid not null references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index announcements_created_idx on public.announcements (created_at desc) where archived_at is null;

create or replace function public.post_announcement(
  p_kind text, p_title text, p_body text default null, p_url text default null,
  p_starts_at timestamptz default null, p_audience uuid[] default null, p_pinned boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text; r record;
begin
  if not public.has_permission('announcements.post') then
    raise exception 'You do not have permission to post to the team board.' using errcode = '42501';
  end if;
  if p_audience is not null and cardinality(p_audience) = 0 then p_audience := null; end if;
  insert into public.announcements (kind, title, body, url, starts_at, audience, pinned, created_by)
  values (p_kind, trim(p_title), nullif(trim(p_body), ''), nullif(trim(p_url), ''), p_starts_at, p_audience, coalesce(p_pinned, false), auth.uid())
  returning id into v_id;
  select full_name into v_name from public.profiles where id = auth.uid();
  for r in select id from public.profiles where status = 'active' and (p_audience is null or id = any (p_audience)) loop
    perform public.notify(r.id, 'announcement.' || p_kind,
      case p_kind when 'meeting' then 'Meeting link from ' || v_name else 'New on the team board' end,
      left(trim(p_title), 200), '/');
  end loop;
  return v_id;
end $$;

create or replace function public.archive_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.announcements;
begin
  select * into v from public.announcements where id = p_id for update;
  if v.id is null then raise exception 'Post not found.' using errcode = '22023'; end if;
  if v.created_by <> auth.uid() and not public.is_founder() then
    raise exception 'Only the author or the founder can remove this.' using errcode = '42501';
  end if;
  update public.announcements set archived_at = now() where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.finance_entries enable row level security;
alter table public.announcements enable row level security;
revoke all on public.finance_entries, public.announcements from anon;
revoke insert, update, delete, truncate on public.finance_entries, public.announcements from authenticated;

create policy finance_read on public.finance_entries for select to authenticated using (public.has_permission('finance.view'));
create policy announcements_read on public.announcements for select to authenticated
  using (public.is_active_user() and archived_at is null
         and (audience is null or auth.uid() = any (audience) or created_by = auth.uid() or public.has_permission('announcements.post')));

revoke execute on function public.add_finance_entry(text, bigint, date, text, text, date) from public, anon;
revoke execute on function public.archive_finance_entry(uuid, text) from public, anon;
revoke execute on function public.finance_overview() from public, anon;
revoke execute on function public.post_announcement(text, text, text, text, timestamptz, uuid[], boolean) from public, anon;
revoke execute on function public.archive_announcement(uuid) from public, anon;
