import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { defaultFollowUpLocal, fromDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useDirectory } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { FollowUp } from '@/types/db'
import { useCreateFollowUp, useFollowUpAction } from './api'

export function AddFollowUpDialog({ open, onClose, leadId, leadName, defaultOwnerId }: {
  open: boolean; onClose: () => void; leadId: string; leadName: string; defaultOwnerId?: string | null
}) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const { data: directory } = useDirectory()
  const create = useCreateFollowUp()
  const canAssignOthers = can('followups.manage_all')
  const [dueAt, setDueAt] = useState(defaultFollowUpLocal())
  const [note, setNote] = useState('')
  const [owner, setOwner] = useState(canAssignOthers && defaultOwnerId ? defaultOwnerId : profile!.id)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const iso = fromDateTimeLocal(dueAt)
    if (!iso) return setError('Choose a date and time.')
    try {
      await create.mutateAsync({ leadId, ownerId: owner, createdBy: profile!.id, dueAt: iso, note })
      toast.success('Follow-up scheduled')
      setNote('')
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Schedule follow-up" description={leadName}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={create.isPending} onClick={() => void submit()}>Schedule</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="Date & time (IST)" required>{(id) => <Input id={id} type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />}</Field>
        {canAssignOthers && (
          <Field label="Owner">
            {(id) => (
              <Select id={id} value={owner} onChange={(e) => setOwner(e.target.value)}>
                {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Note">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should happen on this follow-up?" />}</Field>
      </div>
    </Dialog>
  )
}

type Action = 'complete' | 'reschedule' | 'cancel'

export function FollowUpActionDialog({ followUp, action, onClose }: { followUp: FollowUp | null; action: Action | null; onClose: () => void }) {
  const toast = useToast()
  const mutate = useFollowUpAction()
  const [note, setNote] = useState('')
  const [dueAt, setDueAt] = useState(defaultFollowUpLocal())
  const [error, setError] = useState<string | null>(null)
  const open = Boolean(followUp && action)
  const titles: Record<Action, string> = { complete: 'Mark follow-up done', reschedule: 'Reschedule follow-up', cancel: 'Cancel follow-up' }

  async function submit() {
    if (!followUp || !action) return
    let iso: string | undefined
    if (action === 'reschedule') {
      iso = fromDateTimeLocal(dueAt) ?? undefined
      if (!iso) return setError('Choose a new date and time.')
    }
    try {
      await mutate.mutateAsync({ id: followUp.id, action, note, dueAt: iso })
      toast.success(action === 'complete' ? 'Follow-up completed' : action === 'cancel' ? 'Follow-up cancelled' : 'Follow-up rescheduled')
      setNote('')
      setError(null)
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={action ? titles[action] : ''} description={followUp?.lead?.business_name} size="sm"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Back</Button>
        <Button variant={action === 'cancel' ? 'danger' : 'dark'} loading={mutate.isPending} onClick={() => void submit()}>
          {action === 'complete' ? 'Mark done' : action === 'cancel' ? 'Cancel follow-up' : 'Reschedule'}
        </Button>
      </>}>
      <div className="space-y-4">
        <FormError message={error} />
        {action === 'reschedule' && (
          <Field label="New date & time (IST)" required>{(id) => <Input id={id} type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />}</Field>
        )}
        <Field label={action === 'complete' ? 'Outcome (optional)' : action === 'cancel' ? 'Reason (optional)' : 'Note (optional)'}
          hint={action === 'complete' ? 'Tip: log the call itself from the lead page so it counts in call reports.' : undefined}>
          {(id, d) => <Textarea id={id} aria-describedby={d} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  )
}
