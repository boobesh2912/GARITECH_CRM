import { useMemo, useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { RangePicker } from '@/features/dashboard/RangePicker'
import { computeRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { pct } from '@/lib/format'
import { Card, CardHeader } from '@/components/ui/display'
import { useLinkedInMetrics } from './api'

/** Outreach numbers for the period. Rates state their denominator — requests ≠ accepts ≠ replies ≠ deals. */
export function LinkedInStats() {
  const { profile, can } = useAuth()
  const team = can('dashboard.view_team')
  const [range, setRange] = useState(() => computeRange('week'))
  const [scope, setScope] = useState<'team' | 'me'>(team ? 'team' : 'me')
  const q = useLinkedInMetrics(range.from, range.to, scope === 'team' ? null : profile!.id)
  const m = q.data
  const tiles = useMemo(() => !m ? [] : [
    { label: 'Prospects added', value: m.prospects_added },
    { label: 'Requests sent', value: m.requests_sent },
    { label: 'Accepted', value: m.accepted, hint: `${pct(m.accepted, m.requests_sent)} of requests sent` },
    { label: 'Messages sent', value: m.messages_sent },
    { label: 'Replies', value: m.replies, hint: `${pct(m.replies, m.messages_sent)} of messages sent` },
    { label: 'Calls booked', value: m.meetings_booked },
  ], [m])
  return (
    <Card className="mb-4">
      <CardHeader title="Outreach this period" subtitle={`${range.label}${m ? ` · ${m.in_pipeline} prospects in the pipeline` : ''}`}
        action={<div className="flex flex-wrap items-center gap-2">
          {team && (
            <div role="radiogroup" aria-label="Scope" className="inline-flex rounded-lg bg-slate-100 p-1">
              {(['team', 'me'] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={scope === s} onClick={() => setScope(s)}
                  className={`h-7 rounded-md px-3 text-sm font-medium ${scope === s ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'}`}>{s === 'team' ? 'Team' : 'Me'}</button>
              ))}
            </div>
          )}
          <RangePicker value={range} onChange={setRange} />
        </div>} />
      {q.error ? <p className="p-4 text-sm text-red-700">{errorMessage(q.error)}</p> : (
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
          {(m ? tiles : Array.from({ length: 6 }, () => null)).map((t, i) => t ? (
            <div key={t.label}>
              <p className="text-2xl font-semibold tabular-nums text-navy-950">{t.value}</p>
              <p className="text-xs text-slate-500">{t.label}</p>
              {t.hint && <p className="text-[11px] text-slate-400">{t.hint}</p>}
            </div>
          ) : <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}
        </div>
      )}
    </Card>
  )
}
