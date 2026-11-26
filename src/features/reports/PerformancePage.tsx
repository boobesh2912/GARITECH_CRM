import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, Info } from 'lucide-react'
import { RangePicker } from '@/features/dashboard/RangePicker'
import { downloadCsv, toCsv } from '@/lib/csv'
import { computeRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { pct } from '@/lib/format'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import type { EmployeePerformanceRow } from '@/types/db'

const n = (v: unknown) => Number(v ?? 0)

export function PerformancePage() {
  const [range, setRange] = useState(() => computeRange('month'))
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['performance', range.from.toISOString(), range.to.toISOString()],
    queryFn: async () => (unwrap(await supabase.rpc('employee_performance', { p_from: range.from.toISOString(), p_to: range.to.toISOString() })) as EmployeePerformanceRow[])
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v])) as unknown as EmployeePerformanceRow),
  })
  const sales = (data ?? []).filter((r) => n(r.call_attempts) || n(r.leads_added) || n(r.leads_owned))
  const work = (data ?? []).filter((r) => n(r.tasks_assigned) || n(r.tasks_done) || n(r.tasks_overdue))

  function exportCsv() {
    if (!data) return
    const cols = Object.keys(data[0] ?? {}) as Array<keyof EmployeePerformanceRow>
    downloadCsv(`garitech-performance-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(cols, data.map((r) => cols.map((c) => r[c]))))
    void supabase.rpc('record_client_event', { p_action: 'export.report', p_details: { report: 'employee_performance', from: range.from, to: range.to } })
  }

  return (
    <div>
      <PageHeader title="Employee performance" subtitle="Measured from work records only — no hidden monitoring."
        actions={<><RangePicker value={range} onChange={setRange} />{data?.length ? <Button variant="secondary" onClick={exportCsv}><Download className="size-4" /> Export</Button> : null}</>} />
      <div className="mb-5 flex gap-2 rounded-xl bg-navy-50 p-4 text-sm text-navy-900 ring-1 ring-navy-100">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>Raw call volume is not a complete measure of performance. Read attempts alongside connection rate, interest, meetings, follow-up discipline and data quality. “Complete” leads have a phone or email, industry, source and city.</p>
      </div>
      {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : !data?.length ? <EmptyState title="No employees yet" /> : (
        <div className="space-y-5">
          <Card>
            <CardHeader title="Sales" subtitle={`${range.label} · calls by the person who made them; leads by the person who added them`} />
            {!sales.length ? <EmptyState title="No sales activity in this period" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] text-left text-sm tabular-nums">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Person</th><th className="px-3 py-2.5 text-right">Leads added</th><th className="px-3 py-2.5 text-right">Complete</th>
                      <th className="px-3 py-2.5 text-right">Dup. warnings</th><th className="px-3 py-2.5 text-right">Owned</th><th className="px-3 py-2.5 text-right">Attempts</th>
                      <th className="px-3 py-2.5 text-right">Unique leads</th><th className="px-3 py-2.5 text-right">Connected</th><th className="px-3 py-2.5 text-right">Interested</th>
                      <th className="px-3 py-2.5 text-right">Qualified</th><th className="px-3 py-2.5 text-right">Meetings</th><th className="px-3 py-2.5 text-right">Follow-ups on time</th>
                      <th className="px-3 py-2.5 text-right">Overdue FU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sales.map((r) => (
                      <tr key={r.profile_id}>
                        <td className="px-4 py-2.5"><Link to={`/people/${r.profile_id}`} className="font-medium text-navy-950 hover:underline">{r.full_name}</Link><span className="block text-xs text-slate-500">{r.role_name}</span></td>
                        <td className="px-3 py-2.5 text-right">{n(r.leads_added)}</td>
                        <td className="px-3 py-2.5 text-right">{pct(n(r.leads_added_complete), n(r.leads_added))}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.leads_added_with_duplicate_warning)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.leads_owned)}</td>
                        <td className="px-3 py-2.5 text-right"><Link className="hover:underline" to={`/calls?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}&caller=${r.profile_id}`}>{n(r.call_attempts)}</Link></td>
                        <td className="px-3 py-2.5 text-right">{n(r.unique_leads_called)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.connected_calls)} <span className="text-xs text-slate-400">{pct(n(r.connected_calls), n(r.call_attempts))}</span></td>
                        <td className="px-3 py-2.5 text-right">{n(r.interested_leads)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.qualified_leads)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.meetings_booked)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.follow_ups_completed_on_time)}/{n(r.follow_ups_completed)}</td>
                        <td className={`px-3 py-2.5 text-right ${n(r.follow_ups_overdue) ? 'font-medium text-red-700' : ''}`}>{n(r.follow_ups_overdue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Tasks" subtitle={`${range.label} · done = approved or completed`} />
            {!work.length ? <EmptyState title="No task activity in this period" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm tabular-nums">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr><th className="px-4 py-2.5">Person</th><th className="px-3 py-2.5 text-right">Assigned</th><th className="px-3 py-2.5 text-right">Done</th>
                      <th className="px-3 py-2.5 text-right">Deadlines met</th><th className="px-3 py-2.5 text-right">Revisions requested</th><th className="px-3 py-2.5 text-right">Overdue now</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {work.map((r) => (
                      <tr key={r.profile_id}>
                        <td className="px-4 py-2.5 font-medium text-navy-950">{r.full_name}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.tasks_assigned)}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.tasks_done)}</td>
                        <td className="px-3 py-2.5 text-right">{pct(n(r.tasks_done_on_time), n(r.tasks_done))}</td>
                        <td className="px-3 py-2.5 text-right">{n(r.revisions_requested)}</td>
                        <td className={`px-3 py-2.5 text-right ${n(r.tasks_overdue) ? 'font-medium text-red-700' : ''}`}>{n(r.tasks_overdue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
