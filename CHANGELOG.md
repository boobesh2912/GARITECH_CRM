# Changelog

## 0.1.0 — 2026-11-26
Initial MVP foundation (Release 1 scope).
- Database: 5 migrations; RLS on every table; invitation-only registration with hashed single-use codes; founder
  bootstrap; roles/permissions; leads, duplicates, assignment/stage history, calls, follow-ups; tasks with approval,
  review, recurrence; notifications; audit log; dashboard and performance functions; storage buckets/policies.
- App: login/register/password reset/pending; dashboard; Sales CRM (list, detail, form, import, export); call log;
  follow-ups; tasks; people & invitations; employee profiles with private data; reports; settings; notifications; PWA.
- Tests: 48 DB (RLS/workflow), 15 unit, UI render smoke test; GitHub Actions CI.
