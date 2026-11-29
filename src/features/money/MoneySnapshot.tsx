import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { Card, CardHeader } from '@/components/ui/display'
import { useFinanceOverview } from './api'
import { MoneyTiles } from './MoneyPage'

/** Dashboard strip: shown to everyone who has the money-board permission. */
export function MoneySnapshot() {
  const { can } = useAuth()
  const q = useFinanceOverview(can('finance.view'))
  if (!can('finance.view')) return null
  return (
    <section aria-label="Team money">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-navy-950">Team money 💸</h2>
        <Link to="/money" className="inline-flex items-center gap-1 text-sm font-medium text-navy-700 hover:underline">Details <ArrowRight className="size-4" /></Link>
      </div>
      {q.data ? <MoneyTiles o={q.data} /> : q.error ? <Card><CardHeader title="Couldn’t load the money board" subtitle={errorMessage(q.error)} /></Card> : <div className="h-28 animate-pulse rounded-2xl bg-slate-200/60" />}
    </section>
  )
}
