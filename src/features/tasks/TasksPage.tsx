import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarClock, Check, ClipboardCheck, KanbanSquare, List, Plus, Repeat, X } from 'lucide-react'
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
import { TasksBoard } from './TasksBoard'
import { RecurrenceDialog } from './RecurrenceDialog'
import { PriorityBadge, TaskStatusBadge } from './ui'

export function TasksPage() {
  const { profile, can } = useAuth()
  const [params, setParams] = useSearchParams()
  const layout: 'list' | 'board' = params.get('layout') === 'board' ? 'board' : 'list'
  const setLayout = (l: 'list' | 'board') => { const p = new URLSearchParams(params); if (l === 'board') p.set('layout', 'board'); else p.delete('layout'); setParams(p, { replace: true }) }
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
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={view} onChange={setView} items={tabs} />
          <div role="radiogroup" aria-label="Layout" className="inline-flex rounded-lg bg-slate-200/60 p-1">
            {([['list', List, 'List'], ['board', KanbanSquare, 'Board']] as const).map(([v, Icon, label]) => (
              <button key={v} type="button" role="radio" aria-checked={layout === v} onClick={() => setLayout(v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium ${layout === v ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'}`}>
                <Icon className="size-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
        </div>
        {view !== 'mine' && (can('tasks.view_all') || view === 'created') && (
          <Select aria-label="Filter by assignee" className="sm:w-56" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Anyone</option>
            {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
        )}
      </div>

      {data && view !== 'done' && <SummaryStrip tasks={data} mine={view === 'mine'} />}
      {data && view === 'all' && can('tasks.view_all') && <Workload tasks={data} />}

      {layout === 'board' && view !== 'done' && data?.length ? <TasksBoard tasks={data} /> : (
      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> :
          !data?.length ? (
            <EmptyState icon={<ClipboardCheck className="size-6" />}
              title={view === 'mine' ? 'Inbox zero energy ✨ Nothing on your plate' : view === 'review' ? 'Nothing waiting for review' : 'No tasks here'}
              action={can('tasks.create') && view !== 'review' ? <Button onClick={() => setNewOpen(true)}><Plus className="size-4" /> New task</Button> : undefined} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.map((t) => <TaskRow key={t.id} task={t} showAssignee={view !== 'mine'} assigneeName={nameOf(t.assignee_id)} />)}
            </ul>
          )}
      </Card>
      )}

      {can('tasks.create') && <RecurrenceList />}

      {newOpen && <NewTaskDialog open onClose={() => setNewOpen(false)} />}
      {recOpen && <RecurrenceDialog open onClose={() => setRecOpen(false)} />}
    </div>
  )
}

function startOfTomorrow() { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime() }

/** "How's my plate?" — counts for the tasks currently shown. */
function SummaryStrip({ tasks, mine }: { tasks: Task[]; mine: boolean }) {
  const open = tasks.filter((t) => OPEN_STATUSES.includes(t.status))
  const cut = startOfTomorrow()
  const stats = [
    { label: mine ? 'On your plate' : 'Open', value: open.length, tone: '' },
    { label: 'Urgent / high', value: open.filter((t) => t.priority === 'urgent' || t.priority === 'high').length, tone: 'text-red-700' },
    { label: 'Due today', value: open.filter((t) => t.due_at && !isPast(t.due_at) && new Date(t.due_at).getTime() < cut).length, tone: 'text-amber-700' },
    { label: 'Overdue', value: open.filter((t) => isPast(t.due_at)).length, tone: 'text-red-700' },
    { label: 'In review', value: tasks.filter((t) => t.status === 'submitted').length, tone: 'text-violet-700' },
    { label: 'Approved', value: tasks.filter((t) => t.status === 'approved').length, tone: 'text-emerald-700' },
  ]
  return (
    <section aria-label="Task summary" className="mb-4 grid grid-cols-3 gap-2 lg:grid-cols-6">
      {stats.map((s) => (
        <div key={s.label} className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
          <p className={`text-2xl font-semibold tabular-nums ${s.value ? s.tone : 'text-slate-300'}`}>{s.value}</p>
          <p className="text-xs text-slate-500">{s.label}</p>
        </div>
      ))}
    </section>
  )
}

/** Founder view: who has how much on their plate, by priority. */
function Workload({ tasks }: { tasks: Task[] }) {
  const nameOf = useNameOf()
  const rows = useMemo(() => {
    const m = new Map<string, { open: number; urgent: number; high: number; medium: number; low: number; overdue: number; review: number }>()
    for (const t of tasks) {
      const r = m.get(t.assignee_id) ?? { open: 0, urgent: 0, high: 0, medium: 0, low: 0, overdue: 0, review: 0 }
      if (OPEN_STATUSES.includes(t.status)) { r.open++; r[t.priority]++; if (isPast(t.due_at)) r.overdue++ }
      if (t.status === 'submitted') r.review++
      m.set(t.assignee_id, r)
    }
    return [...m.entries()].sort((a, b) => b[1].open - a[1].open)
  }, [tasks])
  if (!rows.length) return null
  return (
    <Card className="mb-4">
      <CardHeader title="Workload by person" subtitle="Open tasks split by priority — spot who’s buried and who has room." />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm tabular-nums">
          <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
            <tr><th className="px-4 py-2">Person</th><th className="px-3 py-2 text-right">Open</th><th className="px-3 py-2 text-right">Urgent</th><th className="px-3 py-2 text-right">High</th><th className="px-3 py-2 text-right">Medium</th><th className="px-3 py-2 text-right">Low</th><th className="px-3 py-2 text-right">Overdue</th><th className="px-3 py-2 text-right">In review</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(([id, r]) => (
              <tr key={id}>
                <td className="px-4 py-2 font-medium text-navy-950">{nameOf(id)}</td>
                <td className="px-3 py-2 text-right">{r.open}</td>
                <td className={`px-3 py-2 text-right ${r.urgent ? 'font-medium text-red-700' : 'text-slate-400'}`}>{r.urgent}</td>
                <td className={`px-3 py-2 text-right ${r.high ? 'text-amber-700' : 'text-slate-400'}`}>{r.high}</td>
                <td className="px-3 py-2 text-right text-slate-600">{r.medium}</td>
                <td className="px-3 py-2 text-right text-slate-400">{r.low}</td>
                <td className={`px-3 py-2 text-right ${r.overdue ? 'font-medium text-red-700' : 'text-slate-400'}`}>{r.overdue}</td>
                <td className="px-3 py-2 text-right text-violet-700">{r.review}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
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
