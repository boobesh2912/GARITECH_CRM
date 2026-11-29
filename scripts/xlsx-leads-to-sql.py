#!/usr/bin/env python3
"""
Turns the Gari Tech lead-calling workbook (tabs 'Ramya Leads' + 'Reserve Leads') into:
  <out>/leads_import.sql          paste into Supabase SQL Editor (idempotent: skips leads already in the CRM)
  <out>/leads_clean.csv           same leads as a tidy CSV (for the in-app importer)
  <out>/skipped_already_called.csv  leads that already have a call logged — NOT imported
Caller names are ignored on purpose; leads import unassigned (assign them later in the CRM).
Usage: python3 scripts/xlsx-leads-to-sql.py <workbook.xlsx> <out-dir>
"""
import csv, os, re, sys
import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

INDUSTRY = {
    'Psychology & Counselling': 'Psychologist / Counsellor',
    'Nutrition & Diet': 'Nutritionist',
    'Coaching': 'Coach',
    'Fitness': 'Fitness / Gym / Trainer',
    'Yoga & Wellness': 'Yoga & Wellness',
}
NEW_INDUSTRIES = [('Fitness / Gym / Trainer', 80), ('Yoga & Wellness', 90)]
PRIORITY = {'P1': 1, 'P2': 2, 'P3': 3}

wb = openpyxl.load_workbook(SRC, data_only=True)

def read(tab):
    ws = wb[tab]
    head = [c for c in next(ws.iter_rows(min_row=1, max_row=1, values_only=True))]
    return [dict(zip(head, r)) for r in ws.iter_rows(min_row=2, values_only=True) if any(v not in (None, '') for v in r)]

def digits(p): return re.sub(r'\D', '', str(p or ''))[-10:]
def clean(v):
    v = ('' if v is None else str(v)).strip()
    return v or None

leads, called, seen_phone, seen_place = [], [], set(), set()
for tab in ('Ramya Leads', 'Reserve Leads'):
    for r in read(tab):
        already = (r.get('Call Status') or 'Not Called') != 'Not Called' or (r.get('Attempts') or 0) > 0
        if already:
            called.append({'tab': tab, 'lead_id': r['Lead ID'], 'business': r['Business Name'], 'phone': r['Phone'],
                           'status': r['Call Status'], 'last_call': r.get('Last Call Date')})
            continue
        ph, pid = digits(r['Phone']), r.get('Place ID')
        if (ph and ph in seen_phone) or (pid and pid in seen_place):
            continue
        seen_phone.add(ph); seen_place.add(pid)
        web = clean(r.get('Website')) or ''
        website = instagram = other = None
        no_site = web.upper().startswith('NO WEBSITE')
        if no_site:
            m = re.search(r'https?://\S+', web)
            if m:
                u = m.group(0)
                if 'instagram.com' in u: instagram = u
                else: other = u
        elif web:
            website = web
        notes = [f"Google: {r['Google Category']}" if r.get('Google Category') else None,
                 'No website (pitch angle)' if no_site else None,
                 'Landline' if r.get('Phone Type') == 'Landline' else None]
        pr = PRIORITY.get(str(r.get('Priority', ''))[:2])
        leads.append({
            'business_name': clean(r['Business Name']), 'contact_person': clean(r.get('Contact Person')), 'phone': clean(r['Phone']),
            'website': website, 'instagram_url': instagram, 'other_links': other, 'city': 'Chennai', 'service_area': clean(r.get('Area')),
            'industry': INDUSTRY.get(r.get('Segment')), 'notes': ' · '.join(n for n in notes if n) or None,
            'call_priority': pr, 'call_order': r.get('Call Order (1 = first)'), 'rating': r.get('Rating'),
            'review_count': int(r['Reviews']) if r.get('Reviews') is not None else None,
            'maps_url': f"https://www.google.com/maps/place/?q=place_id:{pid}" if pid else None, 'place_id': pid, 'external_id': r['Lead ID'],
        })

def q(v):
    if v is None: return 'null'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"

COLS = ['business_name', 'contact_person', 'phone', 'website', 'instagram_url', 'other_links', 'city', 'service_area', 'industry',
        'notes', 'call_priority', 'call_order', 'rating', 'review_count', 'maps_url', 'place_id', 'external_id']
values = ',\n  '.join('(' + ', '.join(q(l[c]) for c in COLS) + ')' for l in leads)
total = len(leads) + len(called)
sql = f"""-- Gari Tech HQ: import {len(leads)} leads from GariTech_Leads.xlsx
-- Skipped on purpose: {len(called)} leads that were already called. Caller names ignored; leads import UNASSIGNED.
-- Safe to run twice: leads whose Google Place ID or phone already exist are skipped.
-- Run in Supabase -> SQL Editor. You must have created your founder account first.
begin;

do $$ begin
  if not exists (select 1 from public.profiles p join public.roles r on r.id = p.role_id where r.is_founder and p.status = 'active') then
    raise exception 'Create your founder account first (see DEPLOY_STEP_BY_STEP.md, step D).';
  end if;
end $$;

insert into public.lookup_values (kind, label, sort_order) values
  {', '.join(f"('industry', {q(n)}, {o})" for n, o in NEW_INDUSTRIES)}
on conflict (kind, label) do nothing;
insert into public.lookup_values (kind, label, sort_order) values ('lead_source', 'Google Maps', 10) on conflict (kind, label) do nothing;

create temp table _v (
  business_name text, contact_person text, phone text, website text, instagram_url text, other_links text, city text,
  service_area text, industry text, notes text, call_priority smallint, call_order smallint, rating numeric, review_count int,
  maps_url text, place_id text, external_id text
) on commit drop;
insert into _v values
  {values};

create temp table _ctx on commit drop as
  select (select p.id from public.profiles p join public.roles r on r.id = p.role_id where r.is_founder and p.status = 'active' limit 1) as founder_id,
         gen_random_uuid() as batch_id;

insert into public.lead_import_batches (id, file_name, total_rows, created_by)
  select batch_id, 'GariTech_Leads.xlsx (Ramya + Reserve tabs)', {total}, founder_id from _ctx;

insert into public.leads (business_name, contact_person, phone, website, instagram_url, other_links, city, service_area,
    industry_id, source_id, stage_key, interest_level, notes, owner_id, created_by, import_batch_id,
    call_priority, call_order, rating, review_count, maps_url, place_id, external_id)
select v.business_name, v.contact_person, v.phone, v.website, v.instagram_url, v.other_links, v.city, v.service_area,
       (select id from public.lookup_values where kind = 'industry' and label = v.industry),
       (select id from public.lookup_values where kind = 'lead_source' and label = 'Google Maps'),
       'ready_to_call', 'unknown', v.notes, null, c.founder_id, c.batch_id,
       v.call_priority, v.call_order, v.rating, v.review_count, v.maps_url, v.place_id, v.external_id
from _v v cross join _ctx c
where not exists (select 1 from public.leads l where l.place_id = v.place_id
                  or (public.normalize_phone(v.phone) is not null and l.phone_normalized = public.normalize_phone(v.phone)));

update public.lead_import_batches b
   set imported_rows = (select count(*) from public.leads where import_batch_id = b.id),
       skipped_rows = b.total_rows - (select count(*) from public.leads where import_batch_id = b.id)
 where b.id = (select batch_id from _ctx);

delete from public.lead_import_batches where id = (select batch_id from _ctx) and imported_rows = 0;  -- re-run: nothing new, drop the empty batch

commit;

-- Result: how many are in now
select count(*) as leads_in_crm_from_this_file from public.leads where external_id is not null;
"""
open(os.path.join(OUT, 'leads_import.sql'), 'w').write(sql)

with open(os.path.join(OUT, 'leads_clean.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['Business', 'Contact person', 'Phone', 'Website', 'Instagram', 'City', 'Area', 'Industry', 'Source', 'Priority', 'Call order', 'Rating', 'Reviews', 'Google Maps', 'Notes', 'Sheet ID'])
    for l in leads:
        w.writerow([l['business_name'], l['contact_person'], l['phone'], l['website'], l['instagram_url'], l['city'], l['service_area'], l['industry'],
                    'Google Maps', {1: 'Hot', 2: 'Warm', 3: 'Normal'}.get(l['call_priority']), l['call_order'], l['rating'], l['review_count'], l['maps_url'], l['notes'], l['external_id']])
with open(os.path.join(OUT, 'skipped_already_called.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['tab', 'lead_id', 'business', 'phone', 'status', 'last_call']); w.writeheader(); w.writerows(called)

from collections import Counter
print(f"to import: {len(leads)} | skipped (already called): {len(called)}")
print('priority', dict(Counter(l['call_priority'] for l in leads)))
print('industry', dict(Counter(l['industry'] for l in leads)))
print('no-website', sum(1 for l in leads if l['notes'] and 'No website' in l['notes']), '| with website', sum(1 for l in leads if l['website']))
print('skipped:', [c['lead_id'] for c in called])
