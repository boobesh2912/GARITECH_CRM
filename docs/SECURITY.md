# Security

## Model
- **Authentication:** Supabase Auth (email + password, PKCE). Registration is impossible without a valid invitation:
  the `on_auth_user_created` trigger raises an error for missing/invalid/used/expired/revoked/wrong-email codes, which
  aborts the sign-up (this also blocks OAuth sign-ups).
- **Founder:** never self-selected. Created once via `select * from create_founder_invitation('email')` in the SQL editor;
  that function is revoked from `anon`/`authenticated`. The founder role can't be granted by invitation or role change.
- **Activation:** new users are `pending_approval` and have no data access until the founder activates them.
  Pausing/exiting removes access on the next request (all checks call `is_active_user()`).
- **Authorisation:** roles → permissions (`role_permissions`). `has_permission(key)` is the single check used by RLS
  policies and RPCs. The founder implicitly holds every permission. Non-founders with `invitations.manage` can only
  invite to roles whose permissions are a subset of their own (`can_grant_role`).
- **Column-level grants** stop clients editing protected columns directly: users may update only their own
  `full_name/phone/avatar_url`; tasks only descriptive fields; follow-ups only `note/due_at`. Status, role, owner,
  approvals etc. change only via RPCs. Lead owner/archive changes are additionally guarded by a trigger.
- **Default deny:** RLS is enabled on every table; `anon` has no table privileges. Append-only tables have no
  update/delete grants.

## Default role matrix
| | Founder | Manager | Sales intern | Content intern |
|---|---|---|---|---|
| Leads view/create | ✓ | ✓ | ✓ | – |
| Edit leads | all | all | own/created | – |
| Assign / archive / import | ✓ | assign only | claim unowned | – |
| Log calls | ✓ | ✓ | ✓ | – |
| Team dashboard / reports | ✓ | ✓ | own metrics | own metrics |
| Assign tasks without approval | ✓ | ✓ | – (proposes) | – (proposes) |
| Approve proposed assignments | ✓ | – | – | – |
| Review work | ✓ | ✓ (not own) | – | – |
| Stipends, private notes, documents | ✓ | – | – | – |
| Invitations, employee status | ✓ | – | – | – |
| Settings, audit log, role permissions | ✓ | – | – | – |
The founder can change non-founder role permissions in Settings (audited).

## Verified by tests (`tests/db`, 58 tests)
No sign-up without valid invitation; single use; expiry; revocation; email binding; codes not stored in plaintext;
interns can’t invite/change roles/statuses/permissions or edit their role column; founder can’t be deactivated;
pending users see nothing; exited users lose access; stipends/private details/audit hidden from interns and manager;
content intern can’t see leads/calls; non-owners can’t edit/reassign/archive; no deletes on leads/calls/audit;
interns can’t assign follow-ups to others; proposed tasks invisible to assignee until approved; only founder approves;
reviewers can’t approve own work; team metrics require permission.

## Storage
`avatars` is public-read (random paths; owner-only writes under `<uid>/`). `task-files` readable/writable by anyone
who can view the task (path `<task_id>/…`). `employee-docs` private (`employees.private`, or the employee’s own folder).
Size and MIME limits are set per bucket and re-checked in the UI.

## Operational
- Secrets: only `VITE_SUPABASE_URL` and the anon key reach the browser. Future Gemini/Google secrets go in Supabase
  Edge Function secrets. `.env*` is git-ignored.
- Audit log covers invitations, registrations, status/role changes, role permission changes, lead reassignment and
  archive, task approvals/rejections/reviews, stipend changes, CSV exports.
- CSV exports neutralise spreadsheet formula injection.
- Vercel headers: `X-Frame-Options: DENY`, `nosniff`, strict referrer, `noindex`.
- Enable in Supabase: email confirmation, leaked-password protection, minimum password length 8+.
- Before launch: repeat the role tests on the real project with three real accounts (founder, sales intern, content intern).

## Added 29 Nov
- **Money board:** readable by anyone with `finance.view` (granted to all roles at the owner’s request); only `finance.manage` (founder) writes, via RPCs with audit entries. Remove the permission per role in Settings to hide it.
- **Team board:** posts are visible to everyone or only the chosen audience (RLS); links must be http(s). Only author/founder can remove.
- **Check-in:** each person sees only their own sessions; `attendance.view_team` (founder, manager) sees everyone; only `employees.manage` can close another person’s session (audited). No activity or screen tracking.
- **Departments / invitation dates:** `add_department` needs `invitations.manage` or `settings.manage`; engagement dates change only through `extend_engagement` (`employees.private`, audited).
- **LinkedIn outreach:** `outreach_activities` is append-only and written only by `log_outreach` (needs `calls.log` + `leads.view`; stage changes only by the lead owner / `leads.edit_all`). No LinkedIn credentials or tokens are stored; nothing is scraped.
- **Extra access:** grants live in `user_permissions` (optional expiry) and are honoured by `has_permission()`, so RLS and RPCs enforce them everywhere. Only `access.manage` holders (founder, co-founder) grant; nobody can grant themselves; non-founders can only grant permissions they hold; the founder can’t be targeted. Requests are visible only to the requester and access managers; everything is audited and notified.
- **Founder Radar:** `founder_radar()` requires `radar.view` (founder implicitly, co-founder by role) — enforced in the database. Interns/managers get a permission error, and the menu item is hidden.
- **Co-founder:** all permissions except the founder-only RPCs (change roles, edit role permissions, daily targets, role defaults).
- **Database version:** `schema_version()` lets the app detect an outdated database and warn instead of failing silently.
- **Invoices:** every table is readable only with `invoices.manage` (founder, co-founder, or an extra-access grant); all writes go through audited RPCs; totals are recomputed server-side; payments can't exceed what's due; invoices with live payments are locked.
- **Motivation wall:** pictures live in a public-read bucket (random file names) writable only with `motivation.manage`; type and size limits enforced.
