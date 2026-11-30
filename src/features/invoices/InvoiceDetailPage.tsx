import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ban, Copy, Download, Mail, MessageCircle, Pencil, Send, Wallet } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { celebrate } from '@/lib/celebrate'
import { todayYmd, ymdToString } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, rupeesToPaise } from '@/lib/format'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardHeader, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { useBusinessProfile, useInvoice, useMarkSent, useRecordPayment, useVoidInvoice, useVoidPayment } from './api'
import { InvoiceDocument } from './InvoiceDocument'
import { inr, invoiceState } from './money'
import { InvoiceStateBadge } from './ui'

const METHODS: Array<[string, string]> = [['upi', 'UPI'], ['bank', 'Bank transfer'], ['cash', 'Cash'], ['card', 'Card'], ['other', 'Other']]

export function InvoiceDetailPage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const q = useInvoice(id)
  const profile = useBusinessProfile()
  const markSent = useMarkSent()
  const recordPay = useRecordPayment()
  const voidPay = useVoidPayment()
  const voidInv = useVoidInvoice()
  const [payOpen, setPayOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)
  const [voidPayId, setVoidPayId] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(ymdToString(todayYmd()))
  const [method, setMethod] = useState('upi')
  const [reference, setReference] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (q.isLoading) return <PageLoader />
  if (q.error) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
  const inv = q.data?.invoice
  if (!inv) return <ErrorState message="Invoice not found." />
  const { items, payments } = q.data!
  const live = payments.filter((p) => !p.voided_at)
  const due = Math.max(inv.total_paise - inv.paid_paise, 0)
  const state = invoiceState(inv, ymdToString(todayYmd()))
  const canEdit = inv.status !== 'void' && live.length === 0
  const firstName = inv.bill_to_name.split(' ')[0]
  const message = `Hi ${firstName}, here is your invoice ${inv.number} from ${profile.data?.display_name ?? 'Gari Tech'} for ${inr(inv.total_paise)}${inv.due_date ? `, due ${formatDate(inv.due_date)}` : ''}. ${profile.data?.payment_details ? `\n\nPayment details:\n${profile.data.payment_details}\n` : ''}\nThank you!`
  const wa = `https://wa.me/${(inv.bill_to_phone ?? '').replace(/\D/g, '').replace(/^0/, '91').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(message)}`
  const mail = `mailto:${inv.bill_to_email ?? ''}?subject=${encodeURIComponent(`Invoice ${inv.number} — ${profile.data?.display_name ?? 'Gari Tech'}`)}&body=${encodeURIComponent(message + '\n\n(PDF attached)')}`

  async function run(fn: () => Promise<unknown>, ok: string, close?: () => void) {
    try { await fn(); toast.success(ok); close?.(); setError(null) } catch (e) { setError(errorMessage(e)); if (!close) toast.error(errorMessage(e)) }
  }

  async function submitPayment() {
    const paise = rupeesToPaise(amount)
    if (!paise || Number.isNaN(paise) || paise <= 0) return setError('Enter the amount received in rupees.')
    await run(() => recordPay.mutateAsync({ invoiceId: inv!.id, amountPaise: paise, paidOn, method, reference }), paise >= due ? 'Paid in full 🎉' : 'Payment recorded', () => { setPayOpen(false); setAmount(''); setReference(''); if (paise >= due) celebrate(60) })
  }

  return (
    <div>
      <PageHeader back={{ to: '/invoices', label: 'Invoices' }} title={<span className="flex flex-wrap items-center gap-3">{inv.number} <InvoiceStateBadge state={state} /></span>}
        subtitle={`${inv.bill_to_name}${inv.bill_to_subtitle ? ` · ${inv.bill_to_subtitle}` : ''} · ${inr(inv.total_paise)}`}
        actions={<>
          <ButtonLink to={`/invoices/${inv.id}/print`} variant="dark"><Download className="size-4" /> Download PDF</ButtonLink>
          {canEdit && can('invoices.manage') && <ButtonLink to={`/invoices/${inv.id}/edit`} variant="secondary"><Pencil className="size-4" /> Edit</ButtonLink>}
        </>} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 min-w-0 space-y-5 lg:order-1">
          <Card>
            <CardHeader title="Next steps" />
            <div className="space-y-3 p-4">
              {inv.status === 'draft' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-200">
                  <p className="text-sm text-navy-950"><strong>This is a draft.</strong> Download the PDF, send it to the client, then mark it as sent so payments can be recorded.</p>
                  <Button variant="dark" loading={markSent.isPending} onClick={() => void run(() => markSent.mutateAsync(inv.id), 'Marked as sent')}><Send className="size-4" /> Mark as sent</Button>
                </div>
              )}
              {inv.status === 'sent' && due > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200">
                  <p className="text-sm text-navy-950"><strong>{inr(due)}</strong> still to collect{inv.due_date ? <> · due {formatDate(inv.due_date)}</> : null}.</p>
                  <Button variant="dark" onClick={() => { setAmount(String(due / 100)); setError(null); setPayOpen(true) }}><Wallet className="size-4" /> Record payment</Button>
                </div>
              )}
              {state === 'paid' && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200">Paid in full. Nothing more to do 🎉</p>}
              {inv.status === 'void' && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">Void{inv.void_reason ? ` — ${inv.void_reason}` : ''}.</p>}
              <div className="flex flex-wrap gap-2">
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50"><MessageCircle className="size-4" /> WhatsApp message</a>
                <a href={mail} className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50"><Mail className="size-4" /> Email</a>
                <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(message).then(() => toast.success('Message copied'))}><Copy className="size-4" /> Copy message</Button>
              </div>
              <p className="text-xs text-slate-500">WhatsApp and email open with the message ready — remember to attach the PDF you downloaded.</p>
              {inv.lead_id && <p className="text-xs text-slate-500">Linked to <Link className="text-navy-700 underline" to={`/leads/${inv.lead_id}`}>this lead</Link>.</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Payments" subtitle={`${inr(inv.paid_paise)} received of ${inr(inv.total_paise)}`} />
            {!payments.length ? <p className="px-4 py-5 text-sm text-slate-500">No payments yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span className={p.voided_at ? 'text-slate-400 line-through' : ''}>
                      <strong className="tabular-nums">{inr(p.amount_paise)}</strong> · {METHODS.find((m) => m[0] === p.method)?.[1]} · {formatDate(p.paid_on)}{p.reference ? ` · ${p.reference}` : ''}
                      {p.voided_at && <span className="ml-2 no-underline"><Badge tone="neutral">Voided — {p.void_reason}</Badge></span>}
                    </span>
                    {!p.voided_at && can('invoices.manage') && <Button size="sm" variant="ghost" onClick={() => { setReason(''); setError(null); setVoidPayId(p.id) }}>Void</Button>}
                  </li>
                ))}
              </ul>
            )}
            {inv.status !== 'void' && inv.paid_paise === 0 && can('invoices.manage') && (
              <div className="border-t border-slate-100 px-4 py-3"><Button variant="ghost" size="sm" onClick={() => { setReason(''); setError(null); setVoidOpen(true) }}><Ban className="size-4" /> Void this invoice</Button></div>
            )}
          </Card>
        </div>

        <div className="order-1 min-w-0 lg:order-2">
          <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Preview</p>
          {profile.data ? (
            <Link to={`/invoices/${inv.id}/print`} className="block overflow-hidden rounded-xl shadow-lg ring-1 ring-slate-200 hover:ring-navy-300" aria-label="Open printable invoice"
              style={{ width: '100%', maxWidth: 380, aspectRatio: '210 / 297' }}>
              <div style={{ transform: 'scale(var(--prev, 0.479))', transformOrigin: 'top left', width: '210mm', ['--prev' as string]: 0.479 }}>
                <InvoiceDocument invoice={inv} items={items} profile={profile.data} />
              </div>
            </Link>
          ) : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">Add your business details on the Invoices page to see the preview.</p>}
        </div>
      </div>

      <Dialog open={payOpen} onClose={() => setPayOpen(false)} size="sm" title="Record payment" description={`${inv.number} · still due ${inr(due)}`}
        footer={<><Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button><Button variant="dark" loading={recordPay.isPending} onClick={() => void submitPayment()}>Save payment</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="Amount received (₹)" required hint="Part payments are fine — the invoice stays open until it’s fully paid.">{(i, d) => <Input id={i} aria-describedby={d} autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date received">{(i) => <Input id={i} type="date" max={ymdToString(todayYmd())} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}</Field>
            <Field label="Method">{(i) => <Select id={i} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</Select>}</Field>
          </div>
          <Field label="Reference (optional)" hint="UPI / bank transaction ID.">{(i, d) => <Input id={i} aria-describedby={d} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
        </div>
      </Dialog>

      <Dialog open={Boolean(voidPayId)} onClose={() => setVoidPayId(null)} size="sm" title="Void this payment?" description="Use this if it was entered by mistake. It stays visible, struck through, with your reason."
        footer={<><Button variant="secondary" onClick={() => setVoidPayId(null)}>Back</Button><Button variant="danger" loading={voidPay.isPending} onClick={() => void run(() => voidPay.mutateAsync({ id: voidPayId!, reason }), 'Payment voided', () => setVoidPayId(null))}>Void payment</Button></>}>
        <div className="space-y-4"><FormError message={error} /><Field label="Reason" required>{(i) => <Textarea id={i} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field></div>
      </Dialog>

      <Dialog open={voidOpen} onClose={() => setVoidOpen(false)} size="sm" title="Void this invoice?" description="The number is kept (never reused) and the invoice is stamped VOID. This can’t be undone."
        footer={<><Button variant="secondary" onClick={() => setVoidOpen(false)}>Back</Button><Button variant="danger" loading={voidInv.isPending} onClick={() => void run(() => voidInv.mutateAsync({ id: inv.id, reason }), 'Invoice voided', () => setVoidOpen(false))}>Void invoice</Button></>}>
        <div className="space-y-4"><FormError message={error} /><Field label="Reason" required>{(i) => <Textarea id={i} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Client cancelled / wrong amount" />}</Field></div>
      </Dialog>
    </div>
  )
}
