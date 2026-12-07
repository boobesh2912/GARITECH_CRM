# Development progress

_Last updated: 2026-11-30 (session 2, later)._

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

### Session 2 additions (owner requests, 29 Nov)
| Area | State |
| --- | --- |
| Invite: department picker + “add new”, job title follows role, start/end/type, plain-language “code works for” | Done (migration 0006) |
| Extend internship (+1/+3 months/ongoing), audited; Departments list in Settings | Done |
| Plain-language “What you can do here” in My profile (permission descriptions rewritten) | Done |
| Lead fields: priority (hot/warm/normal), call order, Google rating/reviews, Maps link, sheet ID | Done |
| Kanban board for leads (drag between stages; “Move to…” on touch) + List/Board toggle + hottest-first sort | Done |
| Tasks: Board view (drag; moves needing words open a form), summary strip, priority-first order, founder workload table | Done |
| Money board (invested / returns / expenses / balance) visible to everyone by default; founder adds/archives; opening entries seeded | Done (migration 0007) |
| Team board: meeting links / shared links / updates, to everyone or chosen people, with notifications | Done |
| Check-in / check-out (persists in DB across tabs/devices), founder “who’s in” + hours + close forgotten sessions | Done (migration 0008) |
| Daily motivational quote on login and dashboard; casual copy; matte look | Done |
| Lead import tooling: `scripts/xlsx-leads-to-sql.py` (211 leads, 5 already-called skipped) | Done — data files live in git-ignored `data/` |

### Session 2b — LinkedIn channel (30 Nov)
| Area | State |
| --- | --- |
| `leads.channel` (call / linkedin), headline, company, LinkedIn-URL duplicate matching | Done (migration 0009) |
| LinkedIn pipeline stages (Found → Request sent → Connected → Messaged → Replied, then shared stages); boards/filters per channel | Done |
| `outreach_activities` + `log_outreach` (separate from calls so call metrics stay honest) + `linkedin_metrics` | Done |
| UI: LinkedIn page (board/list + outreach stats), quick “Add prospect”, Log LinkedIn activity, outreach tab on lead | Done |
| CSV importer: new columns (priority, rating, maps, sheet id, headline, company, stage), channel mode, stage-after-import | Done |
| `scripts/xlsx-linkedin-to-csv.py`: 374 log rows → 298 people (+history in notes) | Done (data in git-ignored `data/`) |

### Session 2c — onboarding readiness (30 Nov)
| Area | State |
| --- | --- |
| ONE idempotent SQL file `supabase/setup_latest.sql` (skips applied migrations, ends with a version check); old multi-file updates removed | Done — tested from fresh / 0005 / 0008 / 0009 states and run twice |
| App warns (yellow bar) when the database is behind (`schema_version()` vs `EXPECTED_SCHEMA_VERSION`); error boundary instead of blank pages | Done |
| Co-founder role (everything except changing roles/permissions); default department per role; “New role” in Settings | Done (migration 0010) |
| Extra access: per-person grants (optionally expiring), access requests (ask → approve/decline with duration), withdraw, audit, notifications | Done + 11 DB tests |
| Founder Radar (founder/co-founder only, DB-enforced): decisions, warm-leads-going-cold, momentum, internships ending, who’s in | Done |
| Engagement: daily goal rings + streak, team wins feed, confetti, count-up numbers, page transitions, daily targets in Settings | Done |
| Beginner guide `docs/START_HERE.md` (do/don’t, exact clicks, onboarding co-founder & interns) | Done |

### Session 2d — invoices & motivation (30 Nov)
| Area | State |
| --- | --- |
| Real Gari Tech logo traced to vector from the owner's invoice (`public/brand/logo-mark.svg`, `LogoMark`), used in app header, PWA icons, invoices; navy tokens aligned to `#1d3557` | Done |
| Invoices: business profile, numbering (GT-YYYY-NNN), standard + commission layouts, items, discount, rounding, notes, due dates | Done (migration 0011) |
| Invoice lifecycle: draft → sent → part paid/paid, payments (append-only, void with reason), void invoice, server-computed totals, overdue, summary tiles | Done + 13 DB tests |
| A4 template reproduced from the owner's PDFs (verified side-by-side); print → Save as PDF; WhatsApp/email share text; Create invoice from a lead | Done |
| Motivation wall: 6 original generated posters, founder-uploaded pictures (public bucket `motivation`), daily rotation on dashboard + login, `/fuel` page | Done |

### Session 3 — calling UX + installable app + alerts (3 Dec)
- Migration 0012 (version 12): batch/on-behalf call logging, push subscriptions/config/trigger. Call queue + bulk logger UI.
- PWA: install card (Android prompt / iOS instructions), service-worker `push` + `notificationclick`, manifest id/shortcuts.
- Edge Function `supabase/functions/send-push` (unit-tested logic). **Real push delivery is NOT verified end to end** — needs deploy + a real device (see START_HERE 4I).
- Not built: WhatsApp (paid, Meta approval). Possible next: "Nudge on WhatsApp" wa.me button, Telegram bot.

### Not started (no UI or stubs exist — intentionally)
Release 2: meetings + Google Calendar, lead→client conversion, clients, projects, content workflow, deliverables.
Release 3: proposals, PDF, invoices, payments, expenses, stipend payments, finance dashboard.
Release 4: Gemini assistant, automated summaries.

## Verification (session 1)
- `npm run typecheck`, `npm run lint`: clean. `npm run build`: OK (main chunk ~162 kB gzip).
- Unit tests: 15 passed (dates/IST, phone normalisation, CSV parse/escape, money).
- DB tests: 87 passed against local Postgres 16 + Supabase shim, as founder/manager/sales A/sales B/content/pending.
- UI smoke: 31 screens ×2 viewports (+ restricted-user and dialog interaction checks) × (Pixel 7, 1366px) rendered with no runtime errors and no horizontal overflow — using
  **mocked** Supabase responses. The app has **not** yet been run against a real Supabase project.

## Blockers / needs from owner
1. Supabase project (URL + anon key) and Vercel project → follow `docs/DEPLOYMENT.md`.
2. Official Gari Tech logo file + exact brand colours (current: text wordmark, provisional yellow `#fbbf24`/navy `#0b1b3f`, placeholder “HQ” icon).
3. Founder email for the bootstrap invitation; interns’ emails/roles at invite time.
4. Lead qualification definition (affects “Qualified” metric).
5. Later: Google Cloud OAuth client (Calendar), Gemini API key, invoice details.

## Next implementation task
0. Owner: run `supabase/update_after_0005.sql`, import leads (see DEPLOY_STEP_BY_STEP.md “UPDATE”).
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
- LinkedIn tab of the sheet (374 warm contacts, no phone numbers) is NOT imported; it is a separate outreach channel. Could become a `linkedin` lead source import.
- Money board is visible to all roles by the owner’s choice; remove `finance.view` from a role in Settings → Roles to hide it.
- Check-in is self-reported by design (PRD said no invasive tracking). It is not used in performance scoring.
- Board drag-and-drop uses native HTML5 DnD (no dependency); keyboard-only users use the lead/task page.
- LinkedIn: no scraping and no API integration (manual save / CSV import only). The imported LinkedIn people have no profile URLs (the sheet had none) — add them as you go so duplicate matching works.
- Calendar/email sync, LinkedIn message templates and a nurture-cadence reminder (auto follow-ups every N days) are good next steps.
- Permission changes reach an open session within ~5 min or when the tab regains focus (permissions are re-read then).
- Streak = consecutive days with ≥1 call or LinkedIn touch (a day isn’t lost until it ends). It is motivational only — never used in performance scoring.
- Co-founder cannot change roles/role permissions or daily targets by design (founder-only RPCs).
- Invoices: PDF is produced by the browser's Save-as-PDF (no server cost, real text). A one-click server-side PDF/email send is a later option (Edge Function).
- Invoice business details are not snapshotted per invoice: re-downloading an old invoice uses today's details.
- Pinterest references could not be viewed (host blocked in the build session); art was drawn originally instead and uploads are supported.
- Invoice payments are NOT merged into the Money board (avoids double counting the owner's opening entries); decide later whether to link them.

## Session 3b — Founder visibility (0017)
Team activity page, Intern requests inbox, extra lead filters, migration 0017 (+4 DB tests). Next: confirm with user after they run setup_latest.sql (→ 17).

