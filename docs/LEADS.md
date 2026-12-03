# Lead files — how new lead lists get into the CRM (standing practice)

**Rule:** whenever a lead file (xlsx / csv) is shared in chat, Claude runs `scripts/leads-to-sql.py` and hands back **one** re-runnable
`leads_sync.sql`. The founder pastes it into Supabase once. Nothing is typed by hand, nothing is imported twice.

```bash
python3 scripts/leads-to-sql.py data/sync <file1> [<file2> …]
```
Outputs (in `data/sync/`, git-ignored — lead data is not committed):
- `leads_sync.sql` — the file to paste in Supabase → SQL Editor (after `setup_latest.sql` says UP TO DATE).
- `leads_master.csv` — the cleaned list (also works with the in-app importer).
- `excluded.csv` — rows left out on purpose (matrimony, government bodies…) so they can be reviewed.

## What the sync does (and never does)
- **Never deletes** leads, calls or follow-ups. Re-running is safe.
- Merges duplicates by phone number / Google place id.
- Gives every lead **one clean category** (the lookup list *Industry*): Dietitian & Nutrition · Dermatology & Skin · Dental · Physiotherapy & Rehab ·
  Fertility & IVF · Psychology & Counselling · Ayurveda & Alternative Medicine · Fitness & Gyms · Yoga & Wellness · Coaches & Mentors ·
  Tuition & Coaching Centres · Accounting & CA · Legal · Boutique & Fashion · Hospitals & Multi-speciality. Google's own category beats the search segment.
- Existing leads: category fixed, junk websites ("NO WEBSITE") removed, missing Google details filled in; priority/call order refreshed **only for leads nobody has called**.
- Exact duplicate leads that were never worked are archived (hidden, not deleted).
- Old category names are switched off once no lead uses them.
- Calling order = priority (Hot first), then best rating / most reviews, per category (1–99).

## Adding a new category
Add it to `CATEGORIES` (+ a `SEGMENT` or `GOOGLE_RULES` line) in `scripts/leads-to-sql.py`, re-run, re-paste.
