import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, FileText, Plus, Search } from 'lucide-react'
import { todayYmd, ymdToString } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader, Tabs } from '@/components/ui/display'
import { Input } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useBusinessProfile, useInvoices, useInvoiceSummary } from './api'
import { BusinessProfileDialog } from './BusinessProfileDialog'
import { inr, invoiceState, type InvoiceState } from './money'
import { InvoiceStateBadge } from './ui'

type Tab = 'all' | 'draft' | 'due' | 'paid' | 'overdue' | 'void'

export function InvoicesPage() {
  const navigate = useNavigate()
  const q = useInvoices()
  const summary = useInvoiceSummary()
  const profile = useBusinessProfile()
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [bizOpen, setBizOpen] = useState(false)
  const today = ymdToString(todayYmd())

  const rows = useMemo(() => (q.data ?? []).map((i) => ({ i, state: invoiceState(i, today) })), [q.data, today])
  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: rows.length, draft: 0, due: 0, paid: 0, overdue: 0, void: 0 }
    for (const r of rows) { if (r.state === 'draft') c.draft++; else if (r.state === 'paid') c.paid++; else if (r.state === 'overdue') c.overdue++; else if (r.state === 'void') c.void++; else c.due++ }
    return c
  }, [rows])
  const shown = rows.filter(({ i, state }) => {
    const okTab = tab === 'all' || (tab === 'due' ? state === 'sent' || state === 'partial' : state === (tab as InvoiceState))
    const t = search.trim().toLowerCase()
    return okTab && (!t || i.number.toLowerCase().includes(t) || i.bill_to_name.toLowerCase().includes(t) || (i.bill_to_subtitle ?? '').toLowerCase().includes(t))
  })
  const s = summary.data

  return (
    <div>
      <PageHeader title="Invoices 🧾" subtitle="Create, send and track invoices in the Gari Tech template."
        actions={<><Button variant="secondary" onClick={() => setBizOpen(true)}><Building2 className="size-4" /> Business details</Button><ButtonLink to="/invoices/new"><Plus className="size-4" /> New invoice</ButtonLink></>} />

      {!profile.isLoading && !profile.data && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
          <p><strong>Set up your business details first</strong> — they print on every invoice (name, phone, email, website).</p>
          <Button size="sm" variant="dark" onClick={() => setBizOpen(true)}>Add details</Button>
        </div>
      )}

      <section aria-label="Invoice totals" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Billed (sent)', value: s?.billed_paise, tone: 'text-navy-950' },
          { label: 'Collected', value: s?.collected_paise, tone: 'text-emerald-700' },
          { label: 'Still to collect', value: s?.outstanding_paise, tone: 'text-navy-950' },
          { label: `Overdue${s?.overdue_count ? ` (${s.overdue_count})` : ''}`, value: s?.overdue_paise, tone: s?.overdue_paise ? 'text-red-700' : 'text-slate-400' },
        ].map((t) => (
          <div key={t.label} className="lift rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
            <p className="text-xs font-medium text-slate-500">{t.label}</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${t.tone}`}>{s ? inr(t.value) : '…'}</p>
          </div>
        ))}
      </section>

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'all', label: 'All', count: counts.all }, { value: 'draft', label: 'Drafts', count: counts.draft }, { value: 'due', label: 'Awaiting payment', count: counts.due },
          { value: 'overdue', label: 'Overdue', count: counts.overdue }, { value: 'paid', label: 'Paid', count: counts.paid }, { value: 'void', label: 'Void', count: counts.void },
        ]} />
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input aria-label="Search invoices" placeholder="Search name or number" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <Card>
        {q.isLoading ? <PageLoader /> : q.error ? <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} /> : !shown.length ? (
          <EmptyState icon={<FileText className="size-6" />} title={rows.length ? 'No invoices match' : 'No invoices yet'} description={rows.length ? 'Try another tab or search.' : 'Create your first invoice — it takes about a minute.'}
            action={!rows.length ? <ButtonLink to="/invoices/new"><Plus className="size-4" /> New invoice</ButtonLink> : undefined} />
        ) : (
          <>
            <ul className="divide-y divide-slate-100 md:hidden">
              {shown.map(({ i, state }) => (
                <li key={i.id}><Link to={`/invoices/${i.id}`} className="block px-4 py-3">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium text-navy-950">{i.bill_to_name}</span><span className="font-semibold tabular-nums">{inr(i.total_paise)}</span></div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500"><span>{i.number} · {formatDate(i.issue_date)}</span><InvoiceStateBadge state={state} /></div>
                </Link></li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-medium tracking-wide text-slate-500 uppercase"><tr>
                  <th className="px-4 py-3">Invoice</th><th className="px-4 py-3">Bill to</th><th className="px-4 py-3">Issued</th><th className="px-4 py-3">Due</th>
                  <th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3 text-right">Still due</th><th className="px-4 py-3">Status</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map(({ i, state }) => (
                    <tr key={i.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/invoices/${i.id}`)}>
                      <td className="px-4 py-3 font-medium text-navy-950"><Link to={`/invoices/${i.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{i.number}</Link></td>
                      <td className="px-4 py-3">{i.bill_to_name}{i.bill_to_subtitle && <span className="block text-xs text-slate-500">{i.bill_to_subtitle}</span>}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(i.issue_date)}</td>
                      <td className="px-4 py-3 text-slate-600">{i.due_date ? formatDate(i.due_date) : '—'}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{inr(i.total_paise)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{state === 'draft' || state === 'void' ? '—' : inr(Math.max(i.total_paise - i.paid_paise, 0))}</td>
                      <td className="px-4 py-3"><InvoiceStateBadge state={state} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
      {bizOpen && <BusinessProfileDialog onClose={() => setBizOpen(false)} />}
    </div>
  )
}
