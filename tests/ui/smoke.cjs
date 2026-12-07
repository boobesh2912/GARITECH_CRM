/**
 * UI smoke test: renders every main screen of the production build at phone
 * and desktop widths in headless Chromium and fails on runtime errors or
 * horizontal overflow. Supabase is replaced by TEST-ONLY fixtures below — this
 * checks rendering/layout, not data access (RLS is covered by tests/db).
 *
 * Usage:
 *   VITE_SUPABASE_URL=http://mock.supabase.test VITE_SUPABASE_ANON_KEY=test npm run build
 *   npx vite preview --port 4173 &
 *   node tests/ui/smoke.cjs [screenshotDir]
 * Requires the `playwright` package (preinstalled in CI images / `npm i -D playwright`).
 */
const { chromium, devices } = require('playwright')
const fs = require('node:fs')

const BASE = process.env.UI_BASE_URL || 'http://localhost:4173'
const OUT = process.argv[2]
const now = Date.now()
const iso = (offsetMin) => new Date(now + offsetMin * 60_000).toISOString()

const FOUNDER = 'f0000000-0000-4000-8000-000000000001'
const INTERN = 'f0000000-0000-4000-8000-000000000002'
const roles = [
  { id: 'r1', key: 'founder', name: 'Founder', description: 'Full access', is_founder: true, is_system: true, default_department: 'Leadership' },
  { id: 'r2', key: 'sales_intern', name: 'Sales intern', description: 'Calling', is_founder: false, is_system: true, default_department: 'Sales' },
]
const profiles = [
  { id: FOUNDER, email: 'founder@example.test', full_name: 'Test Founder', phone: null, avatar_url: null, role_id: 'r1', status: 'active', designation: 'Founder', department: 'Leadership', approved_at: iso(-9000), created_at: iso(-9000), role: roles[0] },
  { id: INTERN, email: 'intern@example.test', full_name: 'Test Intern', phone: null, avatar_url: null, role_id: 'r2', status: 'active', designation: 'Sales Intern', department: 'Sales', approved_at: iso(-100), created_at: iso(-200), role: roles[1] },
  { id: 'f0000000-0000-4000-8000-000000000003', email: 'new@example.test', full_name: 'Pending Person', phone: null, avatar_url: null, role_id: 'r2', status: 'pending_approval', designation: null, department: null, approved_at: null, created_at: iso(-30), role: roles[1] },
]
const stages = ['new', 'researching', 'ready_to_call', 'attempted_contact', 'connected', 'interested', 'qualified', 'meeting_booked', 'proposal_sent', 'negotiation', 'won', 'lost', 'nurture']
  .map((k, i) => ({ key: k, label: k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), sort_order: i * 10, is_closed: k === 'won' || k === 'lost', is_won: k === 'won', channels: ['new', 'researching', 'ready_to_call', 'attempted_contact', 'connected'].includes(k) ? ['call'] : ['call', 'linkedin'] }))
  .concat(['li_found', 'li_request_sent', 'li_connected', 'li_messaged', 'li_replied'].map((k, i) => ({ key: k, label: ['Found on LinkedIn', 'Request sent', 'Connected', 'Messaged', 'Replied'][i], sort_order: 11 + i, is_closed: false, is_won: false, channels: ['linkedin'] })))
const outcomes = [['connected', true], ['not_answered', false], ['busy', false], ['call_back', true], ['interested', true], ['not_interested', true], ['meeting_booked', true], ['wrong_number', false]]
  .map(([k, c], i) => ({ key: k, label: k.replace(/_/g, ' ').replace(/^\w/, (x) => x.toUpperCase()), sort_order: i, is_connected: c, asks_reason: k === 'not_interested', suggested_stage: null, is_active: true }))
const lookups = [
  { id: 'l1', kind: 'lead_source', label: 'Google Maps', sort_order: 1, is_active: true },
  { id: 'l2', kind: 'industry', label: 'Nutritionist', sort_order: 1, is_active: true },
  { id: 'l3', kind: 'service', label: 'Website development', sort_order: 1, is_active: true },
  { id: 'l4', kind: 'rejection_reason', label: 'Budget concern', sort_order: 1, is_active: true },
]
const lead = (i, extra = {}) => ({
  id: `a0000000-0000-4000-8000-00000000000${i}`, business_name: ['Sample Nutrition Studio', 'Sample Dental Clinic', 'Sample Coaching Co'][i - 1],
  contact_person: 'Sample Contact', phone: '+91 90000 0000' + i, alt_phone: null, email: `sample${i}@example.test`, website: 'example.test',
  instagram_url: null, linkedin_url: null, other_links: null, address: null, city: 'Chennai', service_area: 'Mylapore', industry_id: 'l2', source_id: 'l1',
  stage_key: ['interested', 'attempted_contact', 'new'][i - 1], interest_level: 'medium', service_interest: ['Website development'], requirement: 'Wants more enquiries',
  estimated_value_paise: 2500000, call_priority: i === 3 ? 3 : i, call_order: i, rating: 4.6, review_count: 12, maps_url: 'https://maps.example.test', place_id: 'x', external_id: `DV-00${i}`, notes: null, lost_reason: null, do_not_contact: false, last_contacted_at: iso(-60), next_follow_up_at: i === 2 ? iso(-120) : iso(600),
  owner_id: INTERN, created_by: INTERN, archived_at: null, created_at: iso(-3000), updated_at: iso(-60), ...extra,
})
const leads = [lead(1, { channel: 'call' }), lead(2, { channel: 'call' }), lead(3, { owner_id: null, channel: 'call' }),
  lead(1, { id: 'a0000000-0000-4000-8000-0000000000li', business_name: 'Dr Asha Menon', contact_person: 'Dr Asha Menon', channel: 'linkedin', stage_key: 'li_messaged', headline: 'Counselling psychologist · private practice', company: 'Mindful Asha', linkedin_url: 'https://www.linkedin.com/in/asha-menon', phone: null, call_priority: 1, rating: null, review_count: null, maps_url: null })]
leads.forEach((l) => { l.channel = l.channel || 'call'; l.headline = l.headline ?? null; l.company = l.company ?? null })
const calls = [
  { id: 'c1', lead_id: leads[0].id, caller_id: INTERN, called_at: iso(-60), outcome_key: 'interested', duration_seconds: 240, notes: 'Asked for portfolio', next_action: 'Book meeting', rejection_reason_id: null, stage_before: 'connected', stage_after: 'interested', follow_up_id: null, created_at: iso(-60), lead: { id: leads[0].id, business_name: leads[0].business_name } },
  { id: 'c2', lead_id: leads[1].id, caller_id: INTERN, called_at: iso(-30), outcome_key: 'not_answered', duration_seconds: null, notes: null, next_action: null, rejection_reason_id: null, stage_before: 'new', stage_after: 'attempted_contact', follow_up_id: null, created_at: iso(-30), lead: { id: leads[1].id, business_name: leads[1].business_name } },
]
const followUps = [
  { id: 'fu1', lead_id: leads[1].id, call_id: null, owner_id: INTERN, created_by: INTERN, due_at: iso(-120), note: 'Try again after lunch', status: 'pending', completed_at: null, completed_by: null, outcome_note: null, rescheduled_from: null, created_at: iso(-500), lead: leads[1] },
]
const tasks = [
  { id: 't1', title: 'Research 25 nutritionists in Adyar', description: 'Use Google Maps', expected_output: 'Leads added to CRM', created_by: FOUNDER, assignee_id: INTERN, reviewer_id: null, related_lead_id: null, priority: 'high', status: 'submitted', requires_review: true, start_date: null, due_at: iso(300), submitted_at: iso(-10), submission_note: 'Done — 25 added', submission_url: 'https://example.test/sheet', blocked_reason: null, approved_at: null, approved_by: null, completed_at: null, revision_count: 0, recurrence_id: null, occurrence_date: null, created_at: iso(-600), updated_at: iso(-10), related_lead: null },
  { id: 't2', title: 'Weekly sales report', description: null, expected_output: null, created_by: FOUNDER, assignee_id: FOUNDER, reviewer_id: null, related_lead_id: null, priority: 'medium', status: 'in_progress', requires_review: false, start_date: null, due_at: iso(-60), submitted_at: null, submission_note: null, submission_url: null, blocked_reason: null, approved_at: null, approved_by: null, completed_at: null, revision_count: 0, recurrence_id: null, occurrence_date: null, created_at: iso(-900), updated_at: iso(-60), related_lead: null },
]
const metrics = {
  period: { from: iso(-600), to: iso(600), timezone: 'Asia/Kolkata', user_id: null },
  calls: { attempts: 42, unique_leads: 31, connected: 18, not_connected: 24, interested_leads: 6, meetings_booked: 2, wrong_numbers: 3, do_not_contact: 1, follow_ups_generated: 9,
    by_outcome: outcomes.map((o, i) => ({ key: o.key, label: o.label, is_connected: o.is_connected, count: [8, 14, 6, 4, 4, 3, 2, 1][i] })),
    rejection_reasons: [{ label: 'Budget concern', count: 2 }, { label: 'No reason given', count: 1 }] },
  leads: { total: 120, added_in_period: 14, added_today: 5, unassigned: 7, by_stage: stages.map((s, i) => ({ key: s.key, label: s.label, count: [40, 10, 20, 25, 8, 6, 4, 2, 2, 1, 0, 2, 0][i] })) },
  follow_ups: { due_today: 4, overdue: 2, upcoming: 9, completed_in_period: 5, completed_on_time_in_period: 4 },
  tasks: { awaiting_approval: 1, pending: 6, in_progress: 2, submitted: 1, revision_required: 1, blocked: 0, overdue: 1, done_in_period: 3 },
  by_employee: [{ id: INTERN, full_name: 'Test Intern', attempts: 42, connected: 18, unique_leads: 31, interested_leads: 6, meetings_booked: 2, leads_added: 14 }],
}
const allPerms = ['dashboard.view_team', 'reports.view', 'access.manage', 'radar.view', 'invoices.manage', 'motivation.manage', 'finance.view', 'finance.manage', 'announcements.post', 'attendance.view_team', 'leads.view', 'leads.create', 'leads.edit', 'leads.edit_all', 'leads.assign', 'leads.archive', 'leads.import', 'leads.export', 'calls.log', 'followups.manage_all', 'tasks.create', 'tasks.assign', 'tasks.approve_assignments', 'tasks.review', 'tasks.review_own', 'tasks.view_all', 'tasks.manage', 'employees.view', 'employees.manage', 'employees.private', 'invitations.manage', 'settings.manage', 'audit.view']

const TABLES = {
  profiles, roles, pipeline_stages: stages, call_outcomes: outcomes, lookup_values: lookups, leads, call_activities: calls, follow_ups: followUps,
  tasks, lead_assignments: [], lead_stage_history: [], task_reviews: [], task_comments: [], task_status_history: [], task_attachments: [],
  task_assignment_requests: [], task_recurrences: [], notifications: [], invitations: [], employee_details: [], stipend_history: [], employee_documents: [],
  outreach_activities: [{ id: 'o1', lead_id: 'a0000000-0000-4000-8000-0000000000li', actor_id: INTERN, occurred_at: iso(-400), kind: 'connection_request', notes: 'No note', stage_before: 'li_found', stage_after: 'li_request_sent', follow_up_id: null }, { id: 'o2', lead_id: 'a0000000-0000-4000-8000-0000000000li', actor_id: INTERN, occurred_at: iso(-100), kind: 'message_sent', notes: 'Intro DM about reels', stage_before: 'li_request_sent', stage_after: 'li_messaged', follow_up_id: null }],
  announcements: [{ id: 'an1', kind: 'meeting', title: 'Daily standup 11 AM', body: 'Be on time', url: 'https://meet.example.test/abc', starts_at: iso(60), audience: null, pinned: true, created_by: FOUNDER, created_at: iso(-20) }],
  attendance_sessions: [{ id: 's1', profile_id: INTERN, checked_in_at: iso(-95), checked_out_at: null, work_note: null, closed_by: null }],
  finance_entries: [
    { id: 'm1', kind: 'investment', amount_paise: 1000000, entry_date: '2026-11-29', period_start: '2026-09-01', category: null, note: 'Opening: last 3 months', created_by: FOUNDER, archived_at: null },
    { id: 'm2', kind: 'return', amount_paise: 300000, entry_date: '2026-11-29', period_start: '2026-09-01', category: null, note: 'Opening: last 3 months', created_by: FOUNDER, archived_at: null },
    { id: 'm3', kind: 'expense', amount_paise: 1500000, entry_date: '2026-11-29', period_start: '2026-09-01', category: 'Software & tools', note: 'Opening: last 3 months', created_by: FOUNDER, archived_at: null }],
  business_profile: [{ id: true, display_name: 'Gari Tech', phone: '+91 63821 14988', email: 'garitech.in@gmail.com', website: 'www.garitech.in', city: 'Chennai', address: null, payment_details: null, invoice_prefix: 'GT', show_invoice_number: true, thank_you: 'Thank You!', default_notes: '50% Advance: Due at the start of the project to initiate work.\nRemaining Payment: Due after successful completion.' }],
  invoices: [
    { id: 'in1', number: 'GT-2025-001', status: 'sent', layout: 'standard', issue_date: '2025-11-06', due_date: '2025-11-20', sent_at: iso(-5000), bill_to_name: 'Nandhinee Muthu', bill_to_subtitle: null, bill_to_address: null, bill_to_email: 'n@example.test', bill_to_phone: '+91 90000 22222', lead_id: null, currency: 'INR', discount_paise: 0, round_total: false, subtotal_paise: 320000, total_paise: 320000, paid_paise: 160000, notes: '50% Advance: Due at the start of the project to initiate work.\nRemaining Payment: Due after successful Completion.\n1 month of free website maintenance post-launch.', void_reason: null, created_at: iso(-5000) },
    { id: 'in2', number: 'GT-2025-002', status: 'sent', layout: 'commission', issue_date: '2025-02-19', due_date: null, sent_at: iso(-9000), bill_to_name: 'Aldo Einsty', bill_to_subtitle: 'Founder Of Mindful Mindvoice', bill_to_address: null, bill_to_email: null, bill_to_phone: null, lead_id: null, currency: 'INR', discount_paise: 0, round_total: true, subtotal_paise: 113960, total_paise: 114000, paid_paise: 114000, notes: null, void_reason: null, created_at: iso(-9000) },
    { id: 'in3', number: 'GT-2026-003', status: 'draft', layout: 'standard', issue_date: '2026-11-30', due_date: null, sent_at: null, bill_to_name: 'Pooja Sri', bill_to_subtitle: 'Founder of Essential counseling', bill_to_address: null, bill_to_email: null, bill_to_phone: null, lead_id: null, currency: 'INR', discount_paise: 0, round_total: false, subtotal_paise: 956440, total_paise: 956440, paid_paise: 0, notes: null, void_reason: null, created_at: iso(-100) }],
  invoice_items: [
    { id: 'ii1', invoice_id: 'in1', position: 0, description: 'Website Redesign (KMC)', qty: 1, unit_price_paise: 300000, base_paise: null, percent: null, amount_paise: 300000 },
    { id: 'ii2', invoice_id: 'in1', position: 1, description: 'Website Template', qty: 1, unit_price_paise: 20000, base_paise: null, percent: null, amount_paise: 20000 }],
  invoice_payments: [{ id: 'ip1', invoice_id: 'in1', amount_paise: 160000, paid_on: '2025-11-07', method: 'upi', reference: 'UTR 4455', note: null, voided_at: null, void_reason: null, created_at: iso(-4000) }],
  motivation_images: [],
  access_requests: [{ id: 'ar1', requester_id: INTERN, permission_keys: ['leads.assign'], reason: 'Covering a colleague this week', status: 'pending', granted_keys: null, grant_days: null, decided_by: null, decided_at: null, decision_note: null, created_at: iso(-50) }],
  user_permissions: [{ id: 'up1', profile_id: INTERN, permission_key: 'leads.export', granted_by: FOUNDER, reason: 'Month-end export', expires_at: iso(60 * 24 * 5), created_at: iso(-1000) }],
  app_settings: [{ key: 'daily_call_goal', value: 25 }, { key: 'daily_outreach_goal', value: 20 }],
  audit_logs: [], permissions: allPerms.map((k) => ({ key: k, category: k.split('.')[0], description: k })), role_permissions: [],
}
const RPC = {
  schema_version: 17,
  action_inbox: [{ call_id: 'c1', lead_id: 'l1', business_name: 'Glow Skin Clinic', phone: '9876543210', caller_id: 'u1', caller_name: 'Intern One', called_at: new Date().toISOString(), outcome_key: 'requested_pricing', outcome_label: 'Requested pricing', notes: 'Wants the pricing PDF', next_action: 'Send pricing on WhatsApp', urgency: 1, waiting_hours: 3, done_at: null, done_by_name: null, done_note: null }],
  team_call_summary: [{ profile_id: 'u1', full_name: 'Intern One', day: '2026-12-07', calls: 12, connected: 4, interested: 2, first_call: new Date().toISOString(), last_call: new Date().toISOString(), first_check_in: new Date().toISOString(), last_check_out: null, minutes_in: 190 }],
  lead_category_overview: [{ industry_id: "i1", label: "Dermatology & Skin", total: 77, uncalled: 70, called: 7, interested: 2 }, { industry_id: "i2", label: "Dental", total: 73, uncalled: 73, called: 0, interested: 0 }],
  get_push_public_key: null, push_status: { configured: false, enabled: false, people: 0, devices: 0, net_available: true },
  invoice_summary: { billed_paise: 434000, collected_paise: 274000, outstanding_paise: 160000, overdue_paise: 160000, overdue_count: 1, draft_count: 1, paid_count: 1 },
  my_daily_progress: { calls_today: 18, outreach_today: 6, calls_this_week: 61, call_goal: 25, outreach_goal: 20, streak_days: 4, active_today: true },
  team_wins: [{ kind: 'meeting', happened_at: iso(-30), who: 'Test Intern', what: 'booked a meeting with Sample Dental Clinic' }, { kind: 'reply', happened_at: iso(-90), who: 'Test Intern', what: 'got a LinkedIn reply from Dr Asha Menon' }, { kind: 'task', happened_at: iso(-300), who: 'Test Intern', what: 'had a task approved ✅' }],
  founder_radar: { decisions: { access_requests: 1, task_assignments: 1, awaiting_review: 2, pending_people: 1, unassigned_hot_leads: 7, forgotten_checkouts: 0, internships_ending: [{ id: INTERN, name: 'Test Intern', end_date: '2026-12-10', days_left: 9 }] }, momentum: { calls_today: 42, calls_yesterday: 30, connected_today: 18, leads_added_7d: 211, linkedin_replies_7d: 4, meetings_booked_7d: 2 }, hot_stale: [{ id: 'a0000000-0000-4000-8000-000000000001', name: 'Sample Nutrition Studio', stage_key: 'interested', owner: 'Test Intern', days_quiet: 5 }], checked_in_now: [{ name: 'Test Intern', since: iso(-95) }], money: { invested_paise: 1000000, returns_paise: 300000, expenses_paise: 1500000 } },
  my_permissions: allPerms, dashboard_metrics: metrics, generate_recurring_tasks: 0, find_lead_duplicates: [], employee_performance: [],
  linkedin_metrics: { prospects_added: 12, requests_sent: 40, accepted: 14, messages_sent: 11, replies: 4, meetings_booked: 1, in_pipeline: 120, by_stage: [], by_person: [] },
  finance_overview: { invested_paise: 1000000, returns_paise: 300000, expenses_paise: 1500000, balance_paise: -200000, return_on_investment_pct: 30.0, entries: 3, by_category: [{ category: 'Software & tools', amount_paise: 1500000 }], by_month: [{ month: '2026-11', invested_paise: 1000000, returns_paise: 300000, expenses_paise: 1500000 }] },
  attendance_summary: [{ profile_id: INTERN, full_name: 'Test Intern', seconds_worked: 19800, days_present: 3, sessions: 4, checked_in_now: true, since: iso(-95), looks_forgotten: false }],
  check_invitation: [{ valid: true, reason: null, role_name: 'Sales intern', email: null }],
}

function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64url') }
const exp = Math.floor(now / 1000) + 3600
const session = {
  access_token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: FOUNDER, role: 'authenticated', exp, aud: 'authenticated' })}.sig`,
  refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp,
  user: { id: FOUNDER, aud: 'authenticated', role: 'authenticated', email: 'founder@example.test', app_metadata: {}, user_metadata: {}, created_at: iso(-9000) },
}

async function mockSupabase(page) {
  await page.route('**/mock.supabase.test/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname.startsWith('/auth/v1/user')) return route.fulfill({ json: session.user })
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: session })
    if (url.pathname.startsWith('/storage/')) return route.fulfill({ json: {} })
    const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)/)
    if (!m) return route.fulfill({ status: 404, json: { message: 'not mocked' } })
    let body = m[1] ? RPC[m[2]] ?? null : TABLES[m[2]] ?? []
    if (!m[1] && Array.isArray(body)) {
      const idEq = url.searchParams.get('id')
      if (idEq && idEq.startsWith('eq.')) body = body.filter((r) => r.id === idEq.slice(3))
    }
    const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (single) body = Array.isArray(body) ? body[0] ?? null : body
    const n = Array.isArray(body) ? body.length : 1
    return route.fulfill({ status: 200, headers: { 'content-range': `0-${Math.max(0, n - 1)}/${n}`, 'access-control-expose-headers': 'content-range' }, json: req.method() === 'HEAD' ? undefined : body })
  })
}

const SCREENS = [
  ['login', '/login', false],
  ['register', '/register', false],
  ['dashboard', '/', true],
  ['leads', '/leads', true],
  ['leads-called', '/leads', true, null, async (page) => { await page.getByRole('button', { name: /I called/ }).first().click(); await page.getByRole('button', { name: 'Not attended' }).click(); await page.waitForSelector('text=When did you call?', { timeout: 3000 }) }],
  ['lead-detail', `/leads/${leads[0].id}`, true],
  ['lead-new', '/leads/new', true],
  ['import', '/leads/import', true],
  ['calls', '/calls', true],
  ['queue', '/queue', true],
  ['inbox', '/inbox', true],
  ['team-activity', '/team-activity', true],
  ['log-several', '/calls', true, null, async (page) => { await page.getByRole('button', { name: 'Log several calls' }).click(); await page.waitForSelector('text=Add another call', { timeout: 3000 }) }],
  ['settings-alerts', '/settings', true, null, async (page) => { await page.getByRole('tab', { name: /Alerts/ }).click(); await page.waitForSelector('text=one-time setup', { timeout: 3000 }) }],
  ['notifications', '/notifications', true],
  ['follow-ups', '/follow-ups', true],
  ['tasks', '/tasks', true],
  ['tasks-board', '/tasks?layout=board', true],
  ['leads-board', '/leads?view=board', true],
  ['radar', '/radar', true],
  ['radar-locked', '/radar', true, ['leads.view', 'calls.log', 'tasks.create'], async (page) => { await page.getByRole('button', { name: 'Ask for access' }).click(); await page.waitForSelector('text=Why do you need it?', { timeout: 3000 }) }],
  ['linkedin', '/linkedin', true],
  ['linkedin-list', '/linkedin?view=list', true],
  ['linkedin-new', '/linkedin/new', true],
  ['linkedin-lead', '/leads/a0000000-0000-4000-8000-0000000000li', true],
  ['import-linkedin', '/leads/import?channel=linkedin', true],
  ['fuel', '/fuel', true],
  ['invoices', '/invoices', true],
  ['invoice-new', '/invoices/new', true],
  ['invoice-detail', '/invoices/in1', true],
  ['invoice-print', '/invoices/in1/print', true],
  ['money', '/money', true],
  ['attendance', '/attendance', true],
  ['task-detail', '/tasks/t1', true],
  ['people', '/people', true],
  ['person', `/people/${INTERN}`, true],
  ['reports', '/reports', true],
  ['settings', '/settings', true],
  ['settings-roles', '/settings', true, null, async (page) => { await page.getByRole('tab', { name: 'Roles & permissions' }).click(); await page.waitForSelector('text=Default department for this role', { timeout: 3000 }) }],
  ['me', '/me', true],
  ['me-ask', '/me', true, null, async (page) => { await page.waitForSelector('text=Need more access?', { timeout: 3000 }) }],
  ['people-invite', '/people', true, null, async (page) => { await page.getByRole('button', { name: 'Invite' }).click(); await page.waitForSelector('text=Add a new department', { state: 'attached', timeout: 3000 }); const dept = await page.locator('select').filter({ hasText: 'Add a new department' }).inputValue(); if (dept !== 'Sales') throw new Error('department did not default to the role default (got ' + dept + ')') }],
]

;(async () => {
  const browser = await chromium.launch()
  const failures = []
  for (const [label, ctxOpts] of [['mobile', { ...devices['Pixel 7'] }], ['desktop', { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 }]]) {
    for (const [name, path, authed, permsOverride, after] of SCREENS) {
      if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue
      const ctx = await browser.newContext(ctxOpts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text()) })
      await mockSupabase(page)
      if (authed) await page.addInitScript((s) => localStorage.setItem('sb-mock-auth-token', JSON.stringify(s)), session)
      const savedPerms = RPC.my_permissions
      if (permsOverride) RPC.my_permissions = permsOverride
      await page.goto(BASE + path, { waitUntil: 'networkidle' })
      await page.waitForTimeout(400)
      let interaction = null
      if (after) { try { await after(page); await page.waitForTimeout(250) } catch (e) { interaction = String(e.message).split('\n')[0] } }
      RPC.my_permissions = savedPerms
      const h1 = await page.locator('h1').first().textContent({ timeout: 5000 }).catch(() => null)
      const radarLeak = name === 'radar-locked' ? await page.getByText('Founder Radar').count() : 0
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: true }) }
      const problems = []
      if (!h1 && name !== 'radar-locked') problems.push('no <h1> rendered')
      if (interaction) problems.push('interaction failed: ' + interaction)
      if (radarLeak && (await page.locator('nav a', { hasText: 'Founder Radar' }).count())) problems.push('Radar link visible to a restricted user')
      if (overflow > 1) problems.push(`horizontal overflow ${overflow}px`)
      if (errors.length) problems.push(`errors: ${errors.join(' | ')}`)
      console.log(`${problems.length ? 'FAIL' : 'ok  '} ${label.padEnd(7)} ${name.padEnd(12)} h1="${(h1 || '').trim().slice(0, 40)}"${problems.length ? ' — ' + problems.join('; ') : ''}`)
      if (problems.length) failures.push(`${label}/${name}`)
      await ctx.close()
    }
  }
  await browser.close()
  if (failures.length) { console.error(`\n${failures.length} screen(s) failed: ${failures.join(', ')}`); process.exit(1) }
  console.log('\nAll screens rendered without errors or horizontal overflow.')
})()
