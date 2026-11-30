import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { celebrate } from '@/lib/celebrate'
import { isPast } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Textarea } from '@/components/ui/form'
import { Kanban, type KanbanColumn } from '@/components/ui/Kanban'
import { useToast } from '@/components/ui/Toast'
import type { Task, TaskStatus } from '@/types/db'
import { OPEN_STATUSES, useBoardTaskAction, type TaskAction } from './api'
import { PriorityBadge } from './ui'

const COLUMNS: KanbanColumn[] = [
  { key: 'not_started', label: 'To do', accent: 'bg-slate-400' },
  { key: 'in_progress', label: 'Doing', accent: 'bg-sky-500' },
  { key: 'blocked', label: 'Stuck', accent: 'bg-red-500' },
  { key: 'revision_required', label: 'Needs changes', accent: 'bg-amber-500' },
  { key: 'submitted', label: 'In review', accent: 'bg-violet-500' },
  { key: 'approved', label: 'Approved ✅', accent: 'bg-emerald-500' },
]

type Pending = { task: Task; to: TaskStatus } | null

/**
 * Drag a card to change its status. Simple moves (to do ⇄ doing) save instantly.
 * Moves that need words (stuck / hand in / review) open a small form first,
 * so the history keeps the reason — same rules as the task page.
 */
export function TasksBoard({ tasks }: { tasks: Task[] }) {
  const { profile, can, isFounder } = useAuth()
  const toast = useToast()
  const nameOf = useNameOf()
  const act = useBoardTaskAction()
  const [pending, setPending] = useState<Pending>(null)
  const [note, setNote] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const me = profile!.id

  const mayWork = (t: Task) => t.assignee_id === me || can('tasks.manage')
  const mayReview = (t: Task) => can('tasks.review') && (t.assignee_id !== me || can('tasks.review_own')) && (!t.reviewer_id || t.reviewer_id === me || isFounder)

  function canMove(t: Task, to: string) {
    const from = t.status
    if (['not_started', 'in_progress'].includes(to)) return mayWork(t) && ['not_started', 'in_progress', 'blocked', 'revision_required'].includes(from)
    if (to === 'blocked') return mayWork(t) && ['not_started', 'in_progress', 'revision_required'].includes(from)
    if (to === 'submitted') return t.assignee_id === me && OPEN_STATUSES.includes(from)
    if (to === 'approved' || to === 'revision_required') return from === 'submitted' && mayReview(t)
    return false
  }

  async function perform(task: Task, action: TaskAction, ok: string) {
    try { await act.mutateAsync({ taskId: task.id, action }); toast.success(ok) }
    catch (e) { toast.error(errorMessage(e)); throw e }
  }

  async function onMove(task: Task, to: string) {
    if (to === 'not_started' || to === 'in_progress') return perform(task, { kind: 'progress', status: to }, to === 'in_progress' ? 'On it 💪' : 'Moved back to to-do')
    setNote(''); setUrl(''); setError(null)
    setPending({ task, to: to as TaskStatus })
    throw new Error('needs details') // snap back until the form is confirmed
  }

  async function confirm() {
    if (!pending) return
    const { task, to } = pending
    if ((to === 'blocked' || to === 'revision_required') && !note.trim()) return setError(to === 'blocked' ? 'Say what is blocking this.' : 'Say what needs to change.')
    try {
      if (to === 'blocked') await perform(task, { kind: 'progress', status: 'blocked', note }, 'Marked as stuck')
      else if (to === 'submitted') await perform(task, { kind: 'submit', note, url }, task.requires_review ? 'Handed in for review 🎉' : 'Done 🎉')
      else if (to === 'approved') { await perform(task, { kind: 'review', approve: true, notes: note }, 'Approved ✅'); celebrate(30) }
      else if (to === 'revision_required') await perform(task, { kind: 'review', approve: false, notes: note }, 'Sent back for changes')
      setPending(null)
    } catch (e) { setError(errorMessage(e)) }
  }

  const titles: Record<string, { title: string; label: string; button: string; required: boolean }> = {
    blocked: { title: 'What’s blocking it?', label: 'Reason', button: 'Mark stuck', required: true },
    submitted: { title: 'Hand it in', label: 'What did you deliver?', button: 'Submit', required: false },
    approved: { title: 'Approve this work', label: 'Feedback (optional)', button: 'Approve', required: false },
    revision_required: { title: 'Ask for changes', label: 'What needs to change?', button: 'Send back', required: true },
  }
  const cfg = pending ? titles[pending.to] : null

  return (
    <>
      <Kanban
        columns={COLUMNS}
        items={tasks.filter((t) => COLUMNS.some((c) => c.key === t.status))}
        getId={(t) => t.id}
        getColumn={(t) => t.status}
        canMove={canMove}
        onMove={onMove}
        emptyText="Nothing here"
        renderCard={(t) => (
          <div>
            <Link to={`/tasks/${t.id}`} draggable={false} className="block text-sm font-medium text-navy-950 hover:underline">{t.title}</Link>
            <div className="mt-2 flex flex-wrap items-center gap-1.5"><PriorityBadge priority={t.priority} /></div>
            <p className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate">{nameOf(t.assignee_id)}</span>
              {t.due_at && (
                <span className={isPast(t.due_at) && OPEN_STATUSES.includes(t.status) ? 'font-medium text-red-700' : ''}>
                  <CalendarClock className="mr-0.5 inline size-3" aria-hidden />{formatDateTime(t.due_at)}
                </span>
              )}
            </p>
          </div>
        )}
      />
      <Dialog open={Boolean(pending && cfg)} onClose={() => setPending(null)} size="sm" title={cfg?.title ?? ''} description={pending?.task.title}
        footer={<><Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button><Button variant="dark" loading={act.isPending} onClick={() => void confirm()}>{cfg?.button}</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          <Field label={cfg?.label ?? ''} required={cfg?.required}>{(id) => <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          {pending?.to === 'submitted' && <Field label="Link to the work (optional)">{(id) => <Input id={id} type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>}
        </div>
      </Dialog>
    </>
  )
}
