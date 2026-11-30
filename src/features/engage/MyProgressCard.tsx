import { useEffect } from 'react'
import { Flame } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { cn } from '@/lib/cn'
import { celebrate } from '@/lib/celebrate'
import { errorMessage } from '@/lib/errors'
import { Card } from '@/components/ui/display'
import { CountUp } from '@/components/ui/CountUp'
import { useToast } from '@/components/ui/Toast'
import { useDailyProgress } from './api'

function Ring({ value, goal, label, tone }: { value: number; goal: number; label: string; tone: string }) {
  const pct = Math.min(1, goal ? value / goal : 0)
  const r = 34, c = 2 * Math.PI * r
  return (
    <div className="flex items-center gap-3">
      <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`${label}: ${value} of ${goal}`}>
        <circle cx="42" cy="42" r={r} fill="none" strokeWidth="9" className="stroke-slate-100" />
        <circle cx="42" cy="42" r={r} fill="none" strokeWidth="9" strokeLinecap="round" className={cn('transition-[stroke-dashoffset] duration-1000 ease-out', tone)}
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 42 42)" />
        <text x="42" y="47" textAnchor="middle" className="fill-navy-950 text-[17px] font-semibold tabular-nums">{Math.round(pct * 100)}%</text>
      </svg>
      <div>
        <p className="text-2xl font-semibold tabular-nums text-navy-950"><CountUp value={value} /><span className="text-sm font-normal text-slate-400"> / {goal}</span></p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </div>
  )
}

function mood(pct: number, active: boolean) {
  if (pct >= 1) return 'Goal smashed 🔥 Everything from here is bonus.'
  if (pct >= 0.7) return 'Almost there — finish strong 💪'
  if (pct >= 0.3) return 'Rolling now. Keep the streak alive ⚡'
  return active ? 'Good start. Next one’s easier.' : 'Fresh day, clean slate. First call breaks the ice 🧊'
}

/** Daily goal rings + streak. Celebrates once per day when the call goal is hit. */
export function MyProgressCard() {
  const { can, profile } = useAuth()
  const toast = useToast()
  const q = useDailyProgress()
  const p = q.data
  const doesCalls = can('calls.log')

  useEffect(() => {
    if (!p || !doesCalls || p.calls_today < p.call_goal) return
    const key = `goal-celebrated-${profile!.id}-${new Date().toISOString().slice(0, 10)}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch { /* storage blocked: celebrate anyway */ }
    celebrate(70); toast.success(`Daily goal hit — ${p.call_goal} calls! 🎉`)
  }, [p, doesCalls, profile, toast])

  if (!doesCalls) return null
  if (q.error) return <Card className="p-4 text-sm text-slate-500">{errorMessage(q.error)}</Card>
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-navy-950">Today’s mission 🎯</h2>
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1', (p?.streak_days ?? 0) > 0 ? 'bg-orange-50 text-orange-700 ring-orange-200' : 'bg-slate-50 text-slate-500 ring-slate-200')}
          title="Days in a row with at least one call or LinkedIn touch">
          <Flame className={cn('size-4', (p?.streak_days ?? 0) > 0 && 'animate-pulse')} aria-hidden />
          {p ? `${p.streak_days}-day streak` : '…'}
        </span>
      </div>
      {!p ? <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-100" /> : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Ring value={p.calls_today} goal={p.call_goal} label="calls today" tone="stroke-brand-500" />
            <Ring value={p.outreach_today} goal={p.outreach_goal} label="LinkedIn touches today" tone="stroke-[#0a66c2]" />
          </div>
          <p className="mt-3 text-sm text-slate-600">{mood(p.call_goal ? p.calls_today / p.call_goal : 0, p.active_today)}</p>
        </>
      )}
    </Card>
  )
}
