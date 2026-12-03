import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ListChecks, Phone, PhoneCall } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useDailyProgress } from '@/features/engage/api'
import { useFollowUps } from '@/features/follow-ups/api'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { LogManyDialog } from '@/features/calls/LogManyDialog'
import { celebrate } from '@/lib/celebrate'
import { computeRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { telHref } from '@/lib/normalize'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { Lead } from '@/types/db'
import { useLogCallsBatch } from './api'

type QLead = Pick<Lead, 'id' | 'business_name' | 'phone' | 'stage_key' | 'do_not_contact' | 'owner_id' | 'city' | 'call_priority' | 'last_contacted_at'> & { channel: 'call' | 'linkedin' }
const QUICK: Array<{ key: string; label: string }> = [
  { key: 'not_answered', label: 'No answer' }, { key: 'busy', label: 'Busy' }, { key: 'connected', label: 'Spoke' },
  { key: 'not_interested', label: 'Not interested' }, { key: 'wrong_number', label: 'Wrong number' },
]

/** One calm list: follow-ups that are due, then the hottest leads still to be called. One tap logs the call. */
export function QueuePage() {
  const { profile, can } = useAuth()
  const toast = useToast()
  const me = profile!.id
  const today = computeRange('today')
  const progress = useDailyProgress()
  const due = useFollowUps('overdue', 'me', me, { start: today.from.toISOString(), end: today.to.toISOString() })
  const dueToday = useFollowUps('today', 'me', me, { start: today.from.toISOString(), end: today.to.toISOString() })
  const leads = useQuery({
    queryKey: ['queue', 'leads', me, today.from.toISOString()],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('leads')
        .select('id, business_name, phone, stage_key, do_not_contact, owner_id, city, call_priority, last_contacted_at, channel')
        .eq('channel', 'call').is('archived_at', null).eq('do_not_contact', false)
        .in('stage_key', ['new', 'researching', 'ready_to_call', 'attempted_contact'])
        .or(`owner_id.eq.${me},owner_id.is.null`)
        .order('call_priority', { ascending: true, nullsFirst: false }).order('call_order', { ascending: true, nullsFirst: false })
        .limit(60)) as unknown as QLead[]
      return rows.filter((r) => !r.last_contacted_at || new Date(r.last_contacted_at) < today.from).slice(0, 25)
    },
  })
  const logBatch = useLogCallsBatch()
  const [done, setDone] = useState<Array<{ id: string; name: string; label: string }>>([])
  const [detail, setDetail] = useState<QLead | null>(null)
  const [many, setMany] = useState(false)
  const doneIds = new Set(done.map((d) => d.id))

  async function quick(lead: { id: string; name: string }, outcome: string, label: string) {
    try {
      await logBatch.mutateAsync({ callerId: null, calls: [{ lead_id: lead.id, outcome_key: outcome, client_ref: crypto.randomUUID() }] })
      setDone((d) => [{ id: lead.id, name: lead.name, label }, ...d])
      toast.success(`${lead.name}: ${label} ✅`)
      const p = progress.data
      if (p && p.calls_today + 1 === p.call_goal) celebrate()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  const p = progress.data
  const followUps = [...(due.data?.rows ?? []), ...(dueToday.data?.rows ?? [])].filter((f) => f.lead && !doneIds.has(f.lead_id))
  const canChange = (l: QLead) => l.owner_id === me || can('leads.edit_all')

  const card = (l: { id: string; name: string; phone: string | null; sub: string }, onMore: () => void) => {
    const tel = telHref(l.phone)
    return (
      <li key={l.id} className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/leads/${l.id}`} className="block truncate font-medium text-navy-950 hover:underline">{l.name}</Link>
            <p className="truncate text-xs text-slate-500">{l.sub}</p>
          </div>
          {tel && <a href={tel} className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"><Phone className="size-4" /> Call</a>}
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="After the call, tap what happened">
          {QUICK.map((q) => (
            <button key={q.key} type="button" disabled={logBatch.isPending} onClick={() => void quick({ id: l.id, name: l.name }, q.key, q.label)}
              className="min-h-9 rounded-full bg-white px-3 text-xs font-medium text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">{q.label}</button>
          ))}
          <button type="button" onClick={onMore} className="min-h-9 rounded-full bg-navy-900 px-3 text-xs font-medium text-white hover:bg-navy-800">Interested / more…</button>
        </div>
      </li>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Call queue 📞" subtitle={p ? `${p.calls_today} of ${p.call_goal} calls today${p.streak_days ? ` · 🔥 ${p.streak_days}-day streak` : ''}` : 'Your next calls, in order'}
        actions={<Button variant="secondary" onClick={() => setMany(true)}><ListChecks className="size-4" /> Log several calls</Button>} />
      {p && <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, (p.calls_today / Math.max(1, p.call_goal)) * 100)}%` }} /></div>}

      {followUps.length > 0 && (
        <Card>
          <CardHeader title={`Follow-ups due (${followUps.length})`} subtitle="Promised callbacks first — these are warm." />
          <ul className="divide-y divide-slate-100">
            {followUps.map((f) => card({ id: f.lead_id, name: f.lead!.business_name, phone: f.lead!.phone, sub: f.note ?? 'Follow-up due' }, () => setDetail({ id: f.lead_id, business_name: f.lead!.business_name, phone: f.lead!.phone, stage_key: f.lead!.stage_key, city: f.lead!.city, do_not_contact: false, owner_id: me, call_priority: null, last_contacted_at: null, channel: 'call' })))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Next to call" subtitle="Hottest first, then your list order." />
        {leads.isLoading ? <PageLoader /> : leads.error ? <ErrorState message={errorMessage(leads.error)} onRetry={() => void leads.refetch()} /> : !leads.data?.filter((l) => !doneIds.has(l.id)).length ? (
          <EmptyState icon={<PhoneCall className="size-6" />} title="Queue’s empty 🎉" description="Nothing left to call. Ask for more leads, or check Follow-ups." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {leads.data.filter((l) => !doneIds.has(l.id)).map((l) => card({ id: l.id, name: l.business_name, phone: l.phone, sub: [l.city, l.call_priority ? `P${l.call_priority}` : null].filter(Boolean).join(' · ') || l.stage_key }, () => setDetail(l)))}
          </ul>
        )}
      </Card>

      {done.length > 0 && (
        <Card>
          <CardHeader title={`Just logged (${done.length})`} />
          <ul className="divide-y divide-slate-100 text-sm">{done.map((d, i) => <li key={`${d.id}-${i}`} className="flex items-center justify-between gap-2 px-4 py-2.5"><span className="truncate">{d.name}</span><Badge>{d.label}</Badge></li>)}</ul>
        </Card>
      )}

      {detail && <LogCallDialog open onClose={() => setDetail(null)} lead={detail} canChangeStage={canChange(detail)} />}
      <LogManyDialog open={many} onClose={() => setMany(false)} />
    </div>
  )
}
