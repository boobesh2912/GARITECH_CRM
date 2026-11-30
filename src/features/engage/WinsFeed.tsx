import { Calendar, CheckCircle2, MessageCircle, PartyPopper, Trophy } from 'lucide-react'
import { formatRelative } from '@/lib/format'
import { Card, CardHeader } from '@/components/ui/display'
import type { Win } from '@/types/db'
import { useTeamWins } from './api'

const ICON: Record<Win['kind'], { Icon: typeof Trophy; tone: string }> = {
  meeting: { Icon: Calendar, tone: 'bg-violet-50 text-violet-700' }, interested: { Icon: PartyPopper, tone: 'bg-brand-100 text-brand-700' },
  reply: { Icon: MessageCircle, tone: 'bg-sky-50 text-sky-700' }, won: { Icon: Trophy, tone: 'bg-emerald-50 text-emerald-700' }, task: { Icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
}

/** Good news only — a feed of wins, not a ranking of people. */
export function WinsFeed() {
  const q = useTeamWins()
  return (
    <Card>
      <CardHeader title="Team wins 🏆" subtitle="Little victories from the last two weeks" />
      {!q.data?.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">No wins yet — the first one is yours to take 👀</p> : (
        <ul className="divide-y divide-slate-100">
          {q.data.map((w, i) => {
            const { Icon, tone } = ICON[w.kind]
            return (
              <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="size-4" aria-hidden /></span>
                <span className="min-w-0 flex-1 text-navy-950"><strong className="font-semibold">{w.who}</strong> {w.what}</span>
                <span className="shrink-0 text-xs text-slate-400">{formatRelative(w.happened_at)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
