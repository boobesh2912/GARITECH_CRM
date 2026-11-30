import { useState } from 'react'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { useBusinessProfile, useSaveBusinessProfile, type BusinessProfile } from './api'

const EMPTY: BusinessProfile = { display_name: 'Gari Tech', phone: '', email: '', website: '', city: '', address: '', payment_details: '', invoice_prefix: 'GT', show_invoice_number: true, thank_you: 'Thank You!', default_notes: '' }

/** What prints on every invoice: contact block, company details, numbering, default notes, optional payment details. */
export function BusinessProfileDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const { data } = useBusinessProfile()
  const save = useSaveBusinessProfile()
  const [f, setF] = useState<BusinessProfile>({ ...EMPTY, ...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v ?? ''])) } as BusinessProfile)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof BusinessProfile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function submit() {
    if (!f.display_name.trim()) return setError('Enter your business name.')
    if (!/^[A-Za-z0-9]{1,8}$/.test(f.invoice_prefix)) return setError('Invoice prefix: 1–8 letters or numbers, e.g. GT.')
    try { await save.mutateAsync({ ...f, invoice_prefix: f.invoice_prefix.toUpperCase() }); toast.success('Business details saved'); onClose() } catch (e) { setError(errorMessage(e)) }
  }
  return (
    <Dialog open onClose={onClose} title="Business details" description="Printed on every invoice — including old ones when you download them again."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={save.isPending} onClick={() => void submit()}>Save</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" required className="sm:col-span-2">{(id) => <Input id={id} value={f.display_name} onChange={set('display_name')} />}</Field>
          <Field label="Phone">{(id) => <Input id={id} value={f.phone ?? ''} onChange={set('phone')} />}</Field>
          <Field label="Email">{(id) => <Input id={id} type="email" value={f.email ?? ''} onChange={set('email')} />}</Field>
          <Field label="Website">{(id) => <Input id={id} value={f.website ?? ''} onChange={set('website')} />}</Field>
          <Field label="City">{(id) => <Input id={id} value={f.city ?? ''} onChange={set('city')} />}</Field>
          <Field label="Address (optional)" className="sm:col-span-2">{(id) => <Input id={id} value={f.address ?? ''} onChange={set('address')} />}</Field>
          <Field label="Invoice number prefix" hint="Numbers look like GT-2026-001.">{(id, d) => <Input id={id} aria-describedby={d} value={f.invoice_prefix} onChange={set('invoice_prefix')} />}</Field>
          <Field label="Closing line">{(id) => <Input id={id} value={f.thank_you} onChange={set('thank_you')} />}</Field>
        </div>
        <Checkbox label="Show the invoice number at the top of the invoice" checked={f.show_invoice_number} onChange={(e) => setF({ ...f, show_invoice_number: e.target.checked })} />
        <Field label="Payment details (optional)" hint="UPI ID or bank details. Printed under the notes only if you fill this in.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={3} value={f.payment_details ?? ''} onChange={set('payment_details')} />}</Field>
        <Field label="Default notes for new invoices" hint="One bullet per line.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={4} value={f.default_notes ?? ''} onChange={set('default_notes')} />}</Field>
        <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200">Gari Tech is not GST registered, so no tax is added to invoices. If that changes, tell me and we’ll add tax fields properly.</p>
      </div>
    </Dialog>
  )
}
