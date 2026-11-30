# Deployment

> **New to this? Use [START_HERE.md](START_HERE.md)** — click-by-click, no CLI. The ONE paste-ready SQL file is `supabase/setup_latest.sql`: idempotent, skips what's already applied, ends with a version check. Regenerate with `bash scripts/build-setup-sql.sh` after adding a migration (and add a check line to `supabase/migration_checks.tsv`; bump `EXPECTED_SCHEMA_VERSION` in `src/lib/schema.ts`).

Target cost: ₹0 (Supabase free tier + Vercel Hobby). Free-tier limits change; check usage monthly.

## 1. Supabase project
1. Create a project (region: Mumbai `ap-south-1` is closest to Chennai).
2. Apply migrations, either:
   - **CLI:** `npx supabase login && npx supabase link --project-ref <ref> && npx supabase db push`, or
   - **SQL editor:** run each file in `supabase/migrations/` in filename order.
3. Auth → Providers: keep **Email** enabled; disable providers you don't use. Auth → Settings: enable email
   confirmation, set minimum password length ≥ 8, enable leaked password protection if available.
4. Auth → URL configuration: Site URL = your Vercel URL; add `https://<domain>/login` and `https://<domain>/reset-password`
   to redirect URLs.
5. Storage buckets are created by migration `…0005`. Confirm `avatars`, `task-files`, `employee-docs` exist.
6. Bootstrap the founder (SQL editor):
   ```sql
   select * from public.create_founder_invitation('founder@yourdomain.com');
   ```
   Open `/register`, enter the returned code, sign up with that email. The founder is active immediately.
7. Optional — schedule recurring tasks daily (Database → Extensions → enable `pg_cron`):
   ```sql
   select cron.schedule('gthq-recurring', '35 0 * * *', $$select public.generate_recurring_tasks()$$);
   ```
   (Tasks are also generated idempotently whenever someone opens the Tasks page.)

## 2. Vercel
1. Import the GitHub repository. Framework preset: Vite (also set in `vercel.json`).
2. Environment variables (Production + Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. Deploy. `vercel.json` provides SPA rewrites and security headers.

## 3. Inviting the team
People → Invite → choose role (e.g. Sales intern), email, validity → share the code privately → they register →
People → “Waiting for approval” → Activate.

## 4. Importing the existing Google Sheet
Do **not** import uncleaned data straight into production. In Sheets: tidy column headers, remove obvious junk rows,
File → Download → CSV. Leads → Import: map columns, review duplicate warnings, import the 10-row sample first, check it,
then import the rest.

## 5. Backups & export
- Free tier has no point-in-time recovery. Weekly: `npx supabase db dump --data-only -f backup-YYYY-MM-DD.sql`
  (or `pg_dump` with the connection string) and store it privately (e.g. Google Drive).
- Ad-hoc: Leads and Call activity pages export CSV.
- Restore: create a new project, apply migrations, then `psql <conn> -f backup.sql`.

## Local database testing
`npm run db:local` starts a throwaway PostgreSQL 16 cluster in `.localdb/`, loads `tests/db/supabase-shim.sql`
(emulates Supabase roles/auth/storage — **never run against a real project**) and all migrations.
`npm run test:db` runs the RLS suite. CI does the same (`.github/workflows/ci.yml`).
