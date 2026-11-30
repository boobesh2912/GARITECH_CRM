-- =====================================================================
-- Gari Tech HQ — 0011
--   • Invoices (matches the Gari Tech template): business profile, invoices, line items,
--     payments, numbering, totals computed on the server
--   • Motivation wall: pictures the founder uploads, shown to everyone
-- Gari Tech is NOT GST registered: no tax is added anywhere.
-- =====================================================================

create or replace function public.schema_version()
returns int language sql immutable set search_path = '' as $$ select 11 $$;

insert into public.permissions (key, category, description) values
  ('invoices.manage',   'Money', 'Create invoices, record payments and download PDFs'),
  ('motivation.manage', 'Team',  'Add and remove pictures on the Motivation wall')
on conflict (key) do nothing;
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join (values ('invoices.manage'), ('motivation.manage')) p(key) where r.key = 'cofounder'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Business profile (one row) — printed on every invoice
-- ---------------------------------------------------------------------
create table public.business_profile (
  id boolean primary key default true check (id),
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  phone text check (phone is null or length(phone) <= 40),
  email text check (email is null or length(email) <= 160),
  website text check (website is null or length(website) <= 160),
  city text check (city is null or length(city) <= 80),
  address text check (address is null or length(address) <= 400),
  payment_details text check (payment_details is null or length(payment_details) <= 800),   -- optional UPI / bank block
  invoice_prefix text not null default 'GT' check (invoice_prefix ~ '^[A-Z0-9]{1,8}$'),
  show_invoice_number boolean not null default true,
  thank_you text not null default 'Thank You!' check (length(thank_you) <= 80),
  default_notes text check (default_notes is null or length(default_notes) <= 1200),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create or replace function public.save_business_profile(
  p_display_name text, p_phone text, p_email text, p_website text, p_city text, p_address text,
  p_payment_details text, p_invoice_prefix text, p_show_invoice_number boolean, p_thank_you text, p_default_notes text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('invoices.manage') then
    raise exception 'You do not have permission to change business details.' using errcode = '42501';
  end if;
  insert into public.business_profile (id, display_name, phone, email, website, city, address, payment_details, invoice_prefix,
                                       show_invoice_number, thank_you, default_notes, updated_by)
  values (true, trim(p_display_name), nullif(trim(p_phone), ''), nullif(trim(p_email), ''), nullif(trim(p_website), ''), nullif(trim(p_city), ''),
          nullif(trim(p_address), ''), nullif(trim(p_payment_details), ''), upper(trim(coalesce(nullif(p_invoice_prefix, ''), 'GT'))),
          coalesce(p_show_invoice_number, true), coalesce(nullif(trim(p_thank_you), ''), 'Thank You!'), nullif(trim(p_default_notes), ''), auth.uid())
  on conflict (id) do update set display_name = excluded.display_name, phone = excluded.phone, email = excluded.email, website = excluded.website,
    city = excluded.city, address = excluded.address, payment_details = excluded.payment_details, invoice_prefix = excluded.invoice_prefix,
    show_invoice_number = excluded.show_invoice_number, thank_you = excluded.thank_you, default_notes = excluded.default_notes,
    updated_by = excluded.updated_by, updated_at = now();
  perform public.log_audit('business_profile.saved', 'business_profile', null, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------
create table public.invoice_counters (year int primary key, last_number int not null default 0);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  status text not null default 'draft' check (status in ('draft', 'sent', 'void')),
  layout text not null default 'standard' check (layout in ('standard', 'commission')),
  issue_date date not null,
  due_date date,
  sent_at timestamptz,
  bill_to_name text not null check (length(trim(bill_to_name)) between 1 and 160),
  bill_to_subtitle text check (bill_to_subtitle is null or length(bill_to_subtitle) <= 200),
  bill_to_address text check (bill_to_address is null or length(bill_to_address) <= 400),
  bill_to_email text check (bill_to_email is null or length(bill_to_email) <= 200),
  bill_to_phone text check (bill_to_phone is null or length(bill_to_phone) <= 40),
  lead_id uuid references public.leads (id) on delete set null,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  round_total boolean not null default false,
  subtotal_paise bigint not null default 0,
  total_paise bigint not null default 0,
  paid_paise bigint not null default 0,
  notes text check (notes is null or length(notes) <= 2000),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date is null or due_date >= issue_date)
);
create index invoices_issue_idx on public.invoices (issue_date desc);
create index invoices_status_idx on public.invoices (status);
create index invoices_lead_idx on public.invoices (lead_id);
create trigger invoices_updated_at before update on public.invoices for each row execute function public.set_updated_at();

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  position int not null default 0,
  description text not null check (length(trim(description)) between 1 and 200),
  qty numeric(10, 2) not null default 1 check (qty > 0),
  unit_price_paise bigint not null default 0 check (unit_price_paise >= 0),   -- standard layout
  base_paise bigint check (base_paise is null or base_paise >= 0),              -- commission layout
  percent numeric(7, 3) check (percent is null or (percent >= 0 and percent <= 1000)),
  amount_paise bigint not null default 0
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id, position);

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  paid_on date not null,
  method text not null default 'upi' check (method in ('upi', 'bank', 'cash', 'card', 'other')),
  reference text check (reference is null or length(reference) <= 120),
  note text check (note is null or length(note) <= 300),
  recorded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text
);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id);

-- Recompute money for an invoice from its items (server is the only source of truth).
create or replace function public._recalc_invoice(p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_sub bigint; v_total bigint;
begin
  select * into v from public.invoices where id = p_invoice_id;
  update public.invoice_items i set amount_paise = case
      when v.layout = 'commission' then round(coalesce(i.base_paise, 0) * coalesce(i.percent, 0) / 100.0)::bigint
      else round(i.qty * i.unit_price_paise)::bigint end
   where i.invoice_id = p_invoice_id;
  select coalesce(sum(amount_paise), 0) into v_sub from public.invoice_items where invoice_id = p_invoice_id;
  v_total := greatest(v_sub - v.discount_paise, 0);
  if v.round_total then v_total := (round(v_total / 100.0) * 100)::bigint; end if;
  update public.invoices set subtotal_paise = v_sub, total_paise = v_total,
         paid_paise = coalesce((select sum(amount_paise) from public.invoice_payments where invoice_id = p_invoice_id and voided_at is null), 0)
   where id = p_invoice_id;
end $$;
revoke execute on function public._recalc_invoice(uuid) from public, anon, authenticated;

-- Create or update an invoice with its items in one atomic call.
-- p_data: { bill_to_name, bill_to_subtitle, bill_to_address, bill_to_email, bill_to_phone, issue_date, due_date, layout,
--           discount_paise, round_total, notes, lead_id, items: [{description, qty, unit_price_paise, base_paise, percent}] }
create or replace function public.save_invoice(p_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id; v_inv public.invoices; v_year int; v_num int; v_prefix text; v_item jsonb; v_pos int := 0;
  v_issue date := (p_data ->> 'issue_date')::date;
  v_layout text := coalesce(nullif(p_data ->> 'layout', ''), 'standard');
begin
  if not public.has_permission('invoices.manage') then
    raise exception 'You do not have permission to create invoices.' using errcode = '42501';
  end if;
  if v_issue is null then raise exception 'Choose the issue date.' using errcode = '22023'; end if;
  if v_layout not in ('standard', 'commission') then raise exception 'Unknown invoice layout.' using errcode = '22023'; end if;
  if jsonb_typeof(p_data -> 'items') <> 'array' or jsonb_array_length(p_data -> 'items') = 0 then
    raise exception 'Add at least one line item.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_data -> 'items') > 40 then raise exception 'An invoice can have up to 40 lines.' using errcode = '22023'; end if;

  if v_id is null then
    v_year := extract(year from v_issue)::int;
    select invoice_prefix into v_prefix from public.business_profile limit 1;
    insert into public.invoice_counters (year, last_number) values (v_year, 1)
      on conflict (year) do update set last_number = public.invoice_counters.last_number + 1 returning last_number into v_num;
    insert into public.invoices (number, issue_date, bill_to_name, layout)
    values (coalesce(v_prefix, 'GT') || '-' || v_year || '-' || lpad(v_num::text, 3, '0'), v_issue, trim(p_data ->> 'bill_to_name'), v_layout)
    returning id into v_id;
    perform public.log_audit('invoice.created', 'invoice', v_id, jsonb_build_object('name', p_data ->> 'bill_to_name'));
  else
    select * into v_inv from public.invoices where id = v_id for update;
    if v_inv.id is null then raise exception 'Invoice not found.' using errcode = '22023'; end if;
    if v_inv.status = 'void' then raise exception 'A void invoice cannot be edited.' using errcode = '22023'; end if;
    if exists (select 1 from public.invoice_payments where invoice_id = v_id and voided_at is null) then
      raise exception 'This invoice has payments recorded. Void the payments first, or create a new invoice.' using errcode = '22023';
    end if;
  end if;

  update public.invoices set
    issue_date = v_issue, due_date = nullif(p_data ->> 'due_date', '')::date, layout = v_layout,
    bill_to_name = trim(p_data ->> 'bill_to_name'), bill_to_subtitle = nullif(trim(p_data ->> 'bill_to_subtitle'), ''),
    bill_to_address = nullif(trim(p_data ->> 'bill_to_address'), ''), bill_to_email = nullif(trim(p_data ->> 'bill_to_email'), ''),
    bill_to_phone = nullif(trim(p_data ->> 'bill_to_phone'), ''), lead_id = nullif(p_data ->> 'lead_id', '')::uuid,
    discount_paise = coalesce((p_data ->> 'discount_paise')::bigint, 0), round_total = coalesce((p_data ->> 'round_total')::boolean, false),
    notes = nullif(trim(p_data ->> 'notes'), '')
  where id = v_id;

  delete from public.invoice_items where invoice_id = v_id;
  for v_item in select * from jsonb_array_elements(p_data -> 'items') loop
    insert into public.invoice_items (invoice_id, position, description, qty, unit_price_paise, base_paise, percent)
    values (v_id, v_pos, trim(v_item ->> 'description'), coalesce((v_item ->> 'qty')::numeric, 1),
            coalesce((v_item ->> 'unit_price_paise')::bigint, 0), nullif(v_item ->> 'base_paise', '')::bigint, nullif(v_item ->> 'percent', '')::numeric);
    v_pos := v_pos + 1;
  end loop;
  perform public._recalc_invoice(v_id);
  if p_id is not null then perform public.log_audit('invoice.edited', 'invoice', v_id, '{}'::jsonb); end if;
  return v_id;
end $$;

create or replace function public.mark_invoice_sent(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('invoices.manage') then raise exception 'You do not have permission to send invoices.' using errcode = '42501'; end if;
  update public.invoices set status = 'sent', sent_at = coalesce(sent_at, now()) where id = p_id and status = 'draft';
  if not found then raise exception 'Only a draft invoice can be marked as sent.' using errcode = '22023'; end if;
  perform public.log_audit('invoice.sent', 'invoice', p_id, '{}'::jsonb);
end $$;

create or replace function public.void_invoice(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.invoices;
begin
  if not public.has_permission('invoices.manage') then raise exception 'You do not have permission to void invoices.' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Please give a reason.' using errcode = '22023'; end if;
  select * into v from public.invoices where id = p_id for update;
  if v.id is null then raise exception 'Invoice not found.' using errcode = '22023'; end if;
  if v.status = 'void' then return; end if;
  if v.paid_paise > 0 then raise exception 'This invoice has payments. Void the payments first.' using errcode = '22023'; end if;
  update public.invoices set status = 'void', void_reason = trim(p_reason), voided_at = now(), voided_by = auth.uid() where id = p_id;
  perform public.log_audit('invoice.voided', 'invoice', p_id, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.record_invoice_payment(
  p_invoice_id uuid, p_amount_paise bigint, p_paid_on date, p_method text default 'upi', p_reference text default null, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_id uuid;
begin
  if not public.has_permission('invoices.manage') then raise exception 'You do not have permission to record payments.' using errcode = '42501'; end if;
  select * into v from public.invoices where id = p_invoice_id for update;
  if v.id is null then raise exception 'Invoice not found.' using errcode = '22023'; end if;
  if v.status <> 'sent' then raise exception 'Mark the invoice as sent before recording a payment.' using errcode = '22023'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  if p_amount_paise > v.total_paise - v.paid_paise then raise exception 'That is more than the amount still due.' using errcode = '22023'; end if;
  if p_paid_on > (now() at time zone 'Asia/Kolkata')::date then raise exception 'The payment date cannot be in the future.' using errcode = '22023'; end if;
  insert into public.invoice_payments (invoice_id, amount_paise, paid_on, method, reference, note)
  values (p_invoice_id, p_amount_paise, p_paid_on, p_method, nullif(trim(p_reference), ''), nullif(trim(p_note), '')) returning id into v_id;
  perform public._recalc_invoice(p_invoice_id);
  perform public.log_audit('invoice.payment_recorded', 'invoice', p_invoice_id, jsonb_build_object('amount_paise', p_amount_paise, 'method', p_method));
  return v_id;
end $$;

create or replace function public.void_invoice_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inv uuid;
begin
  if not public.has_permission('invoices.manage') then raise exception 'You do not have permission to change payments.' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Please give a reason.' using errcode = '22023'; end if;
  update public.invoice_payments set voided_at = now(), void_reason = trim(p_reason) where id = p_payment_id and voided_at is null returning invoice_id into v_inv;
  if v_inv is null then raise exception 'Payment not found or already voided.' using errcode = '22023'; end if;
  perform public._recalc_invoice(v_inv);
  perform public.log_audit('invoice.payment_voided', 'invoice', v_inv, jsonb_build_object('reason', p_reason));
end $$;

-- Totals for the Invoices page. "Outstanding" = sent invoices not fully paid. Dates use India time.
create or replace function public.invoice_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.has_permission('invoices.manage') then raise exception 'You do not have access to invoices.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'billed_paise',      coalesce(sum(total_paise) filter (where status = 'sent'), 0),
    'collected_paise',   coalesce(sum(paid_paise) filter (where status = 'sent'), 0),
    'outstanding_paise', coalesce(sum(total_paise - paid_paise) filter (where status = 'sent'), 0),
    'overdue_paise',     coalesce(sum(total_paise - paid_paise) filter (where status = 'sent' and due_date < v_today and total_paise > paid_paise), 0),
    'overdue_count',     count(*) filter (where status = 'sent' and due_date < v_today and total_paise > paid_paise),
    'draft_count',       count(*) filter (where status = 'draft'),
    'paid_count',        count(*) filter (where status = 'sent' and total_paise > 0 and paid_paise >= total_paise)
  ) into v from public.invoices;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Motivation wall
-- ---------------------------------------------------------------------
create table public.motivation_images (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  caption text check (caption is null or length(caption) <= 140),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create or replace function public.add_motivation_image(p_path text, p_caption text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_permission('motivation.manage') then raise exception 'You do not have permission to add pictures.' using errcode = '42501'; end if;
  if p_path is null or p_path !~ '^wall/[A-Za-z0-9._-]{1,120}$' then raise exception 'Invalid picture path.' using errcode = '22023'; end if;
  insert into public.motivation_images (storage_path, caption) values (p_path, nullif(trim(p_caption), '')) returning id into v_id;
  return v_id;
end $$;

create or replace function public.archive_motivation_image(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('motivation.manage') then raise exception 'You do not have permission to remove pictures.' using errcode = '42501'; end if;
  update public.motivation_images set archived_at = now() where id = p_id and archived_at is null;
  if not found then raise exception 'Picture not found.' using errcode = '22023'; end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('motivation', 'motivation', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy motivation_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'motivation' and public.has_permission('motivation.manage'));
create policy motivation_delete on storage.objects for delete to authenticated
  using (bucket_id = 'motivation' and public.has_permission('motivation.manage'));

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.business_profile enable row level security;
alter table public.invoice_counters enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.motivation_images enable row level security;
revoke all on public.business_profile, public.invoice_counters, public.invoices, public.invoice_items, public.invoice_payments, public.motivation_images from anon;
revoke insert, update, delete, truncate on public.business_profile, public.invoice_counters, public.invoices, public.invoice_items,
  public.invoice_payments, public.motivation_images from authenticated;

create policy business_profile_read on public.business_profile for select to authenticated using (public.has_permission('invoices.manage'));
create policy invoices_read on public.invoices for select to authenticated using (public.has_permission('invoices.manage'));
create policy invoice_items_read on public.invoice_items for select to authenticated using (public.has_permission('invoices.manage'));
create policy invoice_payments_read on public.invoice_payments for select to authenticated using (public.has_permission('invoices.manage'));
create policy motivation_read on public.motivation_images for select to authenticated using (public.is_active_user() and archived_at is null);

revoke execute on function public.save_business_profile(text, text, text, text, text, text, text, text, boolean, text, text) from public, anon;
revoke execute on function public.save_invoice(uuid, jsonb) from public, anon;
revoke execute on function public.mark_invoice_sent(uuid) from public, anon;
revoke execute on function public.void_invoice(uuid, text) from public, anon;
revoke execute on function public.record_invoice_payment(uuid, bigint, date, text, text, text) from public, anon;
revoke execute on function public.void_invoice_payment(uuid, text) from public, anon;
revoke execute on function public.invoice_summary() from public, anon;
revoke execute on function public.add_motivation_image(text, text) from public, anon;
revoke execute on function public.archive_motivation_image(uuid) from public, anon;
