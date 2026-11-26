import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Check, ClipboardCheck, Plus, Repeat, X } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { isPast } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useDirectory, useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Tabs } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { Task, TaskAssignmentRequest } from '@/types/db'
import { generateRecurringTasks, OPEN_STATUSES, useDecideAssignment, usePendingAssignmentRequests, useRecurrences, useTasks, type TaskView } from './api'
import { NewTaskDialog } from './NewTaskDialog'
import { RecurrenceDialog } from './RecurrenceDialog'
import { PriorityBadge, TaskStatusBadge } from './ui'

export function TasksPage() {
  const { profile, can } = useAuth()
  const [view, setView] = useState<TaskView>('mine')
  const [assignee, setAssignee] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [recOpen, setRecOpen] = useState(false)
  const canApprove = can('tasks.approve_assignments')
  const requests = usePendingAssignmentRequests(canApprove)
  const { data, isLoading, error, refetch } = useTasks(view, profile!.id, assignee)
  const { data: directory } = useDirectory()
  const nameOf = useNameOf()

  useEffect(() => { void generateRecurringTasks().then(() => refetch()) }, [refetch])

  const tabs: Array<{ value: TaskView; label: string }> = [
    { value: 'mine', label: 'My tasks' },
    { value: 'created', label: 'Created by me' },
  ]
  if (can('tasks.review')) tabs.push({ value: 'review', label: 'Review queue' })
  if (can('tasks.view_all')) tabs.push({ value: 'all', label: 'All open' })
  tabs.push({ value: 'done', label: 'Closed' })

  return (
    <div>
      <PageHeader title="Tasks" subtitle="Assign work, submit it, and get it reviewed."
        actions={<>
          {can('tasks.create') && <Button variant="secondary" onClick={() => setRecOpen(true)}><Repeat className="size-4" /> Recurring</Button>}
          {can('tasks.create') && <Button onClick={() => setNewOpen(true)}><Plus className="size-4" /> New task</Button>}
        </>} />

      {canApprove && (requests.data?.length ?? 0) > 0 && <ApprovalQueue requests={requests.data!} />}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={view} onChange={setView} items={tabs} />
        {view !== 'mine' && (can('tasks.view_all') || view === 'created') && (
          <Select aria-label="Filter by assignee" className="sm:w-56" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Anyone</option>
            {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
        )}
      </div>

      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> :
          !data?.length ? (
            <EmptyState icon={<ClipboardCheck className="size-6" />}
              title={view === 'mine' ? 'No open tasks assigned to you' : view === 'review' ? 'Nothing waiting for review' : 'No tasks here'}
              action={can('tasks.create') && view !== 'review' ? <Button onClick={() => setNewOpen(true)}><Plus className="size-4" /> New task</Button> : undefined} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.map((t) => <TaskRow key={t.id} task={t} showAssignee={view !== 'mine'} assigneeName={nameOf(t.assignee_id)} />)}
            </ul>
          )}
      </Card>

      {can('tasks.create') && <RecurrenceList />}

      {newOpen && <NewTaskDialog open onClose={() => setNewOpen(false)} />}
      {recOpen && <RecurrenceDialog open onClose={() => setRecOpen(false)} />}
    </div>
  )
}

function TaskRow({ task: t, showAssignee, assigneeName }: { task: Task; showAssignee: boolean; assigneeName: string }) {
  const overdue = t.due_at && OPEN_STATUSES.includes(t.status) && isPast(t.due_at)
  return (
    <li>
      <Link to={`/tasks/${t.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-navy-950">{t.title}</span>
            <PriorityBadge priority={t.priority} />
            {t.recurrence_id && <Badge tone="navy"><Repeat className="size-3" /> Recurring</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {showAssignee && <>{assigneeName} · </>}
            {t.related_lead && <>{t.related_lead.business_name} · </>}
            {t.due_at ? <span className={overdue ? 'font-medium text-red-700' : ''}><CalendarClock className="inline size-3" aria-hidden /> {overdue ? 'Overdue · ' : ''}{formatDateTime(t.due_at)}</span> : 'No due date'}
          </p>
        </div>
        <TaskStatusBadge status={t.status} />
      </Link>
    </li>
  )
}

function ApprovalQueue({ requests }: { requests: TaskAssignmentRequest[] }) {
  const nameOf = useNameOf()
  const toast = useToast()
  const decide = useDecideAssignment()
  const [rejecting, setRejecting] = useState<TaskAssignmentRequest | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function approve(r: TaskAssignmentRequest) {
    try {
      await decide.mutateAsync({ requestId: r.id, approve: true, taskId: r.task_id })
      toast.success('Assignment approved')
    } catch (e) { toast.error(errorMessage(e)) }
  }
  async function reject() {
    if (!rejecting) return
    if (!reason.trim()) return setError('Give a reason so the requester knows why.')
    try {
      await decide.mutateAsync({ requestId: rejecting.id, approve: false, reason, taskId: rejecting.task_id })
      toast.success('Assignment rejected')
      setRejecting(null); setReason(''); setError(null)
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Card className="mb-5 ring-brand-300">
      <CardHeader title={`Assignments awaiting your approval (${requests.length})`} subtitle="Employees proposed these tasks for colleagues. Nothing is assigned until you approve." />
      <ul className="divide-y divide-slate-100">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Link to={`/tasks/${r.task_id}`} className="font-medium text-navy-950 hover:underline">{r.task?.title}</Link>
              <p className="text-xs text-slate-500">{nameOf(r.requested_by)} → {nameOf(r.proposed_assignee_id)} · {formatRelative(r.created_at)}{r.task?.due_at ? ` · due ${formatDateTime(r.task.due_at)}` : ''}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="dark" loading={decide.isPending && decide.variables?.requestId === r.id && decide.variables.approve} onClick={() => void approve(r)}><Check className="size-4" /> Approve</Button>
              <Button size="sm" variant="secondary" onClick={() => setRejecting(r)}><X className="size-4" /> Reject</Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(rejecting)} onClose={() => setRejecting(null)} title="Reject assignment" description={rejecting?.task?.title} size="sm"
        footer={<><Button variant="secondary" onClick={() => setRejecting(null)}>Back</Button><Button variant="danger" loading={decide.isPending} onClick={() => void reject()}>Reject</Button></>}>
        <FormError message={error} />
        <Field label="Reason" required>{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </Dialog>
    </Card>
  )
}

const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function RecurrenceList() {
  const { data } = useRecurrences()
  const nameOf = useNameOf()
  if (!data?.length) return null
  return (
    <Card className="mt-5">
      <CardHeader title="Recurring schedules" subtitle="Generated automatically each day; duplicates are prevented." />
      <ul className="divide-y divide-slate-100">
        {data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <div>
              <p className="font-medium text-navy-950">{r.title}</p>
              <p className="text-xs text-slate-500">
                {nameOf(r.assignee_id)} · {r.frequency === 'daily' ? (r.interval_count > 1 ? `Every ${r.interval_count} days` : 'Daily')
                  : r.frequency === 'weekly' ? `${r.interval_count > 1 ? `Every ${r.interval_count} weeks` : 'Weekly'} on ${(r.weekdays ?? []).map((d) => DAY[d]).join(', ')}`
                  : `${r.interval_count > 1 ? `Every ${r.interval_count} months` : 'Monthly'} on day ${r.day_of_month}`} · due {r.due_time.slice(0, 5)}
              </p>
            </div>
            <Badge tone={r.is_active ? 'green' : 'neutral'}>{r.is_active ? 'Active' : 'Paused'}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  )
}
