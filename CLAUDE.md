# Gari Tech HQ — agent notes

Internal agency OS + CRM for Gari Tech. React/TS/Vite/Tailwind SPA on Supabase (Postgres + RLS), hosted on Vercel.
Source of truth for scope: `docs/PRD.md`. Current state and next task: `DEVELOPMENT_PROGRESS.md` — read it first.

## Rules
- Security lives in the database. Every table has RLS; workflow state changes (approvals, reviews, assignment,
  call logging, status/role changes) go through `SECURITY DEFINER` RPCs that check `has_permission()`. UI checks are cosmetic.
- Never add a service-role key, Gemini key or OAuth secret to frontend code or `VITE_*` vars.
- Schema changes = new file in `supabase/migrations/` (never edit an applied migration once deployed). Update
  `src/types/db.ts`, `docs/DATABASE.md`, and add tests in `tests/db/`.
- Money in integer paise. Timestamps in UTC; day boundaries in Asia/Kolkata via `src/lib/dates.ts`.
- No fake modules, no mock data in production paths. Test fixtures stay under `tests/`.
- Keep metric definitions honest (attempts ≠ unique leads ≠ connected ≠ conversions). See DATABASE.md.

## Lead files (standing practice)
When the user shares lead files in chat, run `scripts/leads-to-sql.py` (see `docs/LEADS.md`) and send back ONE `leads_sync.sql` (+ `leads_master.csv`, `excluded.csv`). Never delete leads/calls; keep categories clean; lead data stays out of git (`data/`).

## Commands
- `npm run check` — typecheck, lint, unit tests, build
- `npm run db:local` then `npm run test:db` — RLS/workflow tests against local Postgres 16 (uses `tests/db/supabase-shim.sql`)
- `npm run test:ui` — headless render smoke test (see header of `tests/ui/smoke.cjs`)

## Layout
`src/features/<area>/` (api.ts = queries/mutations, *Page.tsx = screens) · `src/components/ui` primitives ·
`src/lib` helpers · `supabase/migrations` · `tests/db` · `docs/`.
After a milestone: update `DEVELOPMENT_PROGRESS.md` and `CHANGELOG.md`, then commit.
