# Architecture

```
Browser / installed PWA
  └─ React SPA (Vite build, hosted on Vercel; static only)
       ├─ supabase-js ──► Supabase Auth (email + password, PKCE)
       ├─ supabase-js ──► PostgREST ──► PostgreSQL
       │                               ├─ RLS policies on every table
       │                               └─ SECURITY DEFINER RPCs for workflow transitions
       └─ supabase-js ──► Supabase Storage (avatars, task-files, employee-docs; storage policies)
Future: Supabase Edge Functions for Google Calendar, Gemini and PDF generation (server-side secrets).
```

## Principles
1. **The database is the security boundary.** The browser holds only the anon key + user JWT. Every read is filtered by
   RLS; every multi-step or privileged write (log a call, assign a lead, approve an assignment, review a task, change a
   role or status, issue an invitation) is a Postgres function that re-checks permissions and writes history atomically.
2. **History is append-only.** Calls, assignment history, stage history, task status history, reviews, stipend changes
   and audit logs are inserted, never updated or deleted by clients. Leads are archived, not deleted.
3. **Idempotency.** `log_call` takes a client-generated `client_ref`; recurring task generation uses a unique
   `(recurrence_id, occurrence_date)` index.
4. **Feature folders.** `src/features/<area>/api.ts` holds TanStack Query hooks (data access); pages/components hold UI.
   Shared lookups (stages, outcomes, lists, people directory) live in `src/lib/queries.ts`.

## Frontend
- Routing: `src/app/App.tsx`. Route groups: public (login/register/forgot), `/pending` (signed-in but not active),
  and the app shell (requires an **active** profile). Pages are lazy-loaded.
- `AuthProvider` loads the session, profile (+ role) and `my_permissions()`; `RequirePermission` hides pages the user
  can't use (server still enforces).
- Layout: dark navy sidebar on desktop; top bar + bottom navigation + drawer on mobile. Dialogs use native `<dialog>`
  (bottom sheet on phones). Lists become cards under `md`.
- Dates: stored UTC, displayed and bucketed in Asia/Kolkata (`src/lib/dates.ts`, `src/lib/format.ts`).
- PWA: `public/manifest.webmanifest`, `public/sw.js` caches only same-origin static assets; API data is never cached.

## Why no custom server
Everything in Release 1 is expressible as RLS + RPC, so a separate API server would add cost and surface area.
Integrations that need secrets (Calendar, Gemini, PDFs) will be Supabase Edge Functions.
