import { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { celebrate } from '@/lib/celebrate'
import { todayYmd, ymdToString, zonedTimeToUtc, parseYmd } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { unwrap, useDirectory, useOutcomes } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { useLogCallsBatch } from './api'

interface Row { key: string; ref: string; lead: { id: string; name: string } | null; term: string; outcome: string; note: string }
const newRow = (): Row => ({ key: crypto.randomUUID(), ref: crypto.randomUUID(), lead: null, term: '', outcome: '', note: '' })

function LeadPicker({ row, onChange }: { row: Row; onChange: (r: Partial<Row>) => void }) {
  const term = row.term.trim().replace(/[%_\\,()"]/g, ' ')
  const { data } = useQuery({
    queryKey: ['lead-search', term], enabled: !row.lead && term.length >= 2, placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await supabase.from('leads').select('id, business_name, city, phone').is('archived_at', null).ilike('business_name', `%${term}%`).order('business_name').limit(6)) as Array<{ id: string; business_name: string; city: string | null; phone: string | null }>,
  })
  if (row.lead) {
    return (
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200">
        <span className="truncate">{row.lead.name}</span>
        <button type="button" aria-label="Change lead" className="shrink-0 text-emerald-800" onClick={() => onChange({ lead: null, term: '' })}><X className="size-4" /></button>
      </div>
    )
  }
  return (
    <div className="relative">
      <Input aria-label="Find the business" placeholder="Type the business name…" value={row.term} onChange={(e) => onChange({ term: e.target.value })} />
      {term.length >= 2 && data && (
        <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-lg bg-white text-sm shadow-sm ring-1 ring-slate-200">
          {data.length === 0 && <li className="px-3 py-2 text-slate-500">No lead with that name. Add it in Sales CRM first.</li>}
          {data.map((l) => (
            <li key={l.id}><button type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => onChange({ lead: { id: l.id, name: l.business_name }, term: '' })}>
              <span className="font-medium text-navy-950">{l.business_name}</span><span className="block text-xs text-slate-500">{[l.city, l.phone].filter(Boolean).join(' · ')}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LogManyForm({ onDone }: { onDone: () => void }) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const { data: outcomes } = useOutcomes()
  const { data: dir } = useDirectory()
  const batch = useLogCallsBatch()
  const forOthers = can('calls.log_for_others')
  const today = ymdToString(todayYmd())
  const [rows, setRows] = useState<Row[]>(() => [newRow(), newRow(), newRow()])
  const [caller, setCaller] = useState(profile!.id)
  const [day, setDay] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const patch = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const people = (dir?.list ?? []).filter((p) => p.status === 'active')
  const ready = rows.filter((r) => r.lead && r.outcome)

  async function submit() {
    if (!ready.length) return setError('Pick a business and an outcome for at least one call.')
    const ymd = parseYmd(day)
    if (!ymd) return setError('Choose a valid date.')
    // Today → "now"; an earlier day → midday IST (the exact time isn't known when catching up).
    const calledAt = day === today ? undefined : zonedTimeToUtc(ymd, 12, 0).toISOString()
    setError(null)
    try {
      const res = await batch.mutateAsync({
        callerId: caller === profile!.id ? null : caller,
        calls: ready.map((r) => ({ lead_id: r.lead!.id, outcome_key: r.outcome, called_at: calledAt, notes: r.note || undefined, client_ref: r.ref })),
      })
      if (ready.some((r) => outcomes?.find((o) => o.key === r.outcome)?.is_connected)) celebrate()
      toast.success(`${res.inserted} call${res.inserted === 1 ? '' : 's'} logged${res.skipped ? ` (${res.skipped} already saved)` : ''} ✅`)
      onDone()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <div className="space-y-4">
      <FormError message={error} />
      <p className="text-sm text-slate-600">Add every call you made — business, then what happened. Rows you leave empty are ignored.</p>
      {forOthers && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Who made these calls?">{(id) => <Select id={id} value={caller} onChange={(e) => setCaller(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.id === profile!.id ? ' (me)' : ''}</option>)}</Select>}</Field>
          <Field label="Which day?">{(id) => <Input id={id} type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
        </div>
      )}
      {!forOthers && (
        <Field label="Which day were the calls?" hint="Forgot to log yesterday? Pick yesterday.">{(id) => <Input id={id} type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
      )}
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.key} className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500"><span>Call {i + 1}</span>
              {rows.length > 1 && <button type="button" aria-label={`Remove call ${i + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><X className="size-4" /></button>}</div>
            <LeadPicker row={r} onChange={(p) => patch(r.key, p)} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {outcomes?.filter((o) => ['not_answered', 'connected', 'busy', 'interested', 'not_interested', 'call_back', 'wrong_number', 'switched_off', 'meeting_booked'].includes(o.key)).map((o) => (
                <button key={o.key} type="button" aria-pressed={r.outcome === o.key} onClick={() => patch(r.key, { outcome: o.key })}
                  className={`min-h-10 rounded-lg px-2 text-sm font-medium ring-1 ring-inset ${r.outcome === o.key ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50'}`}>{o.label}</button>
              ))}
            </div>
            {r.outcome && <Input aria-label="Note (optional)" placeholder="Note (optional)" value={r.note} onChange={(e) => patch(r.key, { note: e.target.value })} />}
          </li>
        ))}
      </ol>
      {rows.length < 50 && <Button variant="secondary" onClick={() => setRows((rs) => [...rs, newRow()])}><Plus className="size-4" /> Add another call</Button>}
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button variant="dark" loading={batch.isPending} disabled={!ready.length} onClick={() => void submit()}>Save {ready.length || ''} call{ready.length === 1 ? '' : 's'}</Button>
      </div>
    </div>
  )
}

export function LogManyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [session, setSession] = useState(0)
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) setSession((s) => s + 1) }
  return (
    <Dialog open={open} onClose={onClose} title="Log several calls" description="Quick catch-up for a calling session" size="lg">
      {open && <LogManyForm key={session} onDone={onClose} />}
    </Dialog>
  )
}
