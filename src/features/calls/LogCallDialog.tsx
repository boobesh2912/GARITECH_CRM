import { useState } from 'react'
import { Phone } from 'lucide-react'
import { cn } from '@/lib/cn'
import { celebrate } from '@/lib/celebrate'
import { defaultFollowUpLocal, fromDateTimeLocal, toDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { telHref } from '@/lib/normalize'
import { stageInChannel, useLookups, useOutcomes, useStages } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Lead } from '@/types/db'
import { useLogCall } from './api'

const FOLLOW_UP_SUGGESTED = new Set(['call_back', 'follow_up_required', 'interested', 'requested_portfolio', 'requested_pricing', 'busy', 'not_answered'])

interface Props {
  open: boolean
  onClose: () => void
  lead: Pick<Lead, 'id' | 'business_name' | 'phone' | 'stage_key' | 'do_not_contact'> & { channel?: 'call' | 'linkedin' }
  canChangeStage: boolean
}

/** Mobile-first call logging: tap an outcome, optionally add notes and a follow-up. */
export function LogCallDialog({ open, onClose, lead, canChangeStage }: Props) {
  // Key the form by open-count so each opening starts fresh with a new idempotency key.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) { setWasOpen(open); if (open) setSession((s) => s + 1) }
  return (
    <Dialog open={open} onClose={onClose} title="Log call" description={lead.business_name}>
      {open && <LogCallForm key={session} lead={lead} canChangeStage={canChangeStage} onDone={onClose} />}
    </Dialog>
  )
}

function LogCallForm({ lead, canChangeStage, onDone }: { lead: Props['lead']; canChangeStage: boolean; onDone: () => void }) {
  const toast = useToast()
  const { data: outcomes } = useOutcomes()
  const { data: stages } = useStages()
  const { data: reasons } = useLookups('rejection_reason')
  const logCall = useLogCall()
  const [clientRef] = useState(() => crypto.randomUUID())
  const channel = lead.channel ?? 'call'
  const channelStages = (stages ?? []).filter((s) => stageInChannel(s, channel))
  const [outcome, setOutcome] = useState('')
  const [notes, setNotes] = useState('')
  const [nextAction, setNextAction] = useState('')
  const [reason, setReason] = useState('')
  const [stage, setStage] = useState(lead.stage_key)
  const [stageTouched, setStageTouched] = useState(false)
  const [wantFollowUp, setWantFollowUp] = useState(false)
  const [followUpTouched, setFollowUpTouched] = useState(false)
  const [followUpAt, setFollowUpAt] = useState(defaultFollowUpLocal())
  const [calledAt, setCalledAt] = useState(() => toDateTimeLocal(new Date()))
  const [duration, setDuration] = useState('')
  const [error, setError] = useState<string | null>(null)
  const selected = outcomes?.find((o) => o.key === outcome)
  const tel = telHref(lead.phone)

  function pick(key: string) {
    setOutcome(key)
    const o = outcomes?.find((x) => x.key === key)
    if (!stageTouched) setStage(o?.suggested_stage && canChangeStage && channelStages.some((s) => s.key === o.suggested_stage) ? o.suggested_stage : lead.stage_key)
    if (!followUpTouched) setWantFollowUp(FOLLOW_UP_SUGGESTED.has(key))
  }

  async function submit() {
    if (!outcome) return setError('Choose the call outcome.')
    const followIso = wantFollowUp ? fromDateTimeLocal(followUpAt) : null
    if (wantFollowUp && !followIso) return setError('Choose a valid follow-up date and time.')
    const calledIso = fromDateTimeLocal(calledAt)
    if (calledIso && new Date(calledIso).getTime() > Date.now() + 5 * 60_000) return setError('Call time cannot be in the future.')
    const mins = duration ? Number(duration) : null
    if (mins !== null && (!Number.isFinite(mins) || mins < 0 || mins > 600)) return setError('Duration must be between 0 and 600 minutes.')
    setError(null)
    try {
      await logCall.mutateAsync({
        leadId: lead.id, outcomeKey: outcome, calledAt: calledIso, durationSeconds: mins !== null ? Math.round(mins * 60) : null,
        notes, nextAction, rejectionReasonId: selected?.asks_reason ? reason || null : null,
        newStage: canChangeStage && stage !== lead.stage_key ? stage : null,
        followUpAt: followIso, clientRef,
      })
      if (['interested', 'meeting_booked', 'requested_pricing', 'requested_portfolio'].includes(outcome)) { celebrate(); toast.success(outcome === 'meeting_booked' ? 'Meeting booked! 🎉 Nice one.' : 'They’re interested! 🔥 Call logged.') }
      else toast.success(wantFollowUp ? 'Call logged and follow-up scheduled' : 'Call logged')
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="space-y-5">
      <FormError message={error} />
      {lead.do_not_contact && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">This lead is marked <strong>Do not contact</strong>.</p>
      )}
      {tel && !lead.do_not_contact && (
        <a href={tel} className="flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 text-sm font-medium text-white hover:bg-emerald-700">
          <Phone className="size-4" /> Call {lead.phone}
        </a>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-navy-900">Outcome <span className="text-red-600">*</span></legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {outcomes?.map((o) => (
            <button key={o.key} type="button" aria-pressed={outcome === o.key} onClick={() => pick(o.key)}
              className={cn('min-h-11 rounded-lg px-2 py-2 text-left text-sm leading-tight font-medium ring-1 ring-inset transition-colors',
                outcome === o.key ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50')}>
              {o.label}
              <span className={cn('block text-[11px] font-normal', outcome === o.key ? 'text-navy-200' : 'text-slate-500')}>
                {o.is_connected ? 'Connected' : 'Not connected'}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {selected?.asks_reason && (
        <Field label="Reason given (optional)" hint="Only if the prospect gave one — don’t guess.">
          {(id, d) => (
            <Select id={id} aria-describedby={d} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">No reason given</option>
              {reasons?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          )}
        </Field>
      )}

      <Field label="Notes">
        {(id) => <Textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was discussed?" />}
      </Field>
      <Field label="Next action">
        {(id) => <Input id={id} value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="e.g. Send portfolio, book meeting with founder" />}
      </Field>

      {canChangeStage ? (
        <Field label="Pipeline stage after this call" hint={stage !== lead.stage_key ? 'The stage will be updated.' : 'Stage stays the same.'}>
          {(id, d) => (
            <Select id={id} aria-describedby={d} value={stage} onChange={(e) => { setStage(e.target.value); setStageTouched(true) }}>
              {channelStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
          )}
        </Field>
      ) : (
        <p className="text-xs text-slate-500">Only the lead owner can change the stage. Your call will still be recorded against this lead.</p>
      )}

      <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
        <Checkbox label="Schedule a follow-up" checked={wantFollowUp} onChange={(e) => { setWantFollowUp(e.target.checked); setFollowUpTouched(true) }} />
        {wantFollowUp && (
          <div className="mt-3">
            <Field label="Follow-up date & time (IST)">
              {(id) => <Input id={id} type="datetime-local" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} />}
            </Field>
          </div>
        )}
      </div>

      <details className="rounded-lg ring-1 ring-slate-200">
        <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium text-navy-900">Call time & duration</summary>
        <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2">
          <Field label="Called at (IST)">{(id) => <Input id={id} type="datetime-local" value={calledAt} onChange={(e) => setCalledAt(e.target.value)} />}</Field>
          <Field label="Duration (minutes)">{(id) => <Input id={id} inputMode="decimal" value={duration} onChange={(e) => setDuration(e.target.value)} />}</Field>
        </div>
      </details>

      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button variant="dark" loading={logCall.isPending} disabled={!outcome} onClick={() => void submit()}>Save call</Button>
      </div>
    </div>
  )
}
