import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { RangePicker } from '@/features/dashboard/RangePicker'
import { computeRange, type DateRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatTime } from '@/lib/format'
import { useDirectory } from '@/lib/queries'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useTeamSummary } from './api'

const hm = (m: number) => (m <= 0 ? '—' : `${Math.floor(m / 60)}h ${m % 60}m`)
const t = (v: string | null) => (v ? formatTime(v) : '—')

/** Founder view: who called how much, when they started/stopped, and when they were checked in. */
export function TeamActivityPage() {
  const [params, setParams] = useSearchParams()
  const { data: directory } = useDirectory()
  const range: DateRange = useMemo(() => {
    const f = params.get('from'); const to = params.get('to')
    return f && to ? { key: 'custom', from: new Date(f), to: new Date(to), label: 'Selected period' } : computeRange('week')
  }, [params])
  const caller = params.get('caller') ?? ''
  const { data, isLoading, error, refetch } = useTeamSummary(range.from, range.to, caller)
  const totals = (data ?? []).reduce((a, r) => ({ calls: a.calls + r.calls, connected: a.connected + r.connected, interested: a.interested + r.interested }), { calls: 0, connected: 0, interested: 0 })
  const q = (r: { profile_id: string }) => `/calls?caller=${r.profile_id}&from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}`
  return (
    <div>
      <PageHeader title="Team activity 📊" subtitle={`${range.label} · ${totals.calls} calls · ${totals.connected} connected · ${totals.interested} interested`} back={{ to: '/', label: 'Overview' }} />
      <Card className="mb-4 flex flex-wrap gap-2 p-3">
        <RangePicker value={range} onChange={(r) => { const p = new URLSearchParams(params); p.set('from', r.from.toISOString()); p.set('to', r.to.toISOString()); setParams(p, { replace: true }) }} />
        <Select aria-label="Person" className="w-auto min-w-40" value={caller} onChange={(e) => { const p = new URLSearchParams(params); if (e.target.value) p.set('caller', e.target.value); else p.delete('caller'); setParams(p, { replace: true }) }}>
          <option value="">Everyone</option>
          {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </Select>
      </Card>
      <Card className="overflow-x-auto">
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : !data?.length ? (
          <EmptyState title="No activity in this period" description="Try a wider date range." />
        ) : (
          <table className="w-full min-w-176 text-sm">
            <thead><tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-500">
              <th className="p-3">Day</th><th className="p-3">Person</th><th className="p-3 text-right">Calls</th><th className="p-3 text-right">Connected</th>
              <th className="p-3 text-right">Interested</th><th className="p-3">First call</th><th className="p-3">Last call</th><th className="p-3">Checked in</th><th className="p-3">Checked out</th><th className="p-3 text-right">Time in</th>
            </tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={`${r.profile_id}-${r.day}`} className="border-b border-slate-50">
                  <td className="p-3 whitespace-nowrap">{formatDate(r.day)}</td>
                  <td className="p-3 font-medium">{r.calls > 0 ? <Link to={q(r)} className="hover:underline">{r.full_name}</Link> : r.full_name}</td>
                  <td className="p-3 text-right tabular-nums">{r.calls}</td><td className="p-3 text-right tabular-nums">{r.connected}</td><td className="p-3 text-right tabular-nums">{r.interested}</td>
                  <td className="p-3">{t(r.first_call)}</td><td className="p-3">{t(r.last_call)}</td><td className="p-3">{t(r.first_check_in)}</td><td className="p-3">{t(r.last_check_out)}</td><td className="p-3 text-right">{hm(r.minutes_in)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">“Checked in/out” comes from the Check-ins page. Click a name to see that person’s individual call logs for this period.</p>
    </div>
  )
}
