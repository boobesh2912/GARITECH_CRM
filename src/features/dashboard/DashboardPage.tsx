import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowRight, CalendarClock, ClipboardCheck, Hourglass, PhoneCall, UserPlus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { cn } from '@/lib/cn'
import { computeRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { dayPart, pct } from '@/lib/format'
import { Card, CardHeader, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import type { DashboardMetrics } from '@/types/db'
import { useDashboardMetrics } from './api'
import { RangePicker } from './RangePicker'
import { FuelCard } from '@/features/fuel/FuelCard'
import { CheckInCard } from '@/features/attendance/CheckInCard'
import { MoneySnapshot } from '@/features/money/MoneySnapshot'
import { RadarTeaser } from '@/features/radar/RadarTeaser'
import { MyProgressCard } from '@/features/engage/MyProgressCard'
import { WinsFeed } from '@/features/engage/WinsFeed'
import { CountUp } from '@/components/ui/CountUp'
import { PushCard } from '@/features/push/PushCard'
import { TeamBoard } from '@/features/board/TeamBoard'

function rangeQuery(from: Date, to: Date) {
  return `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
}

function Metric({ label, value, hint, to, tone = 'default' }: { label: string; value: ReactNode; hint?: ReactNode; to?: string; tone?: 'default' | 'alert' | 'brand' }) {
  const body = (
    <div className={cn('h-full rounded-xl p-4 ring-1 transition-colors',
      tone === 'alert' ? 'bg-red-50 ring-red-200' : tone === 'brand' ? 'bg-navy-950 text-white ring-navy-950' : 'bg-white ring-slate-200/80 shadow-sm',
      to && 'lift hover:ring-navy-300')}>
      <p className={cn('text-xs font-medium', tone === 'brand' ? 'text-navy-200' : tone === 'alert' ? 'text-red-800' : 'text-slate-500')}>{label}</p>
      <p className={cn('mt-1 text-2xl font-semibold tabular-nums', tone === 'brand' ? 'text-brand-300' : tone === 'alert' ? 'text-red-800' : 'text-navy-950')}>{typeof value === 'number' ? <CountUp value={value} /> : value}</p>
      {hint && <p className={cn('mt-1 text-xs', tone === 'brand' ? 'text-navy-200' : 'text-slate-500')}>{hint}</p>}
    </div>
  )
  return to ? <Link to={to} className="block">{body}</Link> : body
}

function BarList({ items, total, hrefFor, empty }: { items: Array<{ key: string; label: string; count: number; muted?: boolean }>; total: number; hrefFor?: (key: string) => string; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  if (!total) return <p className="px-4 py-6 text-center text-sm text-slate-500">{empty}</p>
  return (
    <ul className="space-y-2 p-4">
      {items.map((i) => {
        const row = (
          <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-slate-700">{i.label}</span>
            <span className="h-2.5 rounded-full bg-slate-100" aria-hidden>
              <span className={cn('block h-full rounded-full', i.muted ? 'bg-slate-400' : 'bg-navy-800')} style={{ width: `${(i.count / max) * 100}%` }} />
            </span>
            <span className="w-14 text-right font-medium tabular-nums text-navy-950">{i.count}<span className="ml-1 text-xs font-normal text-slate-400">{pct(i.count, total)}</span></span>
          </div>
        )
        return <li key={i.key}>{hrefFor && i.count ? <Link to={hrefFor(i.key)} className="block rounded hover:bg-slate-50">{row}</Link> : row}</li>
      })}
    </ul>
  )
}

export function DashboardPage() {
  const { profile, can } = useAuth()
  const teamView = can('dashboard.view_team')
  const [range, setRange] = useState(() => computeRange('today'))
  const [scope, setScope] = useState<'team' | 'me'>(teamView ? 'team' : 'me')
  const userId = scope === 'team' ? null : profile!.id
  const { data: m, isLoading, error, refetch, isFetching } = useDashboardMetrics(range.from, range.to, userId)
  const hasSales = can('leads.view')
  const rq = rangeQuery(range.from, range.to)
  const callerQ = userId ? `&caller=${userId}` : ''
  const firstName = profile?.full_name.split(' ')[0]

  return (
    <div>
      <PageHeader
        title={`${dayPart()}, ${firstName} 👋`}
        subtitle={scope === 'team' ? 'Here’s how the team is doing. Tap any number to see what’s behind it.' : 'Your day, your numbers. Let’s go.'}
        actions={(
          <div className="flex flex-wrap gap-2">
            {teamView && (
              <div role="radiogroup" aria-label="Scope" className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200">
                {(['team', 'me'] as const).map((s) => (
                  <button key={s} role="radio" aria-checked={scope === s} type="button" onClick={() => setScope(s)}
                    className={cn('h-8 rounded-md px-3 text-sm font-medium', scope === s ? 'bg-navy-900 text-white' : 'text-slate-600')}>
                    {s === 'team' ? 'Team' : 'Me'}
                  </button>
                ))}
              </div>
            )}
            <RangePicker value={range} onChange={setRange} />
          </div>
        )}
      />
      <div className="mb-5"><TeamBoard /></div>
      <RadarTeaser />
      {can('calls.log') && (
        <Link to="/queue" className="mb-5 flex items-center justify-between gap-3 rounded-2xl bg-linear-to-r from-navy-900 to-navy-700 px-5 py-4 text-white shadow-sm hover:opacity-95">
          <span><span className="block text-base font-semibold">Start calling 📞</span><span className="block text-sm text-navy-100">Your queue is sorted — one tap logs each call.</span></span>
          <ArrowRight className="size-5 shrink-0" aria-hidden />
        </Link>
      )}
      <div className="mb-5"><PushCard compact /></div>
      <div className="mb-5 grid gap-3 lg:grid-cols-2"><FuelCard /><CheckInCard /></div>
      <div className="mb-5"><MyProgressCard /></div>
      <div className="mb-5"><WinsFeed /></div>
      <div className="mb-5"><MoneySnapshot /></div>
      {isLoading ? <PageLoader /> : error ? <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card> : m && (
        <div className={cn('space-y-5 transition-opacity', isFetching && 'opacity-70')}>
          <AttentionStrip m={m} hasSales={hasSales} scope={scope} />
          {hasSales && <SalesSection m={m} rangeLabel={range.label} rq={rq} callerQ={callerQ} />}
          <TasksSection m={m} />
          {hasSales && scope === 'team' && <TeamTable m={m} rq={rq} />}
        </div>
      )}
    </div>
  )
}

function AttentionStrip({ m, hasSales, scope }: { m: DashboardMetrics; hasSales: boolean; scope: 'team' | 'me' }) {
  const items: Array<{ icon: typeof AlertCircle; label: string; count: number; to: string; alert?: boolean }> = []
  if (hasSales) {
    items.push({ icon: AlertCircle, label: 'Overdue follow-ups', count: m.follow_ups.overdue, to: '/follow-ups', alert: true })
    items.push({ icon: CalendarClock, label: 'Follow-ups due today', count: m.follow_ups.due_today, to: '/follow-ups' })
  }
  items.push({ icon: ClipboardCheck, label: 'Overdue tasks', count: m.tasks.overdue, to: '/tasks', alert: true })
  if (scope === 'team') {
    items.push({ icon: Hourglass, label: 'Awaiting your approval', count: m.tasks.awaiting_approval, to: '/tasks' })
    items.push({ icon: ClipboardCheck, label: 'Submitted for review', count: m.tasks.submitted, to: '/tasks' })
  }
  if (hasSales && scope === 'team') items.push({ icon: UserPlus, label: 'Open leads (anyone can call)', count: m.leads.unassigned, to: '/leads?owner=unassigned' })
  return (
    <section aria-label="Needs attention" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {items.map((i) => (
        <Link key={i.label} to={i.to} className={cn('flex items-center gap-3 rounded-xl p-3 ring-1 transition-colors',
          i.count && i.alert ? 'bg-red-50 ring-red-200 hover:bg-red-100' : i.count ? 'bg-brand-50 ring-brand-200 hover:bg-brand-100' : 'bg-white ring-slate-200 hover:bg-slate-50')}>
          <i.icon className={cn('size-5 shrink-0', i.count && i.alert ? 'text-red-700' : i.count ? 'text-brand-700' : 'text-slate-400')} aria-hidden />
          <span className="min-w-0">
            <span className="block text-xl leading-none font-semibold tabular-nums text-navy-950">{i.count}</span>
            <span className="mt-1 block text-xs leading-tight text-slate-600">{i.label}</span>
          </span>
        </Link>
      ))}
    </section>
  )
}

function SalesSection({ m, rangeLabel, rq, callerQ }: { m: DashboardMetrics; rangeLabel: string; rq: string; callerQ: string }) {
  const c = m.calls
  const calls = `/calls?${rq}${callerQ}`
  return (
    <>
      <section aria-label="Calling activity" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric tone="brand" label={`Call attempts · ${rangeLabel}`} value={c.attempts} hint="Every logged attempt" to={calls} />
        <Metric label="Unique leads called" value={c.unique_leads} hint="Distinct leads with ≥1 call" to={calls} />
        <Metric label="Connected" value={c.connected} hint={`${pct(c.connected, c.attempts)} of attempts`} to={`${calls}&connected=1`} />
        <Metric label="Interested prospects" value={c.interested_leads} hint="Distinct leads showing interest" to={`${calls}&outcome=__interest`} />
        <Metric label="Meetings booked" value={c.meetings_booked} hint={`${pct(c.meetings_booked, c.connected)} of connected calls`} to={`${calls}&outcome=meeting_booked`} />
        <Metric label="Leads added" value={m.leads.added_in_period} hint={`${m.leads.added_today} today · ${m.leads.total} active in total`} to="/leads" />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Call outcomes" subtitle={`${c.attempts} attempts · ${c.connected} connected · ${c.not_connected} not connected`} />
          <BarList empty="No calls logged in this period." total={c.attempts}
            items={c.by_outcome.filter((o) => o.count > 0).map((o) => ({ key: o.key, label: o.label, count: o.count, muted: !o.is_connected }))}
            hrefFor={(k) => `${calls}&outcome=${k}`} />
        </Card>
        <Card>
          <CardHeader title="Pipeline by stage" subtitle="Current snapshot of active leads (not limited to the period)" />
          <BarList empty="No leads yet — add or import your first prospects." total={m.leads.total}
            items={m.leads.by_stage.filter((s) => s.count > 0)} hrefFor={(k) => `/leads?stage=${k}`} />
        </Card>
      </div>

      {c.rejection_reasons.length > 0 && (
        <Card>
          <CardHeader title="Why prospects said no" subtitle="From calls marked Not Interested or No Requirement in this period" />
          <BarList empty="" total={c.rejection_reasons.reduce((s, r) => s + r.count, 0)}
            items={c.rejection_reasons.map((r) => ({ key: r.label, label: r.label, count: r.count, muted: r.label === 'No reason given' }))} />
        </Card>
      )}
    </>
  )
}

function TasksSection({ m }: { m: DashboardMetrics }) {
  const t = m.tasks
  return (
    <section aria-label="Tasks" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
      <Metric label="Open tasks" value={t.pending} hint={`${t.in_progress} in progress`} to="/tasks" />
      <Metric label="Overdue" value={t.overdue} tone={t.overdue ? 'alert' : 'default'} to="/tasks" />
      <Metric label="Submitted for review" value={t.submitted} to="/tasks" />
      <Metric label="Revision required" value={t.revision_required} to="/tasks" />
      <Metric label="Blocked" value={t.blocked} tone={t.blocked ? 'alert' : 'default'} to="/tasks" />
      <Metric label="Done in period" value={t.done_in_period} hint="Approved or completed" to="/tasks" />
    </section>
  )
}

function TeamTable({ m, rq }: { m: DashboardMetrics; rq: string }) {
  const rows = useMemo(() => m.by_employee.filter((e) => e.attempts || e.leads_added), [m.by_employee])
  return (
    <Card>
      <CardHeader title="Team activity" subtitle="Calls are attributed to the person who made them; leads to the person who added them."
        action={<Link to="/reports" className="inline-flex items-center gap-1 text-sm font-medium text-navy-700 hover:underline">Full report <ArrowRight className="size-4" /></Link>} />
      {!rows.length ? <EmptyState icon={<PhoneCall className="size-6" />} title="Crickets… 🦗" description="No calls or new leads in this period. Go make some noise." /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">Person</th><th className="px-4 py-2.5 text-right">Attempts</th><th className="px-4 py-2.5 text-right">Unique leads</th>
                <th className="px-4 py-2.5 text-right">Connected</th><th className="px-4 py-2.5 text-right">Interested</th><th className="px-4 py-2.5 text-right">Meetings</th>
                <th className="px-4 py-2.5 text-right">Leads added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 font-medium text-navy-950"><Link to={`/calls?${rq}&caller=${e.id}`} className="hover:underline">{e.full_name}</Link></td>
                  <td className="px-4 py-2.5 text-right">{e.attempts}</td>
                  <td className="px-4 py-2.5 text-right">{e.unique_leads}</td>
                  <td className="px-4 py-2.5 text-right">{e.connected} <span className="text-xs text-slate-400">{pct(e.connected, e.attempts)}</span></td>
                  <td className="px-4 py-2.5 text-right">{e.interested_leads}</td>
                  <td className="px-4 py-2.5 text-right">{e.meetings_booked}</td>
                  <td className="px-4 py-2.5 text-right">{e.leads_added}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
