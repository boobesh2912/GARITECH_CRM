import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, Check, Clock, Phone, X } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { StageBadge } from '@/features/leads/ui'
import { computeRange, isPast } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDateTime, formatRelative } from '@/lib/format'
import { telHref } from '@/lib/normalize'
import { useDirectory, useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader, Tabs } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import type { FollowUp } from '@/types/db'
import { useFollowUpCounts, useFollowUps, type FollowUpView } from './api'
import { FollowUpActionDialog } from './dialogs'

export function FollowUpsPage() {
  const { profile, can } = useAuth()
  const canSeeTeam = can('followups.manage_all') || can('dashboard.view_team')
  const [view, setView] = useState<FollowUpView>('overdue')
  const [owner, setOwner] = useState<string>('me')
  const today = useMemo(() => computeRange('today'), [])
  const bounds = { start: today.from.toISOString(), end: today.to.toISOString() }
  const counts = useFollowUpCounts(owner, profile!.id, bounds)
  const { data, isLoading, error, refetch } = useFollowUps(view, owner, profile!.id, bounds)
  const { data: directory } = useDirectory()
  const nameOf = useNameOf()
  const [action, setAction] = useState<{ fu: FollowUp; action: 'complete' | 'reschedule' | 'cancel' } | null>(null)

  const c = counts.data
  return (
    <div>
      <PageHeader
        title="Follow-ups"
        subtitle="Your daily queue. Overdue items first."
        actions={(
          <Select aria-label="Whose follow-ups" value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto min-w-44">
            <option value="me">My follow-ups</option>
            {canSeeTeam && <option value="all">Everyone</option>}
            {canSeeTeam && directory?.list.filter((p) => p.status === 'active' && p.id !== profile!.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
        )}
      />
      <Tabs className="mb-4" value={view} onChange={setView} items={[
        { value: 'overdue', label: 'Overdue', count: c?.overdue },
        { value: 'today', label: 'Later today', count: c?.today },
        { value: 'upcoming', label: 'Upcoming', count: c?.upcoming },
        { value: 'closed', label: 'History' },
      ]} />
      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> :
          !data?.rows.length ? (
            <EmptyState icon={<CalendarCheck className="size-6" />}
              title={view === 'overdue' ? 'Nothing overdue 🎉' : view === 'today' ? 'Nothing else due today' : view === 'upcoming' ? 'No upcoming follow-ups' : 'No closed follow-ups yet'}
              description={view === 'overdue' ? 'Lowkey crushing it. You’re on top of every follow-up.' : 'Follow-ups appear here when you schedule them from a lead or a call.'} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.rows.map((f) => {
                const overdue = f.status === 'pending' && isPast(f.due_at)
                const tel = telHref(f.lead?.phone)
                return (
                  <li key={f.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/leads/${f.lead_id}`} className="font-medium text-navy-950 hover:underline">{f.lead?.business_name ?? 'Lead'}</Link>
                        {f.lead && <StageBadge stageKey={f.lead.stage_key} />}
                        {f.status !== 'pending' && <Badge tone={f.status === 'completed' ? 'green' : 'neutral'}>{f.status}</Badge>}
                      </div>
                      <p className={`mt-0.5 flex items-center gap-1 text-sm ${overdue ? 'font-medium text-red-700' : 'text-slate-600'}`}>
                        <Clock className="size-3.5" aria-hidden /> {formatDateTime(f.due_at)} · {formatRelative(f.due_at)}
                        {owner !== 'me' && <span className="text-slate-500"> · {nameOf(f.owner_id)}</span>}
                      </p>
                      {f.note && <p className="mt-1 text-sm text-slate-700">{f.note}</p>}
                      {f.outcome_note && <p className="mt-1 text-sm text-slate-500">Outcome: {f.outcome_note}</p>}
                    </div>
                    {f.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        {tel && <a href={tel} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white" aria-label={`Call ${f.lead?.business_name}`}><Phone className="size-4" /> Call</a>}
                        <Button size="sm" variant="secondary" onClick={() => setAction({ fu: f, action: 'complete' })}><Check className="size-4" /> Done</Button>
                        <Button size="sm" variant="secondary" onClick={() => setAction({ fu: f, action: 'reschedule' })}>Reschedule</Button>
                        <Button size="sm" variant="ghost" onClick={() => setAction({ fu: f, action: 'cancel' })} aria-label="Cancel follow-up"><X className="size-4" /></Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
      </Card>
      <FollowUpActionDialog followUp={action?.fu ?? null} action={action?.action ?? null} onClose={() => setAction(null)} />
    </div>
  )
}
