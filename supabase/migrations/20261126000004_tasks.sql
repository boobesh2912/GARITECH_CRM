-- =====================================================================
-- Gari Tech HQ — 0004 Tasks, approvals, reviews, recurrence, notifications
-- =====================================================================

create type public.task_status as enum (
  'awaiting_approval',   -- proposed cross-employee assignment, not yet active
  'assignment_rejected', -- proposal rejected; never became active
  'not_started', 'in_progress', 'submitted', 'revision_required',
  'approved', 'completed', 'blocked', 'cancelled'
);
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');

-- ---------------------------------------------------------------------
-- Notifications (in-app)
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

create or replace function public.notify(
  p_recipient uuid, p_kind text, p_title text, p_body text default null, p_link text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = auth.uid() then return; end if;
  insert into public.notifications (recipient_id, kind, title, body, link)
  values (p_recipient, p_kind, left(p_title, 200), left(p_body, 1000), p_link);
end $$;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

-- Notify everyone holding a permission (founder included).
create or replace function public.notify_permission_holders(
  p_permission text, p_kind text, p_title text, p_body text default null, p_link text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select p.id from public.profiles p join public.roles ro on ro.id = p.role_id
    where p.status = 'active'
      and (ro.is_founder or exists (select 1 from public.role_permissions rp
                                    where rp.role_id = ro.id and rp.permission_key = p_permission))
  loop
    perform public.notify(r.id, p_kind, p_title, p_body, p_link);
  end loop;
end $$;
revoke execute on function public.notify_permission_holders(text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Recurring task templates
-- ---------------------------------------------------------------------
create table public.task_recurrences (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 10000),
  expected_output text check (expected_output is null or length(expected_output) <= 4000),
  assignee_id uuid not null references public.profiles (id),
  created_by uuid not null references public.profiles (id) default auth.uid(),
  priority public.task_priority not null default 'medium',
  requires_review boolean not null default true,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  interval_count int not null default 1 check (interval_count between 1 and 52),
  weekdays int[] check (weekdays is null or weekdays <@ array[1,2,3,4,5,6,7]), -- ISO: 1=Mon … 7=Sun
  day_of_month int check (day_of_month is null or day_of_month between 1 and 31),
  due_time time not null default '18:00',
  timezone text not null default 'Asia/Kolkata',
  start_date date not null,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create trigger task_recurrences_updated_at before update on public.task_recurrences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 10000),
  expected_output text check (expected_output is null or length(expected_output) <= 4000),
  created_by uuid not null references public.profiles (id) default auth.uid(),
  assignee_id uuid not null references public.profiles (id),
  reviewer_id uuid references public.profiles (id),
  related_lead_id uuid references public.leads (id) on delete set null,
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'not_started',
  requires_review boolean not null default true,
  start_date date,
  due_at timestamptz,
  submitted_at timestamptz,
  submission_note text check (submission_note is null or length(submission_note) <= 4000),
  submission_url text check (submission_url is null or length(submission_url) <= 1000),
  blocked_reason text check (blocked_reason is null or length(blocked_reason) <= 1000),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id),
  completed_at timestamptz,
  cancelled_at timestamptz,
  revision_count int not null default 0,
  recurrence_id uuid references public.task_recurrences (id) on delete set null,
  occurrence_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_assignee_idx on public.tasks (assignee_id, status);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_status_idx on public.tasks (status);
create index tasks_due_idx on public.tasks (due_at);
create index tasks_lead_idx on public.tasks (related_lead_id);
-- Idempotent recurring generation.
create unique index tasks_recurrence_occurrence_uq on public.tasks (recurrence_id, occurrence_date)
  where recurrence_id is not null;
create trigger tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

create table public.task_assignment_requests (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  requested_by uuid not null references public.profiles (id),
  proposed_assignee_id uuid not null references public.profiles (id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now()
);
create index task_assignment_requests_status_idx on public.task_assignment_requests (status, created_at);
create unique index task_assignment_requests_one_pending on public.task_assignment_requests (task_id)
  where status = 'pending';

create table public.task_reviews (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  decision text not null check (decision in ('approved', 'revision_required')),
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now()
);
create index task_reviews_task_idx on public.task_reviews (task_id, created_at);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid not null references public.profiles (id) default auth.uid(),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (length(file_name) <= 255),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 26214400),
  uploaded_by uuid not null references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.task_status_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  from_status public.task_status,
  to_status public.task_status not null,
  changed_by uuid references public.profiles (id),
  note text,
  created_at timestamptz not null default now()
);
create index task_status_history_task_idx on public.task_status_history (task_id, created_at);

create or replace function public.tasks_record_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null and not exists (select 1 from public.profiles where id = v_uid) then v_uid := null; end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by, note)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, v_uid,
            nullif(current_setting('app.task_note', true), ''));
  end if;
  return null;
end $$;
create trigger tasks_status_history_trg after insert or update on public.tasks
  for each row execute function public.tasks_record_status();

-- ---------------------------------------------------------------------
-- Visibility helper
-- ---------------------------------------------------------------------
create or replace function public.can_view_task(p_task_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and (public.has_permission('tasks.view_all')
           or t.created_by = auth.uid()
           -- A proposed assignee only sees the task once the assignment is approved.
           or ((t.assignee_id = auth.uid() or t.reviewer_id = auth.uid())
               and t.status not in ('awaiting_approval', 'assignment_rejected'))
           or (t.status = 'awaiting_approval' and public.has_permission('tasks.approve_assignments'))
           or (t.status = 'submitted' and public.has_permission('tasks.review')))
  )
$$;

create or replace function public.can_manage_task(p_created_by uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and (p_created_by = auth.uid() or public.has_permission('tasks.manage'))
$$;

-- ---------------------------------------------------------------------
-- Task workflow RPCs
-- ---------------------------------------------------------------------
create or replace function public.create_task(
  p_title text,
  p_assignee_id uuid,
  p_description text default null,
  p_expected_output text default null,
  p_priority public.task_priority default 'medium',
  p_due_at timestamptz default null,
  p_start_date date default null,
  p_requires_review boolean default true,
  p_reviewer_id uuid default null,
  p_related_lead_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_needs_approval boolean;
  v_creator_name text;
begin
  if not public.has_permission('tasks.create') then
    raise exception 'You do not have permission to create tasks.' using errcode = '42501';
  end if;
  if p_title is null or trim(p_title) = '' then
    raise exception 'A task title is required.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_assignee_id and status = 'active') then
    raise exception 'Tasks can only be assigned to active employees.' using errcode = '22023';
  end if;
  if p_reviewer_id is not null and not exists (select 1 from public.profiles where id = p_reviewer_id and status = 'active') then
    raise exception 'Reviewer must be an active employee.' using errcode = '22023';
  end if;
  if p_related_lead_id is not null and not public.has_permission('leads.view') then
    raise exception 'You cannot link a lead you cannot view.' using errcode = '42501';
  end if;

  v_needs_approval := p_assignee_id <> v_uid and not public.has_permission('tasks.assign');

  insert into public.tasks (title, description, expected_output, created_by, assignee_id, reviewer_id,
                            related_lead_id, priority, status, requires_review, start_date, due_at)
  values (trim(p_title), nullif(trim(p_description), ''), nullif(trim(p_expected_output), ''), v_uid, p_assignee_id,
          p_reviewer_id, p_related_lead_id, coalesce(p_priority, 'medium'),
          case when v_needs_approval then 'awaiting_approval'::public.task_status else 'not_started'::public.task_status end,
          coalesce(p_requires_review, true), p_start_date, p_due_at)
  returning id into v_id;

  select full_name into v_creator_name from public.profiles where id = v_uid;
  if v_needs_approval then
    insert into public.task_assignment_requests (task_id, requested_by, proposed_assignee_id)
    values (v_id, v_uid, p_assignee_id);
    perform public.notify_permission_holders('tasks.approve_assignments', 'task.approval_requested',
      'Assignment approval needed', v_creator_name || ' proposed "' || trim(p_title) || '"', '/tasks/' || v_id);
  else
    perform public.notify(p_assignee_id, 'task.assigned', 'New task assigned',
      v_creator_name || ' assigned you "' || trim(p_title) || '"', '/tasks/' || v_id);
  end if;
  return v_id;
end $$;

create or replace function public.decide_task_assignment(p_request_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_req public.task_assignment_requests;
  v_task public.tasks;
begin
  if not public.has_permission('tasks.approve_assignments') then
    raise exception 'You do not have permission to approve assignments.' using errcode = '42501';
  end if;
  select * into v_req from public.task_assignment_requests where id = p_request_id for update;
  if v_req.id is null then raise exception 'Request not found.' using errcode = '22023'; end if;
  if v_req.status <> 'pending' then raise exception 'This request has already been decided.' using errcode = '22023'; end if;
  if not p_approve and (p_reason is null or trim(p_reason) = '') then
    raise exception 'Please give a reason for rejecting the assignment.' using errcode = '22023';
  end if;
  select * into v_task from public.tasks where id = v_req.task_id for update;

  update public.task_assignment_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      decided_by = auth.uid(), decided_at = now(), decision_reason = nullif(trim(p_reason), '')
  where id = p_request_id;

  perform set_config('app.task_note', coalesce(p_reason, ''), true);
  update public.tasks
  set status = case when p_approve then 'not_started'::public.task_status else 'assignment_rejected'::public.task_status end
  where id = v_task.id;
  perform set_config('app.task_note', '', true);

  perform public.log_audit(case when p_approve then 'task.assignment_approved' else 'task.assignment_rejected' end,
    'task', v_task.id, jsonb_build_object('request_id', p_request_id, 'assignee', v_req.proposed_assignee_id, 'reason', p_reason));

  perform public.notify(v_req.requested_by, 'task.assignment_decided',
    case when p_approve then 'Assignment approved' else 'Assignment rejected' end,
    '"' || v_task.title || '"' || coalesce(' — ' || nullif(trim(p_reason), ''), ''), '/tasks/' || v_task.id);
  if p_approve then
    perform public.notify(v_req.proposed_assignee_id, 'task.assigned', 'New task assigned',
      '"' || v_task.title || '"', '/tasks/' || v_task.id);
  end if;
end $$;

create or replace function public.update_task_progress(p_task_id uuid, p_status public.task_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks;
begin
  select * into v from public.tasks where id = p_task_id for update;
  if v.id is null or not public.can_view_task(p_task_id) then
    raise exception 'Task not found.' using errcode = '22023';
  end if;
  if v.assignee_id <> auth.uid() and not public.has_permission('tasks.manage') then
    raise exception 'Only the assignee can update progress.' using errcode = '42501';
  end if;
  if p_status not in ('not_started', 'in_progress', 'blocked') then
    raise exception 'Use submit or review actions for that status.' using errcode = '22023';
  end if;
  if v.status not in ('not_started', 'in_progress', 'blocked', 'revision_required') then
    raise exception 'This task cannot be updated in its current state.' using errcode = '22023';
  end if;
  if p_status = 'blocked' and (p_note is null or trim(p_note) = '') then
    raise exception 'Please describe what is blocking the task.' using errcode = '22023';
  end if;
  perform set_config('app.task_note', coalesce(p_note, ''), true);
  update public.tasks
  set status = p_status, blocked_reason = case when p_status = 'blocked' then trim(p_note) end
  where id = p_task_id;
  perform set_config('app.task_note', '', true);
  if p_status = 'blocked' then
    perform public.notify(v.created_by, 'task.blocked', 'Task blocked', '"' || v.title || '": ' || trim(p_note), '/tasks/' || v.id);
  end if;
end $$;

create or replace function public.submit_task(p_task_id uuid, p_note text default null, p_url text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks; v_name text;
begin
  select * into v from public.tasks where id = p_task_id for update;
  if v.id is null or not public.can_view_task(p_task_id) then
    raise exception 'Task not found.' using errcode = '22023';
  end if;
  if v.assignee_id <> auth.uid() then
    raise exception 'Only the assignee can submit this task.' using errcode = '42501';
  end if;
  if v.status not in ('not_started', 'in_progress', 'revision_required', 'blocked') then
    raise exception 'This task cannot be submitted in its current state.' using errcode = '22023';
  end if;
  if p_url is not null and trim(p_url) <> '' and trim(p_url) !~* '^https?://' then
    raise exception 'Submission link must start with http:// or https://' using errcode = '22023';
  end if;
  perform set_config('app.task_note', coalesce(p_note, ''), true);
  update public.tasks
  set status = case when v.requires_review then 'submitted'::public.task_status else 'completed'::public.task_status end,
      submitted_at = now(), submission_note = nullif(trim(p_note), ''), submission_url = nullif(trim(p_url), ''),
      completed_at = case when v.requires_review then null else now() end,
      blocked_reason = null
  where id = p_task_id;
  perform set_config('app.task_note', '', true);
  select full_name into v_name from public.profiles where id = auth.uid();
  if v.requires_review then
    if v.reviewer_id is not null then
      perform public.notify(v.reviewer_id, 'task.submitted', 'Submission awaiting review',
        v_name || ' submitted "' || v.title || '"', '/tasks/' || v.id);
    else
      perform public.notify_permission_holders('tasks.review', 'task.submitted', 'Submission awaiting review',
        v_name || ' submitted "' || v.title || '"', '/tasks/' || v.id);
    end if;
  end if;
end $$;

create or replace function public.review_task(p_task_id uuid, p_approve boolean, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks;
begin
  if not public.has_permission('tasks.review') then
    raise exception 'You do not have permission to review tasks.' using errcode = '42501';
  end if;
  select * into v from public.tasks where id = p_task_id for update;
  if v.id is null then raise exception 'Task not found.' using errcode = '22023'; end if;
  if v.status <> 'submitted' then
    raise exception 'Only submitted tasks can be reviewed.' using errcode = '22023';
  end if;
  if v.assignee_id = auth.uid() and not public.has_permission('tasks.review_own') then
    raise exception 'You cannot approve your own work.' using errcode = '42501';
  end if;
  if v.reviewer_id is not null and v.reviewer_id <> auth.uid() and not public.is_founder() then
    raise exception 'This task has a designated reviewer.' using errcode = '42501';
  end if;
  if not p_approve and (p_notes is null or trim(p_notes) = '') then
    raise exception 'Please explain what needs to be revised.' using errcode = '22023';
  end if;

  insert into public.task_reviews (task_id, reviewer_id, decision, notes)
  values (p_task_id, auth.uid(), case when p_approve then 'approved' else 'revision_required' end, nullif(trim(p_notes), ''));

  perform set_config('app.task_note', coalesce(p_notes, ''), true);
  update public.tasks
  set status = case when p_approve then 'approved'::public.task_status else 'revision_required'::public.task_status end,
      approved_at = case when p_approve then now() end,
      approved_by = case when p_approve then auth.uid() end,
      revision_count = revision_count + case when p_approve then 0 else 1 end
  where id = p_task_id;
  perform set_config('app.task_note', '', true);

  perform public.log_audit(case when p_approve then 'task.approved' else 'task.revision_requested' end,
    'task', p_task_id, jsonb_build_object('notes', p_notes));
  perform public.notify(v.assignee_id, case when p_approve then 'task.approved' else 'task.revision_requested' end,
    case when p_approve then 'Work approved' else 'Revision requested' end,
    '"' || v.title || '"' || coalesce(' — ' || nullif(trim(p_notes), ''), ''), '/tasks/' || v.id);
end $$;

-- Close out approved work (e.g. once it is delivered/published).
create or replace function public.complete_task(p_task_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks;
begin
  select * into v from public.tasks where id = p_task_id for update;
  if v.id is null or not public.can_view_task(p_task_id) then
    raise exception 'Task not found.' using errcode = '22023';
  end if;
  if v.status <> 'approved' then
    raise exception 'Only approved tasks can be marked completed.' using errcode = '22023';
  end if;
  if v.assignee_id <> auth.uid() and v.approved_by is distinct from auth.uid()
     and not public.has_permission('tasks.manage') then
    raise exception 'You cannot complete this task.' using errcode = '42501';
  end if;
  update public.tasks set status = 'completed', completed_at = now() where id = p_task_id;
end $$;

create or replace function public.cancel_task(p_task_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks;
begin
  select * into v from public.tasks where id = p_task_id for update;
  if v.id is null or not public.can_view_task(p_task_id) then
    raise exception 'Task not found.' using errcode = '22023';
  end if;
  if not public.can_manage_task(v.created_by) then
    raise exception 'Only the task creator can cancel this task.' using errcode = '42501';
  end if;
  if v.status in ('approved', 'completed', 'cancelled', 'assignment_rejected') then
    raise exception 'This task is already closed.' using errcode = '22023';
  end if;
  perform set_config('app.task_note', coalesce(p_reason, ''), true);
  update public.tasks set status = 'cancelled', cancelled_at = now() where id = p_task_id;
  perform set_config('app.task_note', '', true);
  update public.task_assignment_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
    decision_reason = 'Task cancelled' where task_id = p_task_id and status = 'pending';
  perform public.notify(v.assignee_id, 'task.cancelled', 'Task cancelled', '"' || v.title || '"', '/tasks/' || v.id);
end $$;

-- ---------------------------------------------------------------------
-- Recurrence generation (idempotent — safe to call repeatedly / on retry)
-- ---------------------------------------------------------------------
create or replace function public.recurrence_occurs_on(r public.task_recurrences, d date)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  v_last_dom int;
begin
  if d < r.start_date or (r.end_date is not null and d > r.end_date) then return false; end if;
  if r.frequency = 'daily' then
    return ((d - r.start_date) % r.interval_count) = 0;
  elsif r.frequency = 'weekly' then
    if (((d - r.start_date) / 7) % r.interval_count) <> 0 then return false; end if;
    return extract(isodow from d)::int = any (coalesce(r.weekdays, array[extract(isodow from r.start_date)::int]));
  else
    if ((extract(year from d)::int * 12 + extract(month from d)::int)
        - (extract(year from r.start_date)::int * 12 + extract(month from r.start_date)::int)) % r.interval_count <> 0 then
      return false;
    end if;
    v_last_dom := extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int;
    return extract(day from d)::int = least(coalesce(r.day_of_month, extract(day from r.start_date)::int), v_last_dom);
  end if;
end $$;

create or replace function public.generate_recurring_tasks(p_until date default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  r public.task_recurrences;
  d date;
  v_until date;
  v_from date;
  v_count int := 0;
  v_rows int;
begin
  if auth.uid() is not null and not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  for r in select * from public.task_recurrences where is_active loop
    v_until := least(coalesce(p_until, (now() at time zone r.timezone)::date),
                     (now() at time zone r.timezone)::date + 1,
                     coalesce(r.end_date, 'infinity'::date));
    -- Look back at most 7 days so a long gap does not flood the task list.
    v_from := greatest(r.start_date, (now() at time zone r.timezone)::date - 7);
    d := v_from;
    while d <= v_until loop
      if public.recurrence_occurs_on(r, d)
         and exists (select 1 from public.profiles where id = r.assignee_id and status = 'active') then
        insert into public.tasks (title, description, expected_output, created_by, assignee_id, priority, status,
                                  requires_review, start_date, due_at, recurrence_id, occurrence_date)
        values (r.title, r.description, r.expected_output, r.created_by, r.assignee_id, r.priority, 'not_started',
                r.requires_review, d, (d + r.due_time) at time zone r.timezone, r.id, d)
        on conflict (recurrence_id, occurrence_date) where recurrence_id is not null do nothing;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end if;
      d := d + 1;
    end loop;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.task_recurrences enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignment_requests enable row level security;
alter table public.task_reviews enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_attachments enable row level security;
alter table public.task_status_history enable row level security;

revoke all on public.notifications, public.task_recurrences, public.tasks, public.task_assignment_requests,
  public.task_reviews, public.task_comments, public.task_attachments, public.task_status_history from anon;
revoke insert, update, delete, truncate on public.tasks, public.task_assignment_requests, public.task_reviews,
  public.task_status_history, public.notifications from authenticated;
revoke update, delete, truncate on public.task_comments from authenticated;
revoke update, truncate on public.task_attachments from authenticated;
-- Creators may edit descriptive fields; status/assignee change only via RPCs.
grant update (title, description, expected_output, priority, due_at, start_date, related_lead_id) on public.tasks to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_read on public.notifications for select to authenticated
  using (recipient_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

create policy tasks_read on public.tasks for select to authenticated using (public.can_view_task(id));
create policy tasks_update on public.tasks for update to authenticated
  using (public.can_manage_task(created_by) and status not in ('approved', 'completed', 'cancelled', 'assignment_rejected'))
  with check (public.can_manage_task(created_by));

create policy task_requests_read on public.task_assignment_requests for select to authenticated
  using (requested_by = auth.uid() or proposed_assignee_id = auth.uid()
         or public.has_permission('tasks.approve_assignments') or public.has_permission('tasks.view_all'));

create policy task_reviews_read on public.task_reviews for select to authenticated using (public.can_view_task(task_id));
create policy task_history_read on public.task_status_history for select to authenticated using (public.can_view_task(task_id));

create policy task_comments_read on public.task_comments for select to authenticated using (public.can_view_task(task_id));
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (author_id = auth.uid() and public.can_view_task(task_id));

create policy task_attachments_read on public.task_attachments for select to authenticated using (public.can_view_task(task_id));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_view_task(task_id)
              and storage_path like task_id::text || '/%');
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (uploaded_by = auth.uid() and public.can_view_task(task_id));

create policy recurrences_read on public.task_recurrences for select to authenticated
  using (public.is_active_user() and (assignee_id = auth.uid() or created_by = auth.uid()
         or public.has_permission('tasks.view_all')));
create policy recurrences_insert on public.task_recurrences for insert to authenticated
  with check (created_by = auth.uid() and public.has_permission('tasks.create')
              and (assignee_id = auth.uid() or public.has_permission('tasks.assign')));
create policy recurrences_update on public.task_recurrences for update to authenticated
  using (public.can_manage_task(created_by))
  with check (public.can_manage_task(created_by)
              and (assignee_id = auth.uid() or public.has_permission('tasks.assign')));

revoke execute on function public.create_task(text, uuid, text, text, public.task_priority, timestamptz, date, boolean, uuid, uuid) from public, anon;
revoke execute on function public.decide_task_assignment(uuid, boolean, text) from public, anon;
revoke execute on function public.update_task_progress(uuid, public.task_status, text) from public, anon;
revoke execute on function public.submit_task(uuid, text, text) from public, anon;
revoke execute on function public.review_task(uuid, boolean, text) from public, anon;
revoke execute on function public.complete_task(uuid) from public, anon;
revoke execute on function public.cancel_task(uuid, text) from public, anon;
revoke execute on function public.generate_recurring_tasks(date) from public, anon;
