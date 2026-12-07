/**
 * Row types for the tables the UI reads. Hand-maintained to match
 * supabase/migrations. Regenerate or update when migrations change
 * (`supabase gen types typescript` can replace this once a project exists).
 */

export type EmploymentStatus = 'invited' | 'pending_approval' | 'active' | 'paused' | 'completed' | 'exited'

export type Permission =
  | 'dashboard.view_team' | 'reports.view'
  | 'leads.view' | 'leads.create' | 'leads.edit' | 'leads.edit_all' | 'leads.assign' | 'leads.archive'
  | 'leads.import' | 'leads.export' | 'calls.log' | 'calls.log_for_others' | 'followups.manage_all'
  | 'tasks.create' | 'tasks.assign' | 'tasks.approve_assignments' | 'tasks.review' | 'tasks.review_own'
  | 'tasks.view_all' | 'tasks.manage'
  | 'employees.view' | 'employees.manage' | 'employees.private' | 'invitations.manage'
  | 'settings.manage' | 'audit.view'
  | 'finance.view' | 'finance.manage' | 'announcements.post' | 'attendance.view_team' | 'access.manage' | 'radar.view' | 'invoices.manage' | 'motivation.manage'

export interface Role {
  id: string
  key: string
  name: string
  description: string | null
  is_founder: boolean
  is_system: boolean
  default_department: string | null
}

export interface PermissionRow {
  key: Permission
  category: string
  description: string
}

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  avatar_url: string | null
  role_id: string
  status: EmploymentStatus
  designation: string | null
  department: string | null
  approved_at: string | null
  created_at: string
  role?: Pick<Role, 'id' | 'key' | 'name' | 'is_founder'> | null
}

export interface Invitation {
  id: string
  code_hint: string
  email: string | null
  role_id: string
  designation: string | null
  department: string | null
  note: string | null
  created_at: string
  expires_at: string
  used_at: string | null
  used_by: string | null
  revoked_at: string | null
  joining_date: string | null
  end_date: string | null
  engagement_type: string | null
  role?: Pick<Role, 'name'> | null
}

export interface EmployeeDetails {
  profile_id: string
  joining_date: string | null
  end_date: string | null
  engagement_type: string | null
  duration_label: string | null
  private_notes: string | null
}

export interface StipendChange {
  id: string
  profile_id: string
  amount_paise: number
  currency: string
  frequency: 'monthly' | 'weekly' | 'one_time' | 'unpaid'
  effective_from: string
  note: string | null
  created_at: string
}

export type LookupKind = 'lead_source' | 'industry' | 'service' | 'rejection_reason' | 'lost_reason' | 'department'

export interface LookupValue {
  id: string
  kind: LookupKind
  label: string
  sort_order: number
  is_active: boolean
}

export interface PipelineStage {
  key: string
  label: string
  sort_order: number
  is_closed: boolean
  is_won: boolean
  channels: Array<'call' | 'linkedin'>
}

export interface CallOutcome {
  key: string
  label: string
  sort_order: number
  is_connected: boolean
  asks_reason: boolean
  suggested_stage: string | null
  is_active: boolean
}

export type InterestLevel = 'unknown' | 'low' | 'medium' | 'high'

export interface Lead {
  id: string
  business_name: string
  contact_person: string | null
  phone: string | null
  alt_phone: string | null
  email: string | null
  website: string | null
  instagram_url: string | null
  linkedin_url: string | null
  other_links: string | null
  address: string | null
  city: string | null
  service_area: string | null
  industry_id: string | null
  source_id: string | null
  stage_key: string
  interest_level: InterestLevel
  service_interest: string[]
  requirement: string | null
  estimated_value_paise: number | null
  notes: string | null
  lost_reason: string | null
  do_not_contact: boolean
  last_contacted_at: string | null
  last_call_at: string | null
  last_call_outcome: string | null
  last_caller_id: string | null
  next_follow_up_at: string | null
  owner_id: string | null
  created_by: string
  archived_at: string | null
  created_at: string
  updated_at: string
  channel: 'call' | 'linkedin'
  headline: string | null
  company: string | null
  call_priority: 1 | 2 | 3 | null
  call_order: number | null
  rating: number | null
  review_count: number | null
  maps_url: string | null
  place_id: string | null
  external_id: string | null
}

export interface DuplicateMatch {
  id: string
  business_name: string
  city: string | null
  phone: string | null
  email: string | null
  website: string | null
  stage_key: string
  owner_id: string | null
  archived_at: string | null
  created_at: string
  match_reasons: Array<'phone' | 'email' | 'website' | 'linkedin' | 'name_location'>
}

export interface LeadAssignment {
  id: string
  lead_id: string
  from_owner_id: string | null
  to_owner_id: string | null
  assigned_by: string | null
  note: string | null
  created_at: string
}

export interface LeadStageChange {
  id: string
  from_stage: string | null
  to_stage: string
  changed_by: string | null
  created_at: string
}

export interface CallActivity {
  id: string
  lead_id: string
  caller_id: string
  called_at: string
  outcome_key: string
  duration_seconds: number | null
  notes: string | null
  next_action: string | null
  rejection_reason_id: string | null
  stage_before: string | null
  stage_after: string | null
  follow_up_id: string | null
  created_at: string
}

export type FollowUpStatus = 'pending' | 'completed' | 'rescheduled' | 'cancelled'

export interface FollowUp {
  id: string
  lead_id: string
  call_id: string | null
  owner_id: string
  created_by: string
  due_at: string
  note: string | null
  status: FollowUpStatus
  completed_at: string | null
  completed_by: string | null
  outcome_note: string | null
  rescheduled_from: string | null
  created_at: string
  lead?: Pick<Lead, 'id' | 'business_name' | 'phone' | 'contact_person' | 'stage_key' | 'city'> | null
}

export type TaskStatus =
  | 'awaiting_approval' | 'assignment_rejected' | 'not_started' | 'in_progress' | 'submitted'
  | 'revision_required' | 'approved' | 'completed' | 'blocked' | 'cancelled'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface Task {
  id: string
  title: string
  description: string | null
  expected_output: string | null
  created_by: string
  assignee_id: string
  reviewer_id: string | null
  related_lead_id: string | null
  priority: TaskPriority
  status: TaskStatus
  requires_review: boolean
  start_date: string | null
  due_at: string | null
  submitted_at: string | null
  submission_note: string | null
  submission_url: string | null
  blocked_reason: string | null
  approved_at: string | null
  approved_by: string | null
  completed_at: string | null
  revision_count: number
  recurrence_id: string | null
  occurrence_date: string | null
  created_at: string
  updated_at: string
  related_lead?: Pick<Lead, 'id' | 'business_name'> | null
}

export interface TaskAssignmentRequest {
  id: string
  task_id: string
  requested_by: string
  proposed_assignee_id: string
  status: 'pending' | 'approved' | 'rejected'
  decided_by: string | null
  decided_at: string | null
  decision_reason: string | null
  created_at: string
  task?: Pick<Task, 'id' | 'title' | 'description' | 'due_at' | 'priority'> | null
}

export interface TaskReview {
  id: string
  task_id: string
  reviewer_id: string
  decision: 'approved' | 'revision_required'
  notes: string | null
  created_at: string
}

export interface TaskComment {
  id: string
  task_id: string
  author_id: string
  body: string
  created_at: string
}

export interface TaskStatusChange {
  id: string
  from_status: TaskStatus | null
  to_status: TaskStatus
  changed_by: string | null
  note: string | null
  created_at: string
}

export interface TaskAttachment {
  id: string
  task_id: string
  storage_path: string
  file_name: string
  mime_type: string | null
  size_bytes: number | null
  uploaded_by: string
  created_at: string
}

export interface TaskRecurrence {
  id: string
  title: string
  description: string | null
  expected_output: string | null
  assignee_id: string
  created_by: string
  priority: TaskPriority
  requires_review: boolean
  frequency: 'daily' | 'weekly' | 'monthly'
  interval_count: number
  weekdays: number[] | null
  day_of_month: number | null
  due_time: string
  start_date: string
  end_date: string | null
  is_active: boolean
}

export interface AppNotification {
  id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  read_at: string | null
  created_at: string
}

export interface AuditLog {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
}

export interface DashboardMetrics {
  period: { from: string; to: string; timezone: string; user_id: string | null }
  calls: {
    attempts: number
    unique_leads: number
    connected: number
    not_connected: number
    interested_leads: number
    meetings_booked: number
    wrong_numbers: number
    do_not_contact: number
    follow_ups_generated: number
    by_outcome: Array<{ key: string; label: string; is_connected: boolean; count: number }>
    rejection_reasons: Array<{ label: string; count: number }>
  }
  leads: {
    total: number
    added_in_period: number
    added_today: number
    unassigned: number
    by_stage: Array<{ key: string; label: string; count: number }>
  }
  follow_ups: {
    due_today: number
    overdue: number
    upcoming: number
    completed_in_period: number
    completed_on_time_in_period: number
  }
  tasks: {
    awaiting_approval: number
    pending: number
    in_progress: number
    submitted: number
    revision_required: number
    blocked: number
    overdue: number
    done_in_period: number
  }
  by_employee: Array<{
    id: string
    full_name: string
    attempts: number
    connected: number
    unique_leads: number
    interested_leads: number
    meetings_booked: number
    leads_added: number
  }>
}

export interface EmployeePerformanceRow {
  profile_id: string
  full_name: string
  role_name: string
  status: EmploymentStatus
  leads_added: number
  leads_owned: number
  leads_added_complete: number
  leads_added_with_duplicate_warning: number
  call_attempts: number
  connected_calls: number
  unique_leads_called: number
  interested_leads: number
  qualified_leads: number
  meetings_booked: number
  follow_ups_completed: number
  follow_ups_completed_on_time: number
  follow_ups_overdue: number
  tasks_assigned: number
  tasks_done: number
  tasks_done_on_time: number
  revisions_requested: number
  tasks_overdue: number
}

export interface FinanceEntry {
  id: string
  kind: 'investment' | 'return' | 'expense'
  amount_paise: number
  entry_date: string
  period_start: string | null
  category: string | null
  note: string | null
  created_by: string | null
  archived_at: string | null
}

export interface FinanceOverview {
  invested_paise: number
  returns_paise: number
  expenses_paise: number
  balance_paise: number
  return_on_investment_pct: number | null
  entries: number
  by_category: Array<{ category: string; amount_paise: number }>
  by_month: Array<{ month: string; invested_paise: number | null; returns_paise: number | null; expenses_paise: number | null }>
}

export interface Announcement {
  id: string
  kind: 'meeting' | 'link' | 'update'
  title: string
  body: string | null
  url: string | null
  starts_at: string | null
  audience: string[] | null
  pinned: boolean
  created_by: string
  created_at: string
}

export interface AttendanceSession {
  id: string
  profile_id: string
  checked_in_at: string
  checked_out_at: string | null
  work_note: string | null
  closed_by: string | null
}

export interface AttendanceRow {
  profile_id: string
  full_name: string
  seconds_worked: number
  days_present: number
  sessions: number
  checked_in_now: boolean | null
  since: string | null
  looks_forgotten: boolean
}

export type OutreachKind =
  | 'connection_request' | 'connection_accepted' | 'message_sent' | 'reply_received' | 'inmail' | 'comment' | 'profile_view' | 'meeting' | 'note'

export interface OutreachActivity {
  id: string
  lead_id: string
  actor_id: string | null
  occurred_at: string
  kind: OutreachKind
  notes: string | null
  stage_before: string | null
  stage_after: string | null
  follow_up_id: string | null
}

export interface LinkedInMetrics {
  prospects_added: number
  requests_sent: number
  accepted: number
  messages_sent: number
  replies: number
  meetings_booked: number
  in_pipeline: number
  by_stage: Array<{ key: string; label: string; count: number }>
  by_person: Array<{ id: string; full_name: string; requests_sent: number; accepted: number; messages_sent: number; replies: number; prospects_added: number }>
}

export interface UserGrant {
  id: string
  profile_id: string
  permission_key: Permission
  granted_by: string | null
  reason: string | null
  expires_at: string | null
  created_at: string
}

export interface AccessRequest {
  id: string
  requester_id: string
  permission_keys: Permission[]
  reason: string
  status: 'pending' | 'approved' | 'denied' | 'withdrawn'
  granted_keys: Permission[] | null
  grant_days: number | null
  decided_by: string | null
  decided_at: string | null
  decision_note: string | null
  created_at: string
}

export interface DailyProgress {
  calls_today: number
  outreach_today: number
  calls_this_week: number
  call_goal: number
  outreach_goal: number
  streak_days: number
  active_today: boolean
}

export interface Win { kind: 'meeting' | 'interested' | 'reply' | 'won' | 'task'; happened_at: string; who: string; what: string }

export interface FounderRadar {
  decisions: {
    access_requests: number; task_assignments: number; awaiting_review: number; pending_people: number
    unassigned_hot_leads: number; forgotten_checkouts: number
    internships_ending: Array<{ id: string; name: string; end_date: string; days_left: number }>
  }
  momentum: { calls_today: number; calls_yesterday: number; connected_today: number; leads_added_7d: number; linkedin_replies_7d: number; meetings_booked_7d: number }
  hot_stale: Array<{ id: string; name: string; stage_key: string; owner: string | null; days_quiet: number }>
  checked_in_now: Array<{ name: string; since: string }>
  money: { invested_paise: number; returns_paise: number; expenses_paise: number }
}
