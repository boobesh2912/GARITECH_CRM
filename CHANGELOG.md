# Changelog

## 0.7.0 — 2026-12-07
- Migration 0017: leads remember their last call (who/when/outcome); `action_inbox`, `mark_call_actioned`, `reopen_call_action` (intern requests, most urgent first); `team_call_summary` (per person per IST day: calls, connected, interested, first/last call, check-in/out).
- UI: **Team activity** (founder/reports.view) and **Intern requests** inbox (leads.edit_all); Sales CRM filters: never/already called, last called by, last outcome incl. "needs action".

## 0.6.0 — 2026-12-03
- Migrations 0015–0016: real-hostname check for websites ("NO WEBSITE" no longer matches everything), per-category lead overview. `scripts/leads-to-sql.py` + `docs/LEADS.md`: one re-runnable, categorised lead sync.
- Migration 0014: Google Maps/social links no longer count as "same website" duplicates; importer never maps a Maps URL column to Website.
- Sales CRM list: clickable phone numbers, "I called" button (records the call under the signed-in person, asks what happened), "Last called by" on every lead.
- Migration 0012: `log_calls_batch` (bulk + on-behalf call logging, permission `calls.log_for_others` for co-founder/manager/founder),
  web-push tables/RPCs, trigger handing each notification to the `send-push` Edge Function (guarded `pg_net`).
- UI: Call queue (one-tap outcomes), "Log several calls" dialog, dashboard "Start calling", install/alerts card, founder Alerts setup, push-capable service worker, manifest shortcuts.
- Fixed: invoice print page could overflow on mobile when profile loaded after the invoice.

## 0.5.0 — 2026-11-30
- Invoices module (migration 0011) matching the Gari Tech template; real logo traced to vector and used app-wide.
- Motivation wall with original artwork and founder uploads; daily fuel on dashboard and login.

## 0.4.0 — 2026-11-30
- Single idempotent `supabase/setup_latest.sql` + `migration_checks.tsv`; database version check + banner; error boundary.
- Migration 0010: co-founder role, role default departments, extra-access grants & requests, Founder Radar,
  daily goal/streak, team wins, app settings (targets).
- UI: Founder Radar, access request/approval screens, new-role dialog, targets, goal rings, wins feed, confetti, motion polish.

## 0.3.0 — 2026-11-30
- LinkedIn outreach channel: migration 0009 (channel, LinkedIn stages, outreach activities, metrics, URL duplicate matching),
  LinkedIn board/list page, quick Add prospect, Log LinkedIn activity, importer upgrades (priority/rating/maps/stage/channel).
- Tests: 63 DB, 23 unit, 25-screen render check.

## 0.2.0 — 2026-11-29
- Migrations 0006–0008: departments, invitation engagement dates, extend engagement, lead priority/rating/maps fields,
  plain-language permissions, money board, team board, check-in/out.
- Kanban boards for leads and tasks; task summary and workload; money board; team board with meeting links;
  check-in/out; daily quote; matte styling; casual copy.
- `VITE_SUPABASE_URL` is normalised (trailing slash / API path no longer breaks sign-up).
- Tests: 58 DB, 16 unit, 20-screen render check.

## 0.1.0 — 2026-11-26
Initial MVP foundation (Release 1 scope).
- Database: 5 migrations; RLS on every table; invitation-only registration with hashed single-use codes; founder
  bootstrap; roles/permissions; leads, duplicates, assignment/stage history, calls, follow-ups; tasks with approval,
  review, recurrence; notifications; audit log; dashboard and performance functions; storage buckets/policies.
- App: login/register/password reset/pending; dashboard; Sales CRM (list, detail, form, import, export); call log;
  follow-ups; tasks; people & invitations; employee profiles with private data; reports; settings; notifications; PWA.
- Tests: 48 DB (RLS/workflow), 15 unit, UI render smoke test; GitHub Actions CI.
