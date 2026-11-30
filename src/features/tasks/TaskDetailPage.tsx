import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ban, CheckCircle2, ExternalLink, Paperclip, Play, Send, ShieldAlert, Undo2 } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { isPast } from '@/lib/dates'
import { celebrate } from '@/lib/celebrate'
import { errorMessage } from '@/lib/errors'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Avatar, Card, CardHeader, DescriptionList, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { attachmentUrl, OPEN_STATUSES, STATUS_LABEL, useAddComment, useTask, useTaskAction, useUploadAttachment } from './api'
import { PriorityBadge, TaskStatusBadge } from './ui'

type Modal = null | 'submit' | 'revise' | 'approve' | 'block' | 'cancel'

export function TaskDetailPage() {
  const { id } = useParams()
  const { profile, can, isFounder } = useAuth()
  const toast = useToast()
  const nameOf = useNameOf()
  const q = useTask(id)
  const action = useTaskAction(id!)
  const addComment = useAddComment(id!)
  const upload = useUploadAttachment(id!)
  const fileRef = useRef<HTMLInputElement>(null)
  const [modal, setModal] = useState<Modal>(null)
  const [note, setNote] = useState('')
  const [url, setUrl] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (q.isLoading) return <PageLoader />
  if (q.error) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
  const data = q.data
  const t = data?.task
  if (!t) return <ErrorState message="Task not found or you don’t have access to it." />

  const me = profile!.id
  const isAssignee = t.assignee_id === me
  const canReview = t.status === 'submitted' && can('tasks.review') && (!isAssignee || can('tasks.review_own'))
    && (!t.reviewer_id || t.reviewer_id === me || isFounder)
  const canCancel = (t.created_by === me || can('tasks.manage')) && !['approved', 'completed', 'cancelled', 'assignment_rejected'].includes(t.status)
  const canComplete = t.status === 'approved' && (isAssignee || t.approved_by === me || can('tasks.manage'))
  const overdue = t.due_at && OPEN_STATUSES.includes(t.status) && isPast(t.due_at)

  function open(m: Modal) { setNote(''); setUrl(t?.submission_url ?? ''); setError(null); setModal(m) }

  async function run(fn: () => Promise<unknown>, success: string) {
    try {
      await fn()
      toast.success(success)
      setModal(null)
    } catch (e) {
      if (modal) setError(errorMessage(e)); else toast.error(errorMessage(e))
    }
  }

  const modalConfig: Record<Exclude<Modal, null>, { title: string; label: string; required: boolean; button: string; danger?: boolean; go: () => Promise<unknown>; ok: string }> = {
    submit: { title: t.requires_review ? 'Submit for review' : 'Mark complete', label: 'What did you deliver?', required: false, button: t.requires_review ? 'Submit' : 'Complete',
      go: () => action.mutateAsync({ kind: 'submit', note, url }), ok: t.requires_review ? 'Submitted for review' : 'Task completed' },
    approve: { title: 'Approve work', label: 'Feedback (optional)', required: false, button: 'Approve',
      go: () => action.mutateAsync({ kind: 'review', approve: true, notes: note }).then((r) => { celebrate(30); return r }), ok: 'Work approved' },
    revise: { title: 'Request revision', label: 'What needs to change?', required: true, button: 'Request revision',
      go: () => action.mutateAsync({ kind: 'review', approve: false, notes: note }), ok: 'Revision requested' },
    block: { title: 'Mark as blocked', label: 'What is blocking this?', required: true, button: 'Mark blocked', danger: true,
      go: () => action.mutateAsync({ kind: 'progress', status: 'blocked', note }), ok: 'Marked as blocked' },
    cancel: { title: 'Cancel task', label: 'Reason (optional)', required: false, button: 'Cancel task', danger: true,
      go: () => action.mutateAsync({ kind: 'cancel', reason: note }), ok: 'Task cancelled' },
  }
  const mc = modal ? modalConfig[modal] : null

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader back={{ to: '/tasks', label: 'Tasks' }} title={t.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><TaskStatusBadge status={t.status} /><PriorityBadge priority={t.priority} />
          {overdue && <span className="text-sm font-medium text-red-700">Overdue</span>}</span>} />

      {t.status === 'awaiting_approval' && (
        <div className="mb-5 flex items-start gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <ShieldAlert className="size-5 shrink-0" /> This assignment was proposed by {nameOf(t.created_by)} and is waiting for founder approval. It is not active for {nameOf(t.assignee_id)} yet.
        </div>
      )}

      {/* Primary actions */}
      <div className="mb-5 flex flex-wrap gap-2">
        {isAssignee && ['not_started', 'blocked', 'revision_required'].includes(t.status) && (
          <Button variant="secondary" loading={action.isPending} onClick={() => void run(() => action.mutateAsync({ kind: 'progress', status: 'in_progress' }), 'Marked in progress')}><Play className="size-4" /> Start</Button>
        )}
        {isAssignee && OPEN_STATUSES.includes(t.status) && <Button onClick={() => open('submit')}><Send className="size-4" /> {t.requires_review ? 'Submit for review' : 'Mark complete'}</Button>}
        {isAssignee && ['not_started', 'in_progress', 'revision_required'].includes(t.status) && <Button variant="ghost" onClick={() => open('block')}><Ban className="size-4" /> Blocked</Button>}
        {canReview && <>
          <Button variant="dark" onClick={() => open('approve')}><CheckCircle2 className="size-4" /> Approve</Button>
          <Button variant="secondary" onClick={() => open('revise')}><Undo2 className="size-4" /> Request revision</Button>
        </>}
        {t.status === 'submitted' && isAssignee && !can('tasks.review_own') && <p className="self-center text-sm text-slate-500">Waiting for a reviewer — you can’t approve your own work.</p>}
        {canComplete && <Button variant="dark" loading={action.isPending} onClick={() => void run(() => action.mutateAsync({ kind: 'complete' }), 'Task completed')}>Mark completed</Button>}
        {canCancel && <Button variant="ghost" onClick={() => open('cancel')}>Cancel task</Button>}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Details" />
            <div className="p-4">
              <DescriptionList items={[
                { label: 'Instructions', value: t.description ? <span className="whitespace-pre-wrap">{t.description}</span> : '—', full: true },
                { label: 'Expected output', value: t.expected_output ? <span className="whitespace-pre-wrap">{t.expected_output}</span> : '—', full: true },
                { label: 'Assigned to', value: nameOf(t.assignee_id) },
                { label: 'Created by', value: nameOf(t.created_by) },
                { label: 'Due', value: t.due_at ? `${formatDateTime(t.due_at)} (${formatRelative(t.due_at)})` : '—' },
                { label: 'Review', value: t.requires_review ? (t.reviewer_id ? `Required — ${nameOf(t.reviewer_id)}` : 'Required — any reviewer') : 'Not required' },
                { label: 'Related lead', value: t.related_lead ? <Link to={`/leads/${t.related_lead.id}`} className="text-navy-700 hover:underline">{t.related_lead.business_name}</Link> : '—' },
                { label: 'Revisions', value: String(t.revision_count) },
                ...(t.blocked_reason ? [{ label: 'Blocked because', value: t.blocked_reason, full: true }] : []),
              ]} />
            </div>
          </Card>

          {(t.submitted_at || t.submission_note || t.submission_url) && (
            <Card>
              <CardHeader title="Latest submission" subtitle={t.submitted_at ? formatDateTime(t.submitted_at) : undefined} />
              <div className="space-y-2 p-4 text-sm">
                {t.submission_note && <p className="whitespace-pre-wrap text-navy-950">{t.submission_note}</p>}
                {t.submission_url && <a href={t.submission_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-navy-700 hover:underline">Open submitted work <ExternalLink className="size-3.5" /></a>}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Comments" />
            <ul className="divide-y divide-slate-100">
              {data.comments.map((c) => (
                <li key={c.id} className="flex gap-3 px-4 py-3">
                  <Avatar name={nameOf(c.author_id)} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500"><span className="font-medium text-navy-950">{nameOf(c.author_id)}</span> · {formatRelative(c.created_at)}</p>
                    <p className="mt-0.5 text-sm whitespace-pre-wrap text-navy-950">{c.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <form className="flex gap-2 border-t border-slate-100 p-3" onSubmit={(e) => {
              e.preventDefault()
              if (!comment.trim()) return
              void addComment.mutateAsync({ body: comment.trim(), authorId: me }).then(() => setComment('')).catch((err) => toast.error(errorMessage(err)))
            }}>
              <Input aria-label="Add a comment" placeholder="Add a comment…" value={comment} onChange={(e) => setComment(e.target.value)} />
              <Button type="submit" variant="secondary" loading={addComment.isPending} disabled={!comment.trim()}>Post</Button>
            </form>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Files" action={
              <>
                <input ref={fileRef} type="file" className="sr-only" aria-label="Attach file" onChange={(e) => {
                  const f = e.target.files?.[0]; e.target.value = ''
                  if (f) void upload.mutateAsync({ file: f, userId: me }).then(() => toast.success('File attached')).catch((err) => toast.error(errorMessage(err)))
                }} />
                <Button size="sm" variant="ghost" loading={upload.isPending} onClick={() => fileRef.current?.click()}><Paperclip className="size-4" /> Attach</Button>
              </>
            } />
            {data.attachments.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">No files yet. Up to 25 MB each.</p> : (
              <ul className="divide-y divide-slate-100">
                {data.attachments.map((a) => (
                  <li key={a.id} className="px-4 py-2.5 text-sm">
                    <button type="button" className="text-left text-navy-700 hover:underline" onClick={() => void attachmentUrl(a.storage_path).then((u) => window.open(u, '_blank', 'noopener')).catch((err) => toast.error(errorMessage(err)))}>
                      {a.file_name}
                    </button>
                    <p className="text-xs text-slate-500">{nameOf(a.uploaded_by)} · {formatRelative(a.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="History" />
            <ol className="space-y-3 p-4">
              {[...data.history.map((h) => ({ at: h.created_at, by: h.changed_by, text: STATUS_LABEL[h.to_status], note: h.note })),
                ...data.reviews.map((r) => ({ at: r.created_at, by: r.reviewer_id, text: r.decision === 'approved' ? 'Review: approved' : 'Review: revision requested', note: r.notes })),
                ...data.requests.filter((r) => r.status !== 'pending').map((r) => ({ at: r.decided_at!, by: r.decided_by, text: `Assignment ${r.status}`, note: r.decision_reason })),
              ].sort((a, b) => a.at.localeCompare(b.at)).map((h, i) => (
                <li key={i} className="border-l-2 border-navy-100 pl-3 text-sm">
                  <p className="font-medium text-navy-950">{h.text}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(h.at)} · {nameOf(h.by)}</p>
                  {h.note && <p className="mt-0.5 text-xs text-slate-700">“{h.note}”</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(mc)} onClose={() => setModal(null)} title={mc?.title ?? ''} size="sm"
        footer={mc && <>
          <Button variant="secondary" onClick={() => setModal(null)}>Back</Button>
          <Button variant={mc.danger ? 'danger' : 'dark'} loading={action.isPending} onClick={() => {
            if (mc.required && !note.trim()) return setError('This field is required.')
            void run(mc.go, mc.ok)
          }}>{mc.button}</Button>
        </>}>
        {mc && (
          <div className="space-y-4">
            <FormError message={error} />
            <Field label={mc.label} required={mc.required}>{(fid) => <Textarea id={fid} rows={4} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            {modal === 'submit' && <Field label="Link to the work (optional)" hint="Google Drive, Canva, Docs…">{(fid, d) => <Input id={fid} aria-describedby={d} type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>}
          </div>
        )}
      </Dialog>
    </div>
  )
}
