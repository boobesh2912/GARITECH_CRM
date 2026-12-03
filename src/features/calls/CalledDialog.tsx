import { useState } from 'react'
import { cn } from '@/lib/cn'
import { celebrate } from '@/lib/celebrate'
import { defaultFollowUpLocal, fromDateTimeLocal, toDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useAuth } from '@/features/auth/AuthProvider'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Lead } from '@/types/db'
import { useLogCall } from './api'

type Pick3 = Pick<Lead, 'id' | 'business_name' | 'owner_id' | 'stage_key'>
const CHOICES = [
  { key: 'interested', label: 'Interested 🔥', outcome: 'interested', stage: 'interested' },
  { key: 'not_interested', label: 'Not interested', outcome: 'not_interested', stage: 'lost' },
  { key: 'no_need', label: 'Not needed', outcome: 'no_requirement', stage: 'nurture' },
  { key: 'not_attended', label: 'Not attended', outcome: 'not_answered', stage: 'attempted_contact' },
] as const

/** "I called" — records the call under the signed-in person, then asks what happened. */
export function CalledDialog({ lead, onClose }: { lead: Pick3 | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(lead)} onClose={onClose} title="I called" description={lead?.business_name}>
      {lead && <CalledForm key={lead.id} lead={lead} onDone={onClose} />}
    </Dialog>
  )
}

function CalledForm({ lead, onDone }: { lead: Pick3; onDone: () => void }) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const logCall = useLogCall()
  const [clientRef] = useState(() => crypto.randomUUID())
  const [choice, setChoice] = useState<(typeof CHOICES)[number]['key'] | ''>('')
  const [notes, setNotes] = useState('')
  const [calledAt, setCalledAt] = useState(() => toDateTimeLocal(new Date()))
  const [follow, setFollow] = useState(true)
  const [followAt, setFollowAt] = useState(defaultFollowUpLocal())
  const [error, setError] = useState<string | null>(null)
  const sel = CHOICES.find((c) => c.key === choice)
  const canChange = lead.owner_id === profile!.id || can('leads.edit_all')

  async function submit() {
    if (!sel) return setError('Choose what happened.')
    if (sel.key === 'interested' && !notes.trim()) return setError('Add a short note — what did they say?')
    const calledIso = fromDateTimeLocal(calledAt)
    if (!calledIso) return setError('Choose a valid call date and time.')
    if (new Date(calledIso).getTime() > Date.now() + 5 * 60_000) return setError('Call time cannot be in the future.')
    const followIso = sel.key === 'interested' && follow ? fromDateTimeLocal(followAt) : null
    setError(null)
    try {
      await logCall.mutateAsync({
        leadId: lead.id, outcomeKey: sel.outcome, calledAt: calledIso, notes, clientRef,
        newStage: canChange && sel.stage !== lead.stage_key ? sel.stage : null, followUpAt: followIso,
      })
      if (sel.key === 'interested') { celebrate(); toast.success('They’re interested! 🔥 Logged under your name.') } else toast.success('Call logged under your name ✅')
      onDone()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <div className="space-y-4">
      <FormError message={error} />
      <p className="text-sm text-slate-600">This marks the lead as called by <strong>{profile!.full_name}</strong>. What happened?</p>
      <div className="grid grid-cols-2 gap-2">
        {CHOICES.map((c) => (
          <button key={c.key} type="button" aria-pressed={choice === c.key} onClick={() => setChoice(c.key)}
            className={cn('min-h-12 rounded-lg px-3 text-sm font-medium ring-1 ring-inset', choice === c.key ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50')}>{c.label}</button>
        ))}
      </div>
      {sel?.key === 'not_attended' && (
        <Field label="When did you call?" hint="Date and time of the attempt (IST)">{(id) => <Input id={id} type="datetime-local" value={calledAt} onChange={(e) => setCalledAt(e.target.value)} />}</Field>
      )}
      {sel && (
        <Field label={sel.key === 'interested' ? 'What happened during the call? *' : 'Notes (optional)'}>
          {(id) => <Textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={sel.key === 'interested' ? 'What did they say, what do they need, what did you promise?' : 'Anything worth remembering'} />}
        </Field>
      )}
      {sel?.key === 'interested' && (
        <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <Checkbox label="Schedule a follow-up" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          {follow && <div className="mt-3"><Field label="Follow-up date & time (IST)">{(id) => <Input id={id} type="datetime-local" value={followAt} onChange={(e) => setFollowAt(e.target.value)} />}</Field></div>}
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button variant="dark" loading={logCall.isPending} disabled={!sel} onClick={() => void submit()}>Save</Button>
      </div>
    </div>
  )
}
