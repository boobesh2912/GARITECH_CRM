import { useState } from 'react'
import { Landmark, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { todayYmd, ymdToString } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatPaise, rupeesToPaise } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { FinanceEntry } from '@/types/db'
import { KIND_LABEL, useAddFinanceEntry, useArchiveFinanceEntry, useFinanceEntries, useFinanceOverview } from './api'

const CATEGORIES = ['Software & tools', 'Marketing & ads', 'Stipends', 'Equipment', 'Travel', 'Office & misc', 'Other']
const KIND_TONE = { investment: 'blue', return: 'green', expense: 'red' } as const

export function MoneyPage() {
  const { can } = useAuth()
  const toast = useToast()
  const overview = useFinanceOverview(true)
  const entries = useFinanceEntries(true)
  const archive = useArchiveFinanceEntry()
  const [addOpen, setAddOpen] = useState(false)
  const o = overview.data

  return (
    <div>
      <PageHeader title="Team money board 💸" subtitle="Where our money came from, what it earned, and where it went. Everyone on the team can see this."
        actions={can('finance.manage') ? <Button onClick={() => setAddOpen(true)}><Plus className="size-4" /> Add entry</Button> : undefined} />
      {overview.isLoading ? <PageLoader /> : overview.error ? <Card><ErrorState message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} /></Card> : o && (
        <div className="space-y-5">
          <MoneyTiles o={o} />
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Where the expenses went" />
              {!o.by_category.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">No expenses recorded.</p> : (
                <ul className="space-y-2 p-4">
                  {o.by_category.map((c) => (
                    <li key={c.category} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                      <span className="truncate text-slate-700">{c.category}</span>
                      <span className="h-2.5 rounded-full bg-slate-100" aria-hidden><span className="block h-full rounded-full bg-red-400" style={{ width: `${(c.amount_paise / Math.max(1, o.by_category[0]!.amount_paise)) * 100}%` }} /></span>
                      <span className="font-medium tabular-nums">{formatPaise(c.amount_paise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <CardHeader title="Month by month" subtitle="By the date each entry was recorded" />
              {!o.by_month.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">Nothing yet.</p> : (
                <table className="w-full text-left text-sm tabular-nums">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase"><tr><th className="px-4 py-2">Month</th><th className="px-3 py-2 text-right">Invested</th><th className="px-3 py-2 text-right">Returns</th><th className="px-3 py-2 text-right">Expenses</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {o.by_month.map((m) => (
                      <tr key={m.month}><td className="px-4 py-2 font-medium">{m.month}</td><td className="px-3 py-2 text-right">{formatPaise(m.invested_paise ?? 0)}</td><td className="px-3 py-2 text-right text-emerald-700">{formatPaise(m.returns_paise ?? 0)}</td><td className="px-3 py-2 text-right text-red-700">{formatPaise(m.expenses_paise ?? 0)}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
          <Card>
            <CardHeader title="All entries" />
            {entries.isLoading ? <PageLoader /> : !entries.data?.length ? <EmptyState icon={<Landmark className="size-6" />} title="No entries yet" description="Add what was invested, what came back, and what was spent." /> : (
              <ul className="divide-y divide-slate-100">
                {entries.data.map((e) => (
                  <li key={e.id} className="px-4 py-3 text-sm">
                    <div className="flex items-center gap-2">
                      <Badge tone={KIND_TONE[e.kind]}>{KIND_LABEL[e.kind]}</Badge>
                      <span className="font-semibold tabular-nums text-navy-950">{formatPaise(e.amount_paise)}</span>
                      {can('finance.manage') && (
                        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { if (window.confirm('Archive this entry? It disappears from totals but stays in the audit trail.')) void archive.mutateAsync({ id: e.id }).then(() => toast.success('Archived')).catch((err) => toast.error(errorMessage(err))) }}>Archive</Button>
                      )}
                    </div>
                    <p className="mt-1 text-slate-600">{[e.category, e.note].filter(Boolean).join(' — ') || '—'}</p>
                    <p className="text-xs text-slate-400">{e.period_start ? `${formatDate(e.period_start)} → ` : ''}{formatDate(e.entry_date)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {addOpen && <AddEntryDialog onClose={() => setAddOpen(false)} />}
    </div>
  )
}

export function MoneyTiles({ o }: { o: NonNullable<ReturnType<typeof useFinanceOverview>['data']> }) {
  const tiles = [
    { label: 'Invested', value: o.invested_paise, icon: Landmark, tone: 'text-sky-700 bg-sky-50' },
    { label: 'Returns (money we got)', value: o.returns_paise, icon: TrendingUp, tone: 'text-emerald-700 bg-emerald-50', hint: o.return_on_investment_pct != null ? `${o.return_on_investment_pct}% of what was invested` : undefined },
    { label: 'Expenses', value: o.expenses_paise, icon: TrendingDown, tone: 'text-red-700 bg-red-50' },
    { label: 'Balance', value: o.balance_paise, icon: Wallet, tone: o.balance_paise >= 0 ? 'text-navy-900 bg-brand-100' : 'text-red-800 bg-red-100', hint: 'Invested + returns − expenses' },
  ]
  return (
    <section aria-label="Money summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <span className={`inline-flex rounded-lg p-1.5 ${t.tone}`}><t.icon className="size-4" aria-hidden /></span>
          <p className="mt-2 text-xs font-medium text-slate-500">{t.label}</p>
          <p className="text-2xl font-semibold tabular-nums text-navy-950">{formatPaise(t.value)}</p>
          {t.hint && <p className="mt-0.5 text-xs text-slate-500">{t.hint}</p>}
        </div>
      ))}
    </section>
  )
}

function AddEntryDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const add = useAddFinanceEntry()
  const [kind, setKind] = useState<FinanceEntry['kind']>('expense')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(ymdToString(todayYmd()))
  const [from, setFrom] = useState('')
  const [category, setCategory] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const paise = rupeesToPaise(amount)
    if (!paise || Number.isNaN(paise) || paise <= 0) return setError('Enter an amount in rupees, more than zero.')
    if (from && from > date) return setError('“From” must be on or before the date.')
    try {
      await add.mutateAsync({ kind, amountPaise: paise, date, category, note, periodStart: from })
      toast.success('Entry added'); onClose()
    } catch (e) { setError(errorMessage(e)) }
  }
  return (
    <Dialog open onClose={onClose} title="Add a money entry" size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={add.isPending} onClick={() => void submit()}>Save</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="What is it?">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as FinanceEntry['kind'])}>
              <option value="investment">Invested (money put in)</option><option value="return">Returns (money we got)</option><option value="expense">Expense (money spent)</option>
            </Select>
          )}
        </Field>
        <Field label="Amount (₹)" required>{(id) => <Input id={id} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="15000" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Covers from (optional)" hint="For summaries like “last 3 months”.">{(id, d) => <Input id={id} aria-describedby={d} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        </div>
        <Field label="Category">
          {(id) => (<><Input id={id} list="money-cats" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Software & tools" /><datalist id="money-cats">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist></>)}
        </Field>
        <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}
