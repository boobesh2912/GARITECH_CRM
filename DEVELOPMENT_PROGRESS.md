# Development progress

_Last updated: 2026-11-26 (session 1)._

## Status by release
### Release 1 — Sales & team foundation (MVP): **built, not yet deployed**
| Area | State |
| --- | --- |
| Auth, invitation-only registration, founder bootstrap, pending approval | Done (DB tested) |
| Roles & permissions (DB-enforced), role permission editor | Done |
| Employee directory, profiles, picture upload, status/role management | Done |
| Private employee data: employment details, dated stipend history, documents | Done |
| Leads: list (search, filters, pagination), detail, create/edit, archive | Done |
| Duplicate warnings (phone/email/domain/name+city), decision recorded | Done |
| Lead assignment history, claim unowned leads, follow-up transfer | Done |
| Call logging (15 outcomes, rejection reasons, stage change, follow-up, idempotent) | Done |
| Follow-up queue (overdue/today/upcoming/history; done/reschedule/cancel) | Done |
| Founder dashboard (date ranges, team/me, click-through), call activity log | Done |
| Tasks: create, proposal → founder approval, progress, submit, review, revisions, comments, files, recurring | Done |
| Employee performance report | Done |
| CSV import (mapping, validation, duplicate review, sample-first) & export | Done |
| In-app notifications, audit log, settings lists | Done |
| PWA manifest + static-asset service worker | Done (placeholder icon) |

### Not started (no UI or stubs exist — intentionally)
Release 2: meetings + Google Calendar, lead→client conversion, clients, projects, content workflow, deliverables.
Release 3: proposals, PDF, invoices, payments, expenses, stipend payments, finance dashboard.
Release 4: Gemini assistant, automated summaries.

## Verification (session 1)
- `npm run typecheck`, `npm run lint`: clean. `npm run build`: OK (main chunk ~162 kB gzip).
- Unit tests: 15 passed (dates/IST, phone normalisation, CSV parse/escape, money).
- DB tests: 48 passed against local Postgres 16 + Supabase shim, as founder/manager/sales A/sales B/content/pending.
- UI smoke: 16 screens × (Pixel 7, 1366px) rendered with no runtime errors and no horizontal overflow — using
  **mocked** Supabase responses. The app has **not** yet been run against a real Supabase project.

## Blockers / needs from owner
1. Supabase project (URL + anon key) and Vercel project → follow `docs/DEPLOYMENT.md`.
2. Official Gari Tech logo file + exact brand colours (current: text wordmark, provisional yellow `#fbbf24`/navy `#0b1b3f`, placeholder “HQ” icon).
3. Founder email for the bootstrap invitation; interns’ emails/roles at invite time.
4. Lead qualification definition (affects “Qualified” metric).
5. Later: Google Cloud OAuth client (Calendar), Gemini API key, invoice details.

## Next implementation task
1. Deploy: create Supabase project, apply migrations, bootstrap founder, deploy to Vercel; then run the manual
   acceptance pass with three real accounts (founder, sales intern, content intern) on phone + desktop (PRD §11).
2. Then Release 2, starting with `meetings` (manual records first: table + RLS + tests, link from call outcome
   “Meeting Booked”, calendar list view), followed by lead→client conversion.

## Known gaps / ideas
- Lead collaborators (secondary assignees) not modelled yet — only a primary owner + history.
- Call records are immutable; corrections currently need a new call entry (consider founder-only edit with audit).
- Recurring schedules can be listed but not edited/paused from the UI yet (DB supports `is_active`).
- No email notifications (in-app only), by design for ₹0.
- `src/types/db.ts` is hand-written; switch to `supabase gen types` once the project exists.
