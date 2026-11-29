import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthProvider'
import { RangePicker } from '@/features/dashboard/RangePicker'
import { computeRange, fromDateTimeLocal, toDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatTime } from '@/lib/format'
import { unwrap, useNameOf } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { AttendanceSession } from '@/types/db'
import { formatDuration, useAttendanceSummary, useForceCheckOut, useMySessions } from './api'
import { CheckInCard } from './CheckInCard'

export function AttendancePage() {
  const { profile, can } = useAuth()
  const [range, setRange] = useState(() => computeRange('week'))
  const team = can('attendance.view_team')
  const thirty = useMemo(() => computeRange('last30').from.toISOString(), [])
  const mine = useMySessions(profile!.id, thirty)
  const summary = useAttendanceSummary(range.from, range.to, team)

  return (
    <div className="space-y-5">
      <PageHeader title="Check-ins ⏱️" subtitle="Check in when you start, check out when you finish. Self-reported — no screen tracking, ever." />
      <CheckInCard />

      {team && (
        <>
          <OpenNow />
          <Card>
            <CardHeader title="Hours by person" subtitle={range.label} action={<RangePicker value={range} onChange={setRange} />} />
            {summary.isLoading ? <PageLoader /> : summary.error ? <ErrorState message={errorMessage(summary.error)} /> : !summary.data?.length ? <EmptyState title="No active team members" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-sm tabular-nums">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase"><tr><th className="px-4 py-2.5">Person</th><th className="px-3 py-2.5 text-right">Hours</th><th className="px-3 py-2.5 text-right">Days in</th><th className="px-3 py-2.5 text-right">Sessions</th><th className="px-3 py-2.5">Now</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.data.map((r) => (
                      <tr key={r.profile_id}>
                        <td className="px-4 py-2.5 font-medium text-navy-950"><Link to={`/people/${r.profile_id}`} className="hover:underline">{r.full_name}</Link></td>
                        <td className="px-3 py-2.5 text-right">{formatDuration(r.seconds_worked)}</td>
                        <td className="px-3 py-2.5 text-right">{r.days_present}</td>
                        <td className="px-3 py-2.5 text-right">{r.sessions}</td>
                        <td className="px-3 py-2.5">{r.checked_in_now ? <Badge tone={r.looks_forgotten ? 'amber' : 'green'}>{r.looks_forgotten ? 'In — forgot to check out?' : 'Checked in'}</Badge> : <span className="text-slate-400">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <Card>
        <CardHeader title="My last 30 days" />
        {mine.isLoading ? <PageLoader /> : !mine.data?.length ? <EmptyState title="No sessions yet" description="Hit Check in to start your first one." /> : (
          <ul className="divide-y divide-slate-100">
            {mine.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span><span className="font-medium text-navy-950">{formatDate(s.checked_in_at)}</span> <span className="text-slate-600">{formatTime(s.checked_in_at)} → {s.checked_out_at ? formatTime(s.checked_out_at) : 'now'}</span>
                  {s.work_note && <span className="block text-xs text-slate-500">{s.work_note}</span>}</span>
                <Badge tone={s.checked_out_at ? 'neutral' : 'green'}>{s.checked_out_at ? formatDuration((new Date(s.checked_out_at).getTime() - new Date(s.checked_in_at).getTime()) / 1000) : 'In progress'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/** Who is checked in right now — with a way for the founder to close a forgotten session. */
function OpenNow() {
  const { can } = useAuth()
  const nameOf = useNameOf()
  const toast = useToast()
  const force = useForceCheckOut()
  const [target, setTarget] = useState<AttendanceSession | null>(null)
  const [outAt, setOutAt] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const q = useQuery({
    queryKey: ['attendance', 'open-now'],
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await supabase.from('attendance_sessions').select('*').is('checked_out_at', null).order('checked_in_at')) as AttendanceSession[],
  })
  async function submit() {
    if (!target) return
    const iso = outAt ? fromDateTimeLocal(outAt) : null
    try { await force.mutateAsync({ sessionId: target.id, outAt: iso, note }); toast.success('Session closed'); setTarget(null) } catch (e) { setError(errorMessage(e)) }
  }
  return (
    <Card>
      <CardHeader title="Checked in right now" subtitle={q.data ? `${q.data.length} ${q.data.length === 1 ? 'person' : 'people'}` : undefined} />
      {!q.data?.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">Nobody’s checked in. Quiet office 🦗</p> : (
        <ul className="divide-y divide-slate-100">
          {q.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span><span className="font-medium text-navy-950">{nameOf(s.profile_id)}</span> <span className="text-slate-600">since {formatDateTime(s.checked_in_at)}</span></span>
              {can('employees.manage') && <Button size="sm" variant="ghost" onClick={() => { setOutAt(toDateTimeLocal(new Date())); setNote(''); setError(null); setTarget(s) }}>Close session</Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(target)} onClose={() => setTarget(null)} size="sm" title="Close this session" description={target ? `${nameOf(target.profile_id)} · checked in ${formatDateTime(target.checked_in_at)}` : ''}
        footer={<><Button variant="secondary" onClick={() => setTarget(null)}>Back</Button><Button variant="dark" loading={force.isPending} onClick={() => void submit()}>Close session</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="Checked out at (IST)" hint="Use their real finish time if they forgot to check out.">{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={outAt} onChange={(e) => setOutAt(e.target.value)} />}</Field>
          <Field label="Note (optional)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        </div>
      </Dialog>
    </Card>
  )
}
