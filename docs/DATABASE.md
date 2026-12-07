# Database

PostgreSQL on Supabase. Migrations in `supabase/migrations/` (apply in filename order). UUID keys, `timestamptz`
(UTC), money as `bigint` paise + explicit `currency` (INR).

| Migration | Contents |
| --- | --- |
| `…0001_foundation` | roles, permissions, role_permissions, profiles, invitations, employee_details, stipend_history, employee_documents, audit_logs; auth trigger; admin RPCs |
| `…0002_roles_seed` | default permissions and the four system roles (configuration, no business data) |
| `…0003_sales` | lookup_values, pipeline_stages, call_outcomes, leads, lead_assignments, lead_stage_history, lead_duplicate_decisions, lead_import_batches, follow_ups, call_activities; RPCs |
| `…0004_tasks` | notifications, task_recurrences, tasks, task_assignment_requests, task_reviews, task_comments, task_attachments, task_status_history; RPCs |
| `…0005_analytics_storage` | `dashboard_metrics`, `employee_performance`, storage buckets + policies |

| `…0006_people_leads` | `department` lookup + `add_department`; invitation start/end/type; `extend_engagement`; lead `call_priority/call_order/rating/review_count/maps_url/place_id/external_id`; plain-language permission text |
| `…0007_finance_board` | `finance_entries` (+ `add_/archive_finance_entry`, `finance_overview`); `announcements` (+ `post_/archive_announcement`) |
| `…0008_attendance` | `attendance_sessions` (one open per person), `check_in`, `check_out`, `force_check_out`, `attendance_summary` |
| `…0009_linkedin` | `leads.channel/headline/company/linkedin_normalized`; `pipeline_stages.channels` + 5 LinkedIn stages; `outreach_activities`, `log_outreach`, `linkedin_metrics`; URL-aware `find_lead_duplicates` |
| `…0010_access_radar_engage` | `schema_version()`; `roles.default_department` + co-founder role; `user_permissions`, `access_requests` and grant/request/decide RPCs (`has_permission` now honours unexpired grants); `app_settings`; `my_daily_progress`, `team_wins`, `founder_radar` |
| `…0011_invoices_motivation` | `business_profile`, `invoices`, `invoice_items`, `invoice_payments`, `invoice_counters`; `save_invoice`, `mark_invoice_sent`, `void_invoice`, `record_invoice_payment`, `void_invoice_payment`, `invoice_summary`; `motivation_images` + public bucket |

## Key RPCs (all re-check permissions)
| Function | Purpose |
| --- | --- |
| `create_founder_invitation(email)` | **SQL editor only** (revoked from API roles). Bootstraps the founder. |
| `create_invitation / revoke_invitation / check_invitation` | Single-use, expiring codes stored as SHA-256 hashes. `check_invitation` is the only anon-callable function. |
| `handle_new_auth_user` (trigger) | Validates the invitation on sign-up; aborts sign-up if invalid; creates a `pending_approval` profile with the invited role. |
| `set_employee_status / change_employee_role / update_employee_work_info / add_stipend_change` | People admin; audited. |
| `create_role / set_role_permissions` | Founder only; founder role can't be edited or granted. |
| `assign_lead(lead, owner, note, transfer_follow_ups)` | Reassignment with history + optional follow-up transfer. |
| `find_lead_duplicates / check_import_duplicates` | Normalised phone, email, website domain, name + city. Invoker rights (respects RLS). |
| `log_call(...)` | One call attempt, optional stage change and follow-up, idempotent via `client_ref`. |
| `complete_follow_up / reschedule_follow_up / cancel_follow_up` | Reschedule closes the old row and creates a new one (`rescheduled_from`). |
| `create_task / decide_task_assignment / update_task_progress / submit_task / review_task / complete_task / cancel_task` | Task workflow. |
| `generate_recurring_tasks(until)` | Idempotent; called on Tasks page load. Optionally schedule with `pg_cron` (see DEPLOYMENT). |
| `dashboard_metrics(from, to, user, tz)` / `employee_performance(from, to)` | Reporting. |
| `record_client_event(action, details)` | Audit entry for CSV exports. |

## Workflow states
- **Employee:** invited → pending_approval → active ⇄ paused → completed / exited. Only `active` users pass `is_active_user()`.
- **Task:** `awaiting_approval` (proposed for someone else by a user without `tasks.assign`) → `not_started` or
  `assignment_rejected`; then `in_progress` / `blocked` → `submitted` → `revision_required` ↺ / `approved` → `completed`.
  Tasks with `requires_review = false` go straight from submit to `completed`. `cancelled` by creator.
- **Follow-up:** pending → completed | rescheduled (new row) | cancelled.

## Metric definitions
All periods are `[from, to)` in UTC computed from Asia/Kolkata day boundaries.

| Metric | Definition |
| --- | --- |
| Call attempts | Count of `call_activities` with `called_at` in period. |
| Unique leads called | Distinct `lead_id` among those attempts. |
| Connected | Attempts whose outcome has `call_outcomes.is_connected = true` (a person at the lead was reached: Connected, Call Back, Interested, Not Interested, No Requirement, Meeting Booked, Requested Portfolio/Pricing, Follow-up Required, Do Not Contact). Not connected: Not Answered, Busy, Switched Off, Wrong Number, Other. Configurable per outcome. |
| Interested prospects | Distinct leads with an outcome in Interested, Requested Portfolio, Requested Pricing, Meeting Booked. |
| Meetings booked | Attempts with outcome Meeting Booked. (Becomes meeting records in Release 2.) |
| Qualified leads (performance) | Distinct leads moved to stage `qualified` in the period, credited to the lead owner or the user who moved it. The business’s qualification criteria are still an open decision (PRD §13.5). |
| Follow-up on time | Completed no later than 24h after `due_at`. |
| Task done | Status `approved` or `completed`; dated by `approved_at`/`completed_at`. Deadline met = submitted (or completed) ≤ `due_at`. |
| Lead data completeness | Has phone or email, industry, source and city. |
| Pipeline by stage | Current snapshot of non-archived leads; **not** filtered by period. |
Conversion rates shown in the UI state their denominator (e.g. “% of attempts”, “% of connected calls”).

## Normalisation (duplicate matching)
`normalize_phone`: digits only; strips leading `91` (12 digits), `0` (11 digits) or `091` (13 digits). Mirrored in
`src/lib/normalize.ts`. Display values are preserved as entered.

## Money board
`finance_overview().balance = invested + returns − expenses` (non-archived entries). Entries are archived with a reason, never deleted.
Opening entries (owner-provided, 29 Nov 2026) are in `supabase/seed/opening_finance_entries.sql` (not a migration).

## Attendance
Hours = sum of (check-out − check-in) per session; open sessions count to “now” (or end of range). A session open > 16 h is flagged “forgot to check out”.

## LinkedIn metrics
Requests sent = `connection_request` touches; Accepted = `connection_accepted`; Messages = `message_sent` + `inmail`; Replies = `reply_received`;
Calls booked = distinct linkedin leads moved to `meeting_booked` in the period. Acceptance rate = accepted ÷ requests sent; reply rate = replies ÷ messages sent
(UI states these denominators). Outreach never counts as a call attempt.

## Invoices
Money in paise; the server recomputes every line and total in `_recalc_invoice` (client numbers are ignored). Standard line = round(qty × unit price); commission line = round(base × percent ÷ 100).
Total = max(subtotal − discount, 0), optionally rounded to whole rupees. Numbers: `{prefix}-{year}-{000}` from `invoice_counters` (never reused, voided invoices keep theirs).
Status: draft → sent → (void). Paid / part paid / overdue are derived (`paid_paise` vs `total_paise`, `due_date`). Payments are append-only (voided with a reason). No tax is computed (not GST registered).

## Calls in bulk & push alerts (migration 0012)
- `log_calls_batch(p_caller, p_calls)` — up to 50 calls; per-item `client_ref` idempotency; `p_caller` other than yourself needs `calls.log_for_others`
  and the target must hold `calls.log` + `leads.view`. Early call stages advance forward only (new→researching→ready→attempted→connected). Audit: `call.logged_for`.
- `push_subscriptions` (own rows readable; written only via `save_push_subscription`/`delete_push_subscription`, max 8 devices/person).
- `push_config` (single row; no client access at all). Founder sets it via `set_push_config`, which also generates the webhook secret and clears old subscriptions.
- `notifications_push` trigger → `net.http_post` to the Edge Function; errors are swallowed so notifications are never blocked.
- `push_status()` (leadership), `send_test_notification()`, `get_push_public_key()`.

## Team activity & intern requests (0017)
- `leads.last_call_at / last_call_outcome / last_caller_id` — maintained by trigger `call_activities_last` (back-dated calls never overwrite a newer one).
- `call_actions(call_id pk, done_by, done_at, note)` — founder "done" marks; read needs `leads.edit_all`; written only by `mark_call_actioned` / `reopen_call_action`. `call_activities` stays append-only.
- `action_inbox(status, limit)` — latest call per lead (90 days) that asked for something (pricing/portfolio/meeting/interested/call back/follow-up or a typed next action), urgency-ordered. `leads.edit_all`.
- `team_call_summary(from, to, caller)` — per person per IST day; calls ≠ unique leads ≠ connected. `reports.view`.

