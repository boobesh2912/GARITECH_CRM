#!/usr/bin/env python3
"""
Lead file(s) -> ONE clean, categorised, re-runnable SQL file (+ a tidy CSV and a report).

Accepts any mix of:
  * the calling workbook  (.xlsx with tabs 'Ramya Leads' / 'Reserve Leads')
  * Google-Maps style CSVs with columns  Lead ID, Priority, Business Name, Segment, Google Category, Area, Phone, Website, ...
  * leads_clean.csv style CSVs (Business, Phone, Industry, ...)
Duplicates are merged by phone number / Google place. Every lead gets ONE clean category (see CATEGORY_RULES).

Output (in <out-dir>):
  leads_sync.sql      paste in Supabase SQL Editor. Re-runnable. NEVER deletes leads or call history:
                        - new leads are added; existing leads get the clean category / fixed website / missing Google info
                        - priority + call order are refreshed only for leads nobody has called yet
                        - exact duplicate leads that were never worked are archived (kept, just hidden)
  leads_master.csv    the cleaned list (also usable with the in-app importer)
  excluded.csv        rows left out on purpose (not a sales fit) so you can review them
Usage: python3 scripts/leads-to-sql.py <out-dir> <file> [<file> ...]
"""
import csv, os, re, sys
from collections import Counter

OUT, FILES = sys.argv[1], sys.argv[2:]
os.makedirs(OUT, exist_ok=True)

# ---- categories --------------------------------------------------------------------------------------------
CATEGORIES = [  # (label, sort)  — the ONLY industries leads from files can get
    ('Dietitian & Nutrition', 10), ('Dermatology & Skin', 20), ('Dental', 30), ('Physiotherapy & Rehab', 40),
    ('Fertility & IVF', 50), ('Psychology & Counselling', 60), ('Ayurveda & Alternative Medicine', 70),
    ('Fitness & Gyms', 80), ('Yoga & Wellness', 90), ('Coaches & Mentors', 100), ('Tuition & Coaching Centres', 110),
    ('Accounting & CA', 120), ('Legal', 130), ('Boutique & Fashion', 140), ('Hospitals & Multi-speciality', 150),
]
SEGMENT = {
    'dermatologist / skin clinic': 'Dermatology & Skin', 'dental clinic': 'Dental', 'psychologist / counsellor': 'Psychology & Counselling',
    'psychology & counselling': 'Psychology & Counselling', 'chartered accountant': 'Accounting & CA', 'lawyer / law firm': 'Legal',
    'coaching centre': 'Tuition & Coaching Centres', 'physiotherapist': 'Physiotherapy & Rehab', 'boutique': 'Boutique & Fashion',
    'ayurveda / wellness clinic': 'Ayurveda & Alternative Medicine', 'fertility / ivf clinic': 'Fertility & IVF',
    'dietitian / nutritionist': 'Dietitian & Nutrition', 'nutrition & diet': 'Dietitian & Nutrition', 'nutritionist': 'Dietitian & Nutrition',
    'fitness': 'Fitness & Gyms', 'fitness / gym / trainer': 'Fitness & Gyms', 'yoga & wellness': 'Yoga & Wellness',
    'coaching': 'Coaches & Mentors', 'coach': 'Coaches & Mentors',
}
# Google's own category refines/overrides the segment when it is clearer (checked in order)
GOOGLE_RULES = [
    (r'hair (transplant|replacement)|laser hair|skin|dermat|cosmetic|aesthetic', 'Dermatology & Skin'),
    (r'dietitian|nutritionist|weight loss|sports nutrition|diet', 'Dietitian & Nutrition'),
    (r'fertility|ivf|pregnancy', 'Fertility & IVF'),
    (r'dentist|dental|orthodont', 'Dental'),
    (r'physio|physical therap|occupational therap|speech path|rehab', 'Physiotherapy & Rehab'),
    (r'ayurved|siddha|alternative medicine|naturopath|homeo|unani', 'Ayurveda & Alternative Medicine'),
    (r'psycholog|psychiatr|counsel|therapist|mental health', 'Psychology & Counselling'),
    (r'yoga', 'Yoga & Wellness'), (r'gym|fitness|boxing|trainer', 'Fitness & Gyms'),
]
NOT_A_FIT = re.compile(r'matrimon|second marriage|nikah|past life|mental health authority|institute of chartered|lawyers association|flower shop', re.I)
PRIORITY = {'P1': 1, 'P2': 2, 'P3': 3, 'HO': 1, 'WA': 2, 'NO': 3}

def digits(p): return re.sub(r'\D', '', str(p or ''))[-10:]
def clean(v):
    v = ('' if v is None else str(v)).strip()
    return v or None
def num(v, cast=float):
    try: return cast(str(v).strip()) if str(v).strip() not in ('', 'None') else None
    except ValueError: return None

def category(segment, gcat, name):
    """Google's own category is the most truthful signal; the search segment is the fallback."""
    g = (gcat or '').lower()
    seg = SEGMENT.get((segment or '').strip().lower())
    for pat, cat in GOOGLE_RULES:
        if re.search(pat, g):
            if cat == 'Psychology & Counselling' and seg not in (None, cat):
                continue   # "counsel…" in a generic Google label shouldn't pull a clinic out of its own segment
            return cat
    if seg: return seg
    if re.search(r'hospital|medical (clinic|office)|general practitioner|doctor', g): return 'Hospitals & Multi-speciality'
    return None

def split_website(raw):
    web = clean(raw) or ''
    website = instagram = other = None
    m = re.search(r'https?://\S+', web)
    is_none = web.upper().startswith('NO WEBSITE') or web.upper() in ('N/A', 'NONE', '-')
    if m and 'instagram.com' in m.group(0): instagram = m.group(0)
    elif m and (is_none or re.search(r'facebook|youtube|linktr|wa\.me|google\.', m.group(0))): other = m.group(0)
    elif m: website = m.group(0)
    elif web and not is_none and re.match(r'^[a-z0-9-]+(\.[a-z0-9-]+)+(/\S*)?$', web, re.I): website = 'https://' + web
    return website, instagram, other, is_none

# ---- read ---------------------------------------------------------------------------------------------------
rows, called = [], []
def add(r):
    rows.append(r)

for f in FILES:
    if f.lower().endswith('.xlsx'):
        import openpyxl
        wb = openpyxl.load_workbook(f, data_only=True)
        for tab in ('Ramya Leads', 'Reserve Leads'):
            if tab not in wb.sheetnames: continue
            it = wb[tab].iter_rows(values_only=True)
            head = next(it)
            for vals in it:
                d = dict(zip(head, vals))
                if not d.get('Business Name'): continue
                if (d.get('Call Status') or 'Not Called') != 'Not Called' or (d.get('Attempts') or 0) > 0:
                    called.append(d); continue
                add({'src': os.path.basename(f), **{k: d.get(k) for k in d}})
    else:
        for d in csv.DictReader(open(f, encoding='utf-8-sig')):
            if 'Business Name' in d:
                add({'src': os.path.basename(f), **d})
            else:  # leads_clean.csv style
                add({'src': os.path.basename(f), 'Lead ID': d.get('Sheet ID'), 'Priority': {'Hot': 'P1', 'Warm': 'P2', 'Normal': 'P3'}.get(d.get('Priority'), ''),
                     'Business Name': d.get('Business'), 'Segment': d.get('Industry'), 'Google Category': '', 'Area': d.get('Area'), 'Phone': d.get('Phone'),
                     'Website': d.get('Website') or ('NO WEBSITE ' + d['Instagram'] if d.get('Instagram') else 'NO WEBSITE'), 'Rating': d.get('Rating'),
                     'Reviews': d.get('Reviews'), 'Google Maps': d.get('Google Maps'), 'Contact Person': d.get('Contact person'), 'Notes': d.get('Notes'),
                     'Call Order (1 = first)': d.get('Call order')})

# ---- normalise + de-duplicate ---------------------------------------------------------------------------------
leads, excluded, seen_phone, seen_place, dupes = [], [], {}, {}, 0
for r in rows:
    name = clean(r.get('Business Name'))
    if not name: continue
    ph = digits(r.get('Phone'))
    maps = clean(r.get('Google Maps'))
    pm = re.search(r'place_id:([\w-]+)', maps or '')
    pid = clean(r.get('Place ID')) or (pm.group(1) if pm else None)
    if NOT_A_FIT.search(name):
        excluded.append({'business': name, 'phone': r.get('Phone'), 'reason': 'not a sales fit (matrimony / government body / association)'}); continue
    if (ph and ph in seen_phone) or (pid and pid in seen_place):
        dupes += 1; continue
    if ph: seen_phone[ph] = True
    if pid: seen_place[pid] = True
    cat = category(r.get('Segment'), r.get('Google Category'), name)
    if not cat:
        excluded.append({'business': name, 'phone': r.get('Phone'), 'reason': f"no category (segment={r.get('Segment')!r}, google={r.get('Google Category')!r})"}); continue
    website, instagram, other, no_site = split_website(r.get('Website'))
    pr = PRIORITY.get(str(r.get('Priority') or '')[:2].upper())
    notes = [clean(r.get('Notes')), None]
    if re.search(r'apollo hospitals', name, re.I) and not pr == 1:
        pr = 3
    gnote = f"Google: {r['Google Category']}" if clean(r.get('Google Category')) else None
    note = ' · '.join(n for n in [gnote, 'No website (pitch angle)' if no_site else None, 'Landline' if r.get('Phone Type') == 'Landline' else None] if n) or clean(r.get('Notes'))
    leads.append({
        'business_name': name, 'contact_person': clean(r.get('Contact Person')), 'phone': clean(r.get('Phone')), 'website': website,
        'instagram_url': instagram, 'other_links': other, 'city': 'Chennai', 'service_area': clean(r.get('Area')), 'industry': cat, 'notes': note,
        'call_priority': pr, 'rating': num(r.get('Rating')), 'review_count': num(r.get('Reviews'), int),
        'maps_url': maps if pid else None, 'place_id': pid, 'external_id': clean(r.get('Lead ID')),
    })

# call order (1-99) inside each priority tier AND category: best rated / most reviewed first
from itertools import groupby
key = lambda l: (l['call_priority'] or 9, l['industry'])
for _, grp in groupby(sorted(leads, key=key), key=key):
    for i, l in enumerate(sorted(grp, key=lambda l: (-(l['rating'] or 0), -(l['review_count'] or 0), l['business_name'].lower())), 1):
        l['call_order'] = min(i, 99)

# ---- write ----------------------------------------------------------------------------------------------------------
COLS = ['business_name', 'contact_person', 'phone', 'website', 'instagram_url', 'other_links', 'city', 'service_area', 'industry',
        'notes', 'call_priority', 'call_order', 'rating', 'review_count', 'maps_url', 'place_id', 'external_id']
def q(v):
    if v is None: return 'null'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"
values = ',\n  '.join('(' + ', '.join(q(l[c]) for c in COLS) + ')' for l in leads)
cats = ', '.join(f"('industry', {q(n)}, {o})" for n, o in CATEGORIES)
labels = ', '.join(q(n) for n, _ in CATEGORIES)
sql = f"""-- Gari Tech HQ: sync {len(leads)} leads (clean categories). Re-runnable. Never deletes leads or call history.
-- Run in Supabase -> SQL Editor AFTER setup_latest.sql (it must say UP TO DATE).
begin;

do $$ begin
  if not exists (select 1 from public.profiles p join public.roles r on r.id = p.role_id where r.is_founder and p.status = 'active') then
    raise exception 'Create your founder account first.';
  end if;
  if public.schema_version() < 15 then raise exception 'Run the latest setup_latest.sql first (database version is too old).'; end if;
end $$;

insert into public.lookup_values (kind, label, sort_order) values {cats}
on conflict (kind, label) do update set sort_order = excluded.sort_order, is_active = true;
insert into public.lookup_values (kind, label, sort_order) values ('lead_source', 'Google Maps', 10) on conflict (kind, label) do nothing;

create temp table _v (
  business_name text, contact_person text, phone text, website text, instagram_url text, other_links text, city text,
  service_area text, industry text, notes text, call_priority smallint, call_order int, rating numeric, review_count int,
  maps_url text, place_id text, external_id text
) on commit drop;
insert into _v values
  {values};

create temp table _ctx on commit drop as
  select (select p.id from public.profiles p join public.roles r on r.id = p.role_id where r.is_founder and p.status = 'active' limit 1) as founder_id,
         gen_random_uuid() as batch_id;

-- 1) Hide exact duplicate leads nobody has worked (same phone number): keep the one with call history, else the oldest.
with ranked as (
  select l.id, row_number() over (partition by l.phone_normalized order by
           (exists (select 1 from public.call_activities c where c.lead_id = l.id)) desc,
           (l.last_contacted_at is not null) desc, (l.owner_id is not null) desc, l.created_at, l.id) as rn,
         (exists (select 1 from public.call_activities c where c.lead_id = l.id) or l.last_contacted_at is not null or l.owner_id is not null) as worked
  from public.leads l where l.channel = 'call' and l.archived_at is null and l.phone_normalized is not null)
update public.leads l set archived_at = now(), archived_by = (select founder_id from _ctx)
from ranked r where r.id = l.id and r.rn > 1 and not r.worked;

-- 2) Existing leads: clean category, drop junk websites, fill missing Google details; refresh priority only if never called.
update public.leads l set
    industry_id = (select id from public.lookup_values where kind = 'industry' and label = v.industry),
    service_area = coalesce(l.service_area, v.service_area),
    website = case when v.website is not null then v.website when public.normalize_domain(l.website) is null then null else l.website end,
    instagram_url = coalesce(l.instagram_url, v.instagram_url),
    other_links = coalesce(l.other_links, v.other_links),
    rating = coalesce(l.rating, v.rating), review_count = coalesce(l.review_count, v.review_count),
    maps_url = coalesce(l.maps_url, v.maps_url), place_id = coalesce(l.place_id, v.place_id), external_id = coalesce(l.external_id, v.external_id),
    call_priority = case when l.last_contacted_at is null then coalesce(v.call_priority, l.call_priority) else l.call_priority end,
    call_order = case when l.last_contacted_at is null then v.call_order else l.call_order end
from _v v
where l.channel = 'call' and l.archived_at is null
  and ((public.normalize_phone(v.phone) is not null and l.phone_normalized = public.normalize_phone(v.phone))
       or (v.place_id is not null and l.place_id = v.place_id));

-- 3) New leads
insert into public.lead_import_batches (id, file_name, total_rows, created_by)
  select batch_id, 'leads_sync ({len(leads)} leads)', {len(leads)}, founder_id from _ctx;

insert into public.leads (business_name, contact_person, phone, website, instagram_url, other_links, city, service_area,
    industry_id, source_id, stage_key, interest_level, notes, owner_id, created_by, import_batch_id,
    call_priority, call_order, rating, review_count, maps_url, place_id, external_id)
select v.business_name, v.contact_person, v.phone, v.website, v.instagram_url, v.other_links, v.city, v.service_area,
       (select id from public.lookup_values where kind = 'industry' and label = v.industry),
       (select id from public.lookup_values where kind = 'lead_source' and label = 'Google Maps'),
       'ready_to_call', 'unknown', v.notes, null, c.founder_id, c.batch_id,
       v.call_priority, v.call_order, v.rating, v.review_count, v.maps_url, v.place_id, v.external_id
from _v v cross join _ctx c
where not exists (select 1 from public.leads l where l.archived_at is null and l.channel = 'call'
                  and ((public.normalize_phone(v.phone) is not null and l.phone_normalized = public.normalize_phone(v.phone))
                       or (v.place_id is not null and l.place_id = v.place_id)));

update public.lead_import_batches b
   set imported_rows = (select count(*) from public.leads where import_batch_id = b.id),
       skipped_rows = b.total_rows - (select count(*) from public.leads where import_batch_id = b.id)
 where b.id = (select batch_id from _ctx);
delete from public.lead_import_batches where id = (select batch_id from _ctx) and imported_rows = 0;

-- 4) Retire the old, replaced category names (only when no lead uses them any more)
update public.lookup_values lv set is_active = false
where lv.kind = 'industry' and lv.label in ('Fitness / Gym / Trainer', 'Nutritionist', 'Coach', 'Psychologist / Counsellor', 'Doctor / Healthcare practitioner', 'Clinic')
  and not exists (select 1 from public.leads l where l.industry_id = lv.id);

commit;

-- Result: your calling leads by category
select coalesce(lv.label, '(no category)') as category, count(*) as leads
from public.leads l left join public.lookup_values lv on lv.id = l.industry_id
where l.channel = 'call' and l.archived_at is null group by 1 order by 2 desc;
"""
open(os.path.join(OUT, 'leads_sync.sql'), 'w').write(sql)
with open(os.path.join(OUT, 'leads_master.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['Business', 'Contact person', 'Phone', 'Website', 'Instagram', 'City', 'Area', 'Industry', 'Source', 'Priority', 'Call order', 'Rating', 'Reviews', 'Google Maps', 'Notes', 'Sheet ID'])
    for l in leads:
        w.writerow([l['business_name'], l['contact_person'] or '', l['phone'] or '', l['website'] or '', l['instagram_url'] or '', l['city'], l['service_area'] or '', l['industry'], 'Google Maps',
                    {1: 'Hot', 2: 'Warm', 3: 'Normal'}.get(l['call_priority'], ''), l['call_order'], l['rating'] if l['rating'] is not None else '', l['review_count'] if l['review_count'] is not None else '', l['maps_url'] or '', l['notes'] or '', l['external_id'] or ''])
with open(os.path.join(OUT, 'excluded.csv'), 'w', newline='') as fh:
    w = csv.DictWriter(fh, ['business', 'phone', 'reason']); w.writeheader(); w.writerows(excluded)
print(f"{len(leads)} leads ready · {dupes} duplicates merged · {len(excluded)} excluded · {len(called)} already-called rows skipped")
for k, v in Counter(l['industry'] for l in leads).most_common(): print(f"  {v:4d}  {k}")
print('  priorities:', dict(Counter(l['call_priority'] for l in leads)))
