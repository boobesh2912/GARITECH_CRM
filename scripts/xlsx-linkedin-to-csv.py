#!/usr/bin/env python3
"""
Cleans the 'LinkedIn' tab (an outreach log: one row per action) into one row per PERSON for the CRM's importer.
  - skips batch/section header rows; merges repeat rows for the same name; keeps the full history in Notes
  - works out the furthest stage reached (Found → Request sent → Connected → Messaged → Replied → Interested → Call booked;
    "Not a fit" → Lost; "not now"/Closed → Nurture)
Usage: python3 scripts/xlsx-linkedin-to-csv.py <workbook.xlsx> <out.csv>
"""
import csv, datetime, re, sys
import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(SRC, data_only=True)
ws = wb['LinkedIn']
head = [c for c in next(ws.iter_rows(min_row=1, max_row=1, values_only=True))]
rows = [dict(zip(head, r)) for r in ws.iter_rows(min_row=2, values_only=True) if any(v not in (None, '') for v in r)]

def to_date(v):
    if isinstance(v, datetime.datetime): return v.date()
    if isinstance(v, (int, float)): return (datetime.datetime(1899, 12, 30) + datetime.timedelta(days=float(v))).date()
    return None

def key(n): return re.sub(r'[^a-z0-9]', '', (n or '').lower())
RANK = {'li_found': 1, 'li_request_sent': 4, 'li_connected': 5, 'li_messaged': 6, 'li_replied': 7, 'interested': 8, 'meeting_booked': 9}
LABEL = {'li_found': 'Found on LinkedIn', 'li_request_sent': 'Request sent', 'li_connected': 'Connected', 'li_messaged': 'Messaged',
         'li_replied': 'Replied', 'interested': 'Interested', 'meeting_booked': 'Meeting Booked', 'nurture': 'Nurture / Follow Later', 'lost': 'Lost'}

def row_stage(r):
    st, ac, ty = (r.get('Status') or ''), (r.get('Action') or ''), (r.get('Type') or '')
    t = f"{st} {ac} {ty}".lower()
    if 'not a fit' in t: return 'lost'
    if ty.lower() == 'call' or 'call set' in t or 'call was set' in t: return 'meeting_booked'
    if 'replied: interested' in t or st.lower().startswith('warm') : return 'interested'
    if st.lower().startswith(('replied', 'she replied', 'chatting')) or ty.lower() == 'reply': return 'li_replied'
    if 'accepted' in t and ('dm sent' in t or 'intro message' in t): return 'li_messaged'
    if 'accepted' in t: return 'li_connected'
    if re.search(r'\bdm\b|message|nudge|reminder|pdf sent|inmail', t): return 'li_messaged'
    if 'request' in t or ty.lower() in ('connect', 'connection request'): return 'li_request_sent'
    return 'li_found'

people = {}
for r in rows:
    name = (r.get('Name') or '').strip()
    others = [v for k, v in r.items() if k != 'Name' and v not in (None, '')]
    if not name or not others: continue                      # "BATCH 2", "COMMENTS (20 Oct)…" section rows
    people.setdefault(key(name), []).append(r)

out, counts = [], {}
for k, rs in people.items():
    rs.sort(key=lambda r: to_date(r.get('Date')) or datetime.date(2000, 1, 1))
    stages = [row_stage(r) for r in rs]
    if 'lost' in stages: stage = 'lost'
    else:
        stage = max((s for s in stages if s in RANK), key=lambda s: RANK[s], default='li_found')
        blob = ' '.join(f"{r.get('Status') or ''} {r.get('Next step') or ''}" for r in rs).lower()
        if ('not now' in blob or re.search(r'\bclosed\b', blob)) and RANK[stage] < 8: stage = 'nurture'
    hist = []
    for r in rs:
        d = to_date(r.get('Date')); bits = [r.get('Action'), f"[{r['Status']}]" if r.get('Status') else None]
        hist.append(f"{d.strftime('%d %b') if d else '—'}: " + ' '.join(b for b in bits if b))
    extra = [str(r['Notes']).strip() for r in rs if r.get('Notes')]
    nxt = next((str(r['Next step']) for r in reversed(rs) if r.get('Next step')), None)
    last = rs[-1]
    notes = ' | '.join(filter(None, ['History — ' + ' → '.join(hist), ('Notes: ' + ' / '.join(extra)) if extra else None, f'Next step: {nxt}' if nxt else None]))
    headline = next((str(r['What they do']).strip() for r in rs if r.get('What they do')), '')
    types = sorted({str(r['Type']) for r in rs if r.get('Type')})
    pr = {'meeting_booked': 'Hot', 'interested': 'Hot', 'li_replied': 'Warm'}.get(stage, '')
    out.append({'Name': rs[0]['Name'].strip(), 'Headline': headline, 'Source': 'LinkedIn', 'Stage': LABEL[stage], 'Priority': pr, 'Notes': notes[:9500]})
    counts[stage] = counts.get(stage, 0) + 1

ORDER = ['Meeting Booked', 'Interested', 'Replied', 'Messaged', 'Connected', 'Request sent', 'Found on LinkedIn', 'Nurture / Follow Later', 'Lost']
out.sort(key=lambda o: (ORDER.index(o['Stage']), o['Name']))
with open(OUT, 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['Name', 'Headline', 'Source', 'Stage', 'Priority', 'Notes']); w.writeheader(); w.writerows(out)
print(f"{len(rows)} log rows → {len(out)} people")
for s, c in sorted(counts.items(), key=lambda x: -x[1]): print(f"  {LABEL[s]:<24}{c}")
