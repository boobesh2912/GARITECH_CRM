import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, CalendarClock, ClipboardCheck, Crown, Flame, KeyRound, Radar, UserCheck, UserPlus } from 'lucide-react'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatPaise, formatTime } from '@/lib/format'
import { Card, CardHeader, ErrorState } from '@/components/ui/display'
import { CountUp } from '@/components/ui/CountUp'
import { PageLoader } from '@/components/ui/Spinner'
import { buildBrief, useFounderRadar } from './radarData'

function Decision({ icon: Icon, label, count, to, hot }: { icon: typeof KeyRound; label: string; count: number; to: string; hot?: boolean }) {
  return (
    <Link to={to} className={cn('lift flex items-center gap-3 rounded-2xl p-3.5 ring-1', count ? (hot ? 'bg-red-50 ring-red-200' : 'bg-brand-50 ring-brand-200') : 'bg-white ring-slate-200')}>
      <span className={cn('flex size-10 items-center justify-center rounded-xl', count ? (hot ? 'bg-red-100 text-red-700' : 'bg-brand-200 text-brand-700') : 'bg-slate-100 text-slate-400')}><Icon className="size-5" aria-hidden /></span>
      <span><span className="block text-2xl leading-none font-semibold tabular-nums text-navy-950"><CountUp value={count} /></span><span className="mt-1 block text-xs text-slate-600">{label}</span></span>
    </Link>
  )
}

function Delta({ now, before }: { now: number; before: number }) {
  if (now === before) return <span className="text-xs text-slate-400">same as yesterday</span>
  const up = now > before
  const Icon = up ? ArrowUp : ArrowDown
  return <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium', up ? 'text-emerald-700' : 'text-red-700')}><Icon className="size-3" aria-hidden />{Math.abs(now - before)} vs yesterday</span>
}

export function RadarPage() {
  const q = useFounderRadar()
  if (q.isLoading) return <PageLoader />
  if (q.error) return <Card><ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} /></Card>
  const r = q.data!
  const d = r.decisions
  const brief = buildBrief(r)
  const m = r.momentum
  const balance = r.money.invested_paise + r.money.returns_paise - r.money.expenses_paise

  return (
    <div className="space-y-5">
      <div className="grain relative overflow-hidden rounded-3xl bg-linear-to-br from-navy-950 via-navy-900 to-navy-800 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-brand-400/25 blur-3xl" aria-hidden />
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-400/15 px-3 py-1 text-xs font-semibold text-brand-200 ring-1 ring-brand-400/30"><Crown className="size-3.5" aria-hidden /> Leadership only · interns & staff never see this</p>
        <h1 className="mt-3 flex items-center gap-2 text-2xl font-semibold tracking-tight sm:text-3xl"><Radar className="size-7 text-brand-300" aria-hidden /> Founder Radar</h1>
        <p className="mt-1 text-lg font-medium text-brand-200">{brief.headline}</p>
        {brief.lines.length > 0 && <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm text-navy-100 sm:grid-cols-2">{brief.lines.map((l) => <li key={l} className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-brand-400" aria-hidden />{l}</li>)}</ul>}
      </div>

      <section aria-label="Needs your decision">
        <h2 className="mb-2 text-sm font-semibold text-navy-950">Needs your decision</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Decision icon={KeyRound} label="Access requests" count={d.access_requests} to="/people" />
          <Decision icon={UserCheck} label="New people to approve" count={d.pending_people} to="/people" />
          <Decision icon={ClipboardCheck} label="Task assignments to approve" count={d.task_assignments} to="/tasks" />
          <Decision icon={ClipboardCheck} label="Submissions to review" count={d.awaiting_review} to="/tasks?view=review" />
          <Decision icon={UserPlus} label="Hot leads nobody has taken" count={d.unassigned_hot_leads} to="/leads?owner=unassigned&priority=1" hot />
          <Decision icon={CalendarClock} label="Forgot to check out" count={d.forgotten_checkouts} to="/attendance" hot />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Momentum" subtitle="How the engine is running" />
          <div className="grid grid-cols-2 gap-4 p-4">
            <div><p className="text-xs text-slate-500">Calls today</p><p className="text-3xl font-semibold tabular-nums text-navy-950"><CountUp value={m.calls_today} /></p><Delta now={m.calls_today} before={m.calls_yesterday} /></div>
            <div><p className="text-xs text-slate-500">Connected today</p><p className="text-3xl font-semibold tabular-nums text-navy-950"><CountUp value={m.connected_today} /></p></div>
            <div><p className="text-xs text-slate-500">New leads (7 days)</p><p className="text-2xl font-semibold tabular-nums text-navy-950"><CountUp value={m.leads_added_7d} /></p></div>
            <div><p className="text-xs text-slate-500">LinkedIn replies (7 days)</p><p className="text-2xl font-semibold tabular-nums text-navy-950"><CountUp value={m.linkedin_replies_7d} /></p></div>
            <div><p className="text-xs text-slate-500">Meetings booked (7 days)</p><p className="text-2xl font-semibold tabular-nums text-navy-950"><CountUp value={m.meetings_booked_7d} /></p></div>
            <div><p className="text-xs text-slate-500">Money balance</p><p className={cn('text-2xl font-semibold tabular-nums', balance < 0 ? 'text-red-700' : 'text-navy-950')}>{formatPaise(balance)}</p><Link to="/money" className="text-xs text-navy-700 hover:underline">Open money board</Link></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Warm leads going cold 🧊" subtitle="Interested / in conversation, but nobody’s touched them in 3+ days" />
          {!r.hot_stale.length ? <p className="px-4 py-8 text-center text-sm text-slate-500">Nothing going cold. Everyone’s on it 👏</p> : (
            <ul className="divide-y divide-slate-100">
              {r.hot_stale.map((l) => (
                <li key={l.id}>
                  <Link to={`/leads/${l.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50">
                    <span className="min-w-0"><span className="block truncate font-medium text-navy-950">{l.name}</span><span className="text-xs text-slate-500">{l.owner ?? 'Open to anyone'} · {l.stage_key.replace(/_/g, ' ')}</span></span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-red-700"><Flame className="size-3.5" aria-hidden />{l.days_quiet}d quiet</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Internships ending soon" subtitle="Within 14 days (or already past)" />
          {!d.internships_ending.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">No end dates coming up.</p> : (
            <ul className="divide-y divide-slate-100">
              {d.internships_ending.map((x) => (
                <li key={x.id}><Link to={`/people/${x.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-slate-50"><span className="font-medium text-navy-950">{x.name}</span>
                  <span className={cn('text-xs font-medium', x.days_left < 0 ? 'text-red-700' : 'text-amber-700')}>{x.days_left < 0 ? `ended ${-x.days_left}d ago` : x.days_left === 0 ? 'ends today' : `${x.days_left}d left`} <ArrowRight className="inline size-3" aria-hidden /></span></Link></li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Who’s in right now" />
          {!r.checked_in_now.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">Nobody’s checked in 🦗</p> : (
            <ul className="divide-y divide-slate-100">
              {r.checked_in_now.map((p) => <li key={p.name + p.since} className="flex items-center justify-between px-4 py-2.5 text-sm"><span className="font-medium text-navy-950">🟢 {p.name}</span><span className="text-xs text-slate-500">since {formatTime(p.since)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-slate-500"><AlertTriangle className="size-3.5" aria-hidden /> Counts only — every number links to the real records. Co-founders see this too if you give them the Co-founder role.</p>
    </div>
  )
}
