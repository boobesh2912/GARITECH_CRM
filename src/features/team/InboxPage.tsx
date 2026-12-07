import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Phone, RotateCcw } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { Input } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { useActionInbox, useMarkActioned, type InboxRow } from './api'

const URGENCY: Record<number, { label: string; tone: string }> = {
  1: { label: 'Send now', tone: 'bg-red-50 text-red-700' },
  2: { label: 'Meeting', tone: 'bg-amber-50 text-amber-700' },
  3: { label: 'Interested', tone: 'bg-emerald-50 text-emerald-700' },
  4: { label: 'Follow up', tone: 'bg-sky-50 text-sky-700' },
  5: { label: 'Has a to-do', tone: 'bg-slate-100 text-slate-600' },
}

function waiting(h: number) { return h < 1 ? 'just now' : h < 24 ? `${h}h waiting` : `${Math.floor(h / 24)}d waiting` }

function Item({ r, done }: { r: InboxRow; done: boolean }) {
  const toast = useToast()
  const mark = useMarkActioned()
  const [note, setNote] = useState('')
  const u = URGENCY[r.urgency] ?? { label: 'Request', tone: 'bg-slate-100 text-slate-600' }
  const go = (reopen?: boolean) => mark.mutate({ callId: r.call_id, note, reopen }, {
    onSuccess: () => toast.success(reopen ? 'Moved back to open' : 'Marked done ✅'), onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.tone}`}>{u.label}</span>
        <Link to={`/leads/${r.lead_id}`} className="font-medium text-slate-900 hover:underline">{r.business_name}</Link>
        <Badge>{r.outcome_label}</Badge>
        {r.phone && <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-sm text-brand-700"><Phone className="size-3.5" />{r.phone}</a>}
      </div>
      <p className="mt-1 text-xs text-slate-500">{r.caller_name} · {formatDateTime(r.called_at)}{!done && ` · ${waiting(r.waiting_hours)}`}</p>
      {r.next_action && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><b>To do:</b> {r.next_action}</p>}
      {r.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700"><b>What happened on the call:</b> {r.notes}</p>}
      {done ? (
        <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
          <span>Done by {r.done_by_name} · {formatDateTime(r.done_at)}{r.done_note ? ` · “${r.done_note}”` : ''}</span>
          <Button size="sm" variant="ghost" loading={mark.isPending} onClick={() => go(true)}><RotateCcw className="size-3.5" /> Reopen</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Input aria-label="Note (optional)" className="min-w-48 flex-1" placeholder="Optional note, e.g. “sent on WhatsApp”" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" loading={mark.isPending} onClick={() => go()}><Check className="size-4" /> Mark done</Button>
        </div>
      )}
    </li>
  )
}

/** Founder inbox: what interns asked for on calls (send pricing/portfolio, follow up…), most urgent first. */
export function InboxPage() {
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const { data, isLoading, error, refetch } = useActionInbox(tab)
  return (
    <div>
      <PageHeader title="Intern requests 📬" subtitle="What the team promised or asked for on sales calls, most urgent first." back={{ to: '/', label: 'Overview' }} />
      <div className="mb-3 flex gap-2">
        {(['open', 'done'] as const).map((k) => (
          <Button key={k} size="sm" variant={tab === k ? 'primary' : 'secondary'} onClick={() => setTab(k)}>{k === 'open' ? 'To do' : 'Done'}</Button>
        ))}
      </div>
      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : !data?.length ? (
          <EmptyState title={tab === 'open' ? 'Nothing waiting 🎉' : 'Nothing done yet'} description="When an intern logs a call needing pricing, a portfolio, a call back or a to-do, it shows up here." />
        ) : <ul className="divide-y divide-slate-100">{data.map((r) => <Item key={r.call_id} r={r} done={tab === 'done'} />)}</ul>}
      </Card>
    </div>
  )
}
