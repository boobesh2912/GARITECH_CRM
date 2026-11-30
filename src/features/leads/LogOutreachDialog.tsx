import { useState } from 'react'
import { cn } from '@/lib/cn'
import { celebrate } from '@/lib/celebrate'
import { fromDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { stageInChannel, useStages } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Lead, OutreachKind } from '@/types/db'
import { useLogOutreach } from './api'

const KINDS: Array<{ kind: OutreachKind; label: string; stage?: string; followDays?: number; followNote?: string }> = [
  { kind: 'connection_request', label: 'Sent connection request', stage: 'li_request_sent', followDays: 4, followNote: 'Check if the request was accepted' },
  { kind: 'connection_accepted', label: 'They accepted', stage: 'li_connected', followDays: 1, followNote: 'Send the first message' },
  { kind: 'message_sent', label: 'Sent a message', stage: 'li_messaged', followDays: 3, followNote: 'Follow up if no reply' },
  { kind: 'reply_received', label: 'They replied 🎉', stage: 'li_replied' },
  { kind: 'inmail', label: 'Sent an InMail', stage: 'li_messaged', followDays: 4, followNote: 'Follow up on the InMail' },
  { kind: 'comment', label: 'Commented / liked a post' },
  { kind: 'meeting', label: 'Call / meeting booked', stage: 'meeting_booked' },
  { kind: 'note', label: 'Just a note' },
]

function localDefault(days: number) {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(11, 0, 0, 0)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T11:00`
}

export function LogOutreachDialog({ open, onClose, lead, canChangeStage }: { open: boolean; onClose: () => void; lead: Pick<Lead, 'id' | 'business_name' | 'stage_key' | 'contact_person'>; canChangeStage: boolean }) {
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) { setWasOpen(open); if (open) setSession((s) => s + 1) }
  return (
    <Dialog open={open} onClose={onClose} title="Log LinkedIn activity" description={lead.contact_person ?? lead.business_name}>
      {open && <Form key={session} lead={lead} canChangeStage={canChangeStage} onDone={onClose} />}
    </Dialog>
  )
}

function Form({ lead, canChangeStage, onDone }: { lead: Pick<Lead, 'id' | 'stage_key'>; canChangeStage: boolean; onDone: () => void }) {
  const toast = useToast()
  const { data: stages } = useStages()
  const log = useLogOutreach()
  const [clientRef] = useState(() => crypto.randomUUID())
  const [kind, setKind] = useState<OutreachKind | ''>('')
  const [notes, setNotes] = useState('')
  const [stage, setStage] = useState(lead.stage_key)
  const [stageTouched, setStageTouched] = useState(false)
  const [follow, setFollow] = useState(false)
  const [followTouched, setFollowTouched] = useState(false)
  const [followAt, setFollowAt] = useState(localDefault(3))
  const [error, setError] = useState<string | null>(null)
  const channelStages = (stages ?? []).filter((s) => stageInChannel(s, 'linkedin'))

  function pick(k: OutreachKind) {
    setKind(k)
    const cfg = KINDS.find((x) => x.kind === k)!
    if (!stageTouched) setStage(cfg.stage && canChangeStage ? cfg.stage : lead.stage_key)
    if (!followTouched) { setFollow(Boolean(cfg.followDays)); if (cfg.followDays) setFollowAt(localDefault(cfg.followDays)) }
  }

  async function submit() {
    if (!kind) return setError('Choose what you did.')
    const cfg = KINDS.find((x) => x.kind === kind)!
    const followIso = follow ? fromDateTimeLocal(followAt) : null
    if (follow && !followIso) return setError('Choose a valid follow-up date.')
    try {
      await log.mutateAsync({
        leadId: lead.id, kind, notes: notes || (follow ? '' : ''), newStage: canChangeStage && stage !== lead.stage_key ? stage : null,
        followUpAt: followIso, clientRef,
      })
      if (kind === 'reply_received' || kind === 'meeting') celebrate()
      toast.success(kind === 'reply_received' ? 'They replied! 🎉' : follow ? `Logged · follow-up set${cfg.followNote ? ` (${cfg.followNote.toLowerCase()})` : ''}` : 'Logged ✅')
      onDone()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <div className="space-y-5">
      <FormError message={error} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-navy-900">What happened? <span className="text-red-600">*</span></legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => pick(k.kind)}
              className={cn('min-h-11 rounded-lg px-2 py-2 text-left text-sm leading-tight font-medium ring-1 ring-inset transition-colors',
                kind === k.kind ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50')}>
              {k.label}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Notes">{(id) => <Textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you sent / what they said" />}</Field>
      {canChangeStage ? (
        <Field label="Stage after this" hint={stage !== lead.stage_key ? 'The stage will be updated.' : 'Stage stays the same.'}>
          {(id, d) => (
            <Select id={id} aria-describedby={d} value={stage} onChange={(e) => { setStage(e.target.value); setStageTouched(true) }}>
              {channelStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
          )}
        </Field>
      ) : <p className="text-xs text-slate-500">Only the lead owner can change the stage. Your activity is still recorded.</p>}
      <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
        <Checkbox label="Remind me to follow up" checked={follow} onChange={(e) => { setFollow(e.target.checked); setFollowTouched(true) }} />
        {follow && <div className="mt-3"><Field label="When (IST)">{(id) => <Input id={id} type="datetime-local" value={followAt} onChange={(e) => setFollowAt(e.target.value)} />}</Field></div>}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button variant="dark" loading={log.isPending} disabled={!kind} onClick={() => void submit()}>Save</Button>
      </div>
    </div>
  )
}
