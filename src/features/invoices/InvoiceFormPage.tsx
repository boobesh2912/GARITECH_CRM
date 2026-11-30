import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { todayYmd, ymdToString } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { rupeesToPaise } from '@/lib/format'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, ErrorState, PageHeader } from '@/components/ui/display'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { useBusinessProfile, useInvoice, useSaveInvoice, type Invoice, type InvoiceDraft } from './api'
import { InvoiceDocument } from './InvoiceDocument'
import { inr, invoiceTotals, lineAmount, type Layout } from './money'

interface Row { key: number; description: string; qty: string; price: string; base: string; percent: string }
const ITEM_PRESETS = ['Website Development', 'Website Redesign', 'Landing Page', 'Domain & Hosting (1 Year)', 'Domain + Hosting (2 Year)', 'Website Template', 'Content Marketing (monthly)', 'Reels / Video Editing']
const NOTE_PRESETS = [
  '50% Advance: Due at the start of the project to initiate work.',
  'Remaining Payment: Due after successful completion.',
  'Remaining Payment: Due after successful Google indexing.',
  '1 month of free website maintenance post-launch.',
]
const MAX_ROWS = 16
let keySeq = 1
const blankRow = (): Row => ({ key: keySeq++, description: '', qty: '1', price: '', base: '', percent: '' })
const money = (v: string) => { const p = rupeesToPaise(v); return p === null || Number.isNaN(p) ? 0 : p }

export function InvoiceFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const existing = useInvoice(id)
  const profile = useBusinessProfile()
  const save = useSaveInvoice()
  const today = ymdToString(todayYmd())

  const [loaded, setLoaded] = useState(false)
  const [f, setF] = useState({ name: '', subtitle: '', address: '', email: '', phone: '', issue: today, due: '', layout: 'standard' as Layout, discount: '', round: false, notes: '', lead: null as string | null })
  const [rows, setRows] = useState<Row[]>([blankRow()])
  const [error, setError] = useState<string | null>(null)

  // New invoice: default notes + optional prefill from a lead (?lead=...). Loaded once, during render (no effects needed).
  const leadId = params.get('lead')
  const leadQ = useQuery({
    queryKey: ['lead-for-invoice', leadId], enabled: Boolean(leadId && !id),
    queryFn: async () => unwrap(await supabase.from('leads').select('id, business_name, contact_person, email, phone, address').eq('id', leadId!).maybeSingle()) as
      { id: string; business_name: string; contact_person: string | null; email: string | null; phone: string | null; address: string | null } | null,
  })
  const [leadApplied, setLeadApplied] = useState(false)
  if (!id && !loaded && profile.isFetched) { setLoaded(true); setF((x) => ({ ...x, notes: profile.data?.default_notes ?? '' })) }
  if (!id && leadQ.data && !leadApplied) {
    const d = leadQ.data
    setLeadApplied(true)
    setF((x) => ({ ...x, lead: d.id, name: d.contact_person || d.business_name, subtitle: d.contact_person ? d.business_name : '', email: d.email ?? '', phone: d.phone ?? '', address: d.address ?? '' }))
  }

  // Edit: load the saved invoice into the form (once)
  if (id && !loaded && existing.data?.invoice) {
    const inv = existing.data.invoice
    setLoaded(true)
    setF({ name: inv.bill_to_name, subtitle: inv.bill_to_subtitle ?? '', address: inv.bill_to_address ?? '', email: inv.bill_to_email ?? '', phone: inv.bill_to_phone ?? '', issue: inv.issue_date, due: inv.due_date ?? '',
      layout: inv.layout, discount: inv.discount_paise ? String(inv.discount_paise / 100) : '', round: inv.round_total, notes: inv.notes ?? '', lead: inv.lead_id })
    setRows(existing.data.items.map((i) => ({ key: keySeq++, description: i.description, qty: String(i.qty), price: i.unit_price_paise ? String(i.unit_price_paise / 100) : '', base: i.base_paise ? String(i.base_paise / 100) : '', percent: i.percent == null ? '' : String(i.percent) })))
  }

  const lines = useMemo(() => rows.map((r) => ({
    qty: Number(r.qty) > 0 ? Number(r.qty) : 1, unit_price_paise: money(r.price), base_paise: money(r.base), percent: Number(r.percent) || 0,
  })), [rows])
  const totals = invoiceTotals(f.layout, lines, money(f.discount), f.round)

  // Live preview built from the same inputs (final numbers always come from the server on save).
  const previewInvoice = useMemo<Invoice>(() => ({
    id: 'preview', number: existing.data?.invoice?.number ?? `${profile.data?.invoice_prefix ?? 'GT'}-${f.issue.slice(0, 4)}-###`, status: 'draft', layout: f.layout, issue_date: f.issue || today, due_date: f.due || null,
    sent_at: null, bill_to_name: f.name || 'Client name', bill_to_subtitle: f.subtitle || null, bill_to_address: f.address || null, bill_to_email: f.email || null, bill_to_phone: f.phone || null,
    lead_id: null, discount_paise: money(f.discount), round_total: f.round, subtotal_paise: totals.subtotal, total_paise: totals.total, paid_paise: 0, notes: f.notes, void_reason: null, created_at: '',
  }), [f, totals.subtotal, totals.total, profile.data, existing.data, today])
  const previewItems = useMemo(() => rows.map((r, i) => ({
    id: String(r.key), position: i, description: r.description || 'Item', qty: lines[i]!.qty, unit_price_paise: lines[i]!.unit_price_paise, base_paise: lines[i]!.base_paise, percent: lines[i]!.percent,
    amount_paise: lineAmount(f.layout, lines[i]!),
  })), [rows, lines, f.layout])

  if (id && existing.isLoading) return <PageLoader />
  if (id && existing.error) return <ErrorState message={errorMessage(existing.error)} />
  if (id && existing.data && !existing.data.invoice) return <ErrorState message="Invoice not found." />

  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function submit() {
    if (!f.name.trim()) return setError('Who is this invoice for? Add the client’s name.')
    if (!f.issue) return setError('Choose the issue date.')
    if (f.due && f.due < f.issue) return setError('The due date can’t be before the issue date.')
    const filled = rows.filter((r) => r.description.trim())
    if (!filled.length) return setError('Add at least one line item with a description.')
    for (const r of filled) {
      if (f.layout === 'standard' && (r.price.trim() === '' || Number.isNaN(rupeesToPaise(r.price)))) return setError(`Enter a price for “${r.description}”.`)
      if (f.layout === 'commission' && (r.base.trim() === '' || r.percent.trim() === '' || Number.isNaN(rupeesToPaise(r.base)) || !(Number(r.percent) >= 0))) return setError(`Enter the price and percentage for “${r.description}”.`)
      if (!(Number(r.qty) > 0)) return setError(`Quantity for “${r.description}” must be above zero.`)
    }
    if (money(f.discount) && Number.isNaN(rupeesToPaise(f.discount))) return setError('Discount must be an amount in rupees.')
    setError(null)
    const draft: InvoiceDraft = {
      bill_to_name: f.name.trim(), bill_to_subtitle: f.subtitle.trim(), bill_to_address: f.address.trim(), bill_to_email: f.email.trim(), bill_to_phone: f.phone.trim(),
      issue_date: f.issue, due_date: f.due, layout: f.layout, discount_paise: money(f.discount), round_total: f.round, notes: f.notes, lead_id: f.lead,
      items: filled.map((r) => { const i = rows.indexOf(r); const l = lines[i]!; return { description: r.description.trim(), qty: l.qty, unit_price_paise: f.layout === 'standard' ? l.unit_price_paise : 0, base_paise: f.layout === 'commission' ? l.base_paise : null, percent: f.layout === 'commission' ? l.percent : null } }),
    }
    try {
      const newId = await save.mutateAsync({ id: id ?? null, draft })
      toast.success(id ? 'Invoice updated' : 'Invoice saved as a draft')
      navigate(`/invoices/${newId}`, { replace: true })
    } catch (e) { setError(errorMessage(e)) }
  }

  const commission = f.layout === 'commission'
  return (
    <div>
      <PageHeader title={id ? `Edit ${existing.data?.invoice?.number}` : 'New invoice'} back={{ to: id ? `/invoices/${id}` : '/invoices', label: id ? 'Back to invoice' : 'Invoices' }} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <form onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate className="min-w-0 space-y-5">
          <FormError message={error} />
          <Card>
            <CardHeader title="Bill to" />
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Field label="Client name" required>{(i) => <Input id={i} autoFocus={!id} value={f.name} onChange={set('name')} placeholder="Nandhinee Muthu" />}</Field>
              <Field label="Business / role (optional)" hint="Prints under the name, e.g. “Founder of Essential Counseling”.">{(i, d) => <Input id={i} aria-describedby={d} value={f.subtitle} onChange={set('subtitle')} />}</Field>
              <Field label="Email (optional)">{(i) => <Input id={i} type="email" inputMode="email" value={f.email} onChange={set('email')} />}</Field>
              <Field label="Phone (optional)">{(i) => <Input id={i} type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} />}</Field>
              <Field label="Address (optional)" className="sm:col-span-2">{(i) => <Input id={i} value={f.address} onChange={set('address')} />}</Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Invoice" />
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Field label="Issue date" required>{(i) => <Input id={i} type="date" value={f.issue} onChange={set('issue')} />}</Field>
              <Field label="Due date (optional)">{(i) => <Input id={i} type="date" min={f.issue} value={f.due} onChange={set('due')} />}</Field>
              <Field label="Layout" className="sm:col-span-2" hint={commission ? 'For referral commissions: price × percentage.' : 'Item · Qty · Total — your usual template.'}>
                {(i, d) => (
                  <Select id={i} aria-describedby={d} value={f.layout} onChange={(e) => setF({ ...f, layout: e.target.value as Layout })}>
                    <option value="standard">Standard — items with a price</option><option value="commission">Commission — price × percentage</option>
                  </Select>
                )}
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Items" subtitle={`Up to ${MAX_ROWS} lines fit neatly on one page.`} />
            <div className="space-y-3 p-4 sm:p-5">
              {rows.map((r, idx) => (
                <div key={r.key} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <Field label={`Item ${idx + 1}`} className="sm:col-span-12">{(i) => <Input id={i} list="item-presets" value={r.description} onChange={(e) => setRow(r.key, { description: e.target.value })} placeholder="Website Development" />}</Field>
                    {commission ? (
                      <>
                        <Field label="Actual price (₹)" className="sm:col-span-5">{(i) => <Input id={i} inputMode="decimal" value={r.base} onChange={(e) => setRow(r.key, { base: e.target.value })} placeholder="5698" />}</Field>
                        <Field label="Percentage %" className="sm:col-span-3">{(i) => <Input id={i} inputMode="decimal" value={r.percent} onChange={(e) => setRow(r.key, { percent: e.target.value })} placeholder="20" />}</Field>
                      </>
                    ) : (
                      <>
                        <Field label="Qty" className="sm:col-span-3">{(i) => <Input id={i} inputMode="decimal" value={r.qty} onChange={(e) => setRow(r.key, { qty: e.target.value })} />}</Field>
                        <Field label="Price each (₹)" className="sm:col-span-5">{(i) => <Input id={i} inputMode="decimal" value={r.price} onChange={(e) => setRow(r.key, { price: e.target.value })} placeholder="4499" />}</Field>
                      </>
                    )}
                    <div className="flex items-end justify-between gap-2 sm:col-span-4">
                      <p className="pb-2 text-sm"><span className="text-slate-500">Line total </span><strong className="tabular-nums">{inr(lineAmount(f.layout, lines[idx]!))}</strong></p>
                      {rows.length > 1 && <Button variant="ghost" size="sm" aria-label={`Remove item ${idx + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 className="size-4" /></Button>}
                    </div>
                  </div>
                </div>
              ))}
              <datalist id="item-presets">{ITEM_PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
              <Button variant="secondary" size="sm" disabled={rows.length >= MAX_ROWS} onClick={() => setRows((rs) => [...rs, blankRow()])}><Plus className="size-4" /> Add another item</Button>
              <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <Field label="Discount (₹, optional)">{(i) => <Input id={i} inputMode="decimal" value={f.discount} onChange={set('discount')} />}</Field>
                <div className="flex items-end pb-2"><Checkbox label="Round the total to whole rupees" checked={f.round} onChange={(e) => setF({ ...f, round: e.target.checked })} /></div>
              </div>
              <p className="text-right text-lg font-semibold text-navy-950">Total <span className="tabular-nums">{inr(totals.total)}</span></p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Note on the invoice" subtitle="One bullet per line. Leave empty for no note." />
            <div className="space-y-3 p-4 sm:p-5">
              <Textarea aria-label="Invoice notes" rows={4} value={f.notes} onChange={set('notes')} />
              <div className="flex flex-wrap gap-2">
                {NOTE_PRESETS.map((n) => (
                  <button key={n} type="button" onClick={() => setF((x) => ({ ...x, notes: x.notes.split('\n').includes(n) ? x.notes : (x.notes ? x.notes + '\n' : '') + n }))}
                    className="rounded-full bg-white px-3 py-1.5 text-xs text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50">+ {n.length > 48 ? n.slice(0, 46) + '…' : n}</button>
                ))}
              </div>
            </div>
          </Card>

          <div className="sticky bottom-20 z-10 flex justify-end gap-2 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
            <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" variant="dark" loading={save.isPending}>{id ? 'Save changes' : 'Save as draft'}</Button>
          </div>
        </form>

        <aside className="hidden xl:block" aria-label="Live preview">
          <div className="sticky top-24">
            <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Live preview</p>
            {profile.data ? (
              <div className="overflow-hidden rounded-xl shadow-lg ring-1 ring-slate-200" style={{ width: 420, height: 594 }}>
                <div style={{ transform: 'scale(0.5292)', transformOrigin: 'top left', width: '210mm' }}>
                  <InvoiceDocument invoice={previewInvoice} items={previewItems} profile={profile.data} />
                </div>
              </div>
            ) : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">Add your business details on the Invoices page to see the preview.</p>}
          </div>
        </aside>
      </div>
    </div>
  )
}
