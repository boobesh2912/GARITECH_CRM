# Changelog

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
