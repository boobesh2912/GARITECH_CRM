import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthProvider'
import { fromDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useDirectory } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { TaskPriority } from '@/types/db'
import { useCreateTask } from './api'

export function NewTaskDialog({ open, onClose, relatedLeadId }: { open: boolean; onClose: () => void; relatedLeadId?: string }) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: directory } = useDirectory()
  const create = useCreateTask()
  const [title, setTitle] = useState('')
  const [assignee, setAssignee] = useState(profile!.id)
  const [description, setDescription] = useState('')
  const [expected, setExpected] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [due, setDue] = useState('')
  const [requiresReview, setRequiresReview] = useState(true)
  const [reviewer, setReviewer] = useState('')
  const [error, setError] = useState<string | null>(null)
  const people = directory?.list.filter((p) => p.status === 'active') ?? []
  const needsApproval = assignee !== profile!.id && !can('tasks.assign')

  async function submit() {
    if (!title.trim()) return setError('Give the task a title.')
    const dueIso = due ? fromDateTimeLocal(due) : null
    if (due && !dueIso) return setError('Enter a valid due date.')
    try {
      const id = await create.mutateAsync({
        title: title.trim(), assigneeId: assignee, description, expectedOutput: expected, priority, dueAt: dueIso,
        requiresReview, reviewerId: reviewer || null, relatedLeadId: relatedLeadId ?? null,
      })
      toast.success(needsApproval ? 'Task proposed — waiting for founder approval' : 'Task created')
      onClose()
      setTitle(''); setDescription(''); setExpected(''); setDue('')
      navigate(`/tasks/${id}`)
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Dialog open={open} onClose={onClose} title="New task"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={create.isPending} onClick={() => void submit()}>{needsApproval ? 'Propose task' : 'Create task'}</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="Title" required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Research 25 nutritionists in Adyar" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assign to" hint={needsApproval ? 'Assigning to someone else needs founder approval.' : undefined}>
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                {people.map((p) => <option key={p.id} value={p.id}>{p.id === profile!.id ? `Me (${p.full_name})` : p.full_name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Priority">
            {(id) => (
              <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
              </Select>
            )}
          </Field>
          <Field label="Due (IST)">{(id) => <Input id={id} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
          <Field label="Reviewer (optional)" hint="Leave blank for anyone allowed to review.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={reviewer} onChange={(e) => setReviewer(e.target.value)} disabled={!requiresReview}>
                <option value="">Any reviewer</option>
                {people.filter((p) => p.id !== assignee).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Instructions">{(id) => <Textarea id={id} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        <Field label="Expected output / acceptance criteria">{(id) => <Textarea id={id} rows={2} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="What does “done” look like?" />}</Field>
        <Checkbox label="Requires review before it counts as done" checked={requiresReview} onChange={(e) => setRequiresReview(e.target.checked)} />
      </div>
    </Dialog>
  )
}
