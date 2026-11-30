import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { Layout } from './money'

export interface BusinessProfile {
  display_name: string; phone: string | null; email: string | null; website: string | null; city: string | null; address: string | null
  payment_details: string | null; invoice_prefix: string; show_invoice_number: boolean; thank_you: string; default_notes: string | null
}
export interface Invoice {
  id: string; number: string; status: 'draft' | 'sent' | 'void'; layout: Layout; issue_date: string; due_date: string | null; sent_at: string | null
  bill_to_name: string; bill_to_subtitle: string | null; bill_to_address: string | null; bill_to_email: string | null; bill_to_phone: string | null
  lead_id: string | null; discount_paise: number; round_total: boolean; subtotal_paise: number; total_paise: number; paid_paise: number
  notes: string | null; void_reason: string | null; created_at: string
}
export interface InvoiceItem { id: string; position: number; description: string; qty: number; unit_price_paise: number; base_paise: number | null; percent: number | null; amount_paise: number }
export interface InvoicePayment { id: string; amount_paise: number; paid_on: string; method: string; reference: string | null; note: string | null; voided_at: string | null; void_reason: string | null; created_at: string }
export interface InvoiceSummary { billed_paise: number; collected_paise: number; outstanding_paise: number; overdue_paise: number; overdue_count: number; draft_count: number; paid_count: number }

const num = (v: unknown) => Number(v ?? 0)
const fixInvoice = (r: Invoice): Invoice => ({ ...r, discount_paise: num(r.discount_paise), subtotal_paise: num(r.subtotal_paise), total_paise: num(r.total_paise), paid_paise: num(r.paid_paise) })

export function useBusinessProfile(enabled = true) {
  return useQuery({
    queryKey: ['business_profile'], enabled,
    queryFn: async () => unwrap(await supabase.from('business_profile').select('*').maybeSingle()) as BusinessProfile | null,
  })
}

export function useInvoices() {
  return useQuery({
    queryKey: ['invoices', 'list'],
    queryFn: async () => (unwrap(await supabase.from('invoices').select('*').order('issue_date', { ascending: false }).order('created_at', { ascending: false }).limit(500)) as Invoice[]).map(fixInvoice),
  })
}

export function useInvoiceSummary() {
  return useQuery({ queryKey: ['invoices', 'summary'], queryFn: async () => unwrap(await supabase.rpc('invoice_summary')) as InvoiceSummary })
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: ['invoices', 'one', id], enabled: Boolean(id),
    queryFn: async () => {
      const [inv, items, pays] = await Promise.all([
        supabase.from('invoices').select('*').eq('id', id!).maybeSingle(),
        supabase.from('invoice_items').select('*').eq('invoice_id', id!).order('position'),
        supabase.from('invoice_payments').select('*').eq('invoice_id', id!).order('paid_on'),
      ])
      const invoice = unwrap(inv) as Invoice | null
      return {
        invoice: invoice ? fixInvoice(invoice) : null,
        items: (unwrap(items) as InvoiceItem[]).map((i) => ({ ...i, qty: num(i.qty), unit_price_paise: num(i.unit_price_paise), base_paise: i.base_paise == null ? null : num(i.base_paise), percent: i.percent == null ? null : num(i.percent), amount_paise: num(i.amount_paise) })),
        payments: (unwrap(pays) as InvoicePayment[]).map((p) => ({ ...p, amount_paise: num(p.amount_paise) })),
      }
    },
  })
}

function useRefresh() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: ['invoices'] }) }
}

export interface InvoiceDraft {
  bill_to_name: string; bill_to_subtitle: string; bill_to_address: string; bill_to_email: string; bill_to_phone: string
  issue_date: string; due_date: string; layout: Layout; discount_paise: number; round_total: boolean; notes: string; lead_id: string | null
  items: Array<{ description: string; qty: number; unit_price_paise: number; base_paise: number | null; percent: number | null }>
}

export function useSaveInvoice() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (a: { id: string | null; draft: InvoiceDraft }) => unwrap(await supabase.rpc('save_invoice', { p_id: a.id, p_data: a.draft })) as string,
    onSuccess: refresh,
  })
}
export function useMarkSent() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: async (id: string) => unwrap(await supabase.rpc('mark_invoice_sent', { p_id: id })), onSuccess: refresh })
}
export function useVoidInvoice() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: async (a: { id: string; reason: string }) => unwrap(await supabase.rpc('void_invoice', { p_id: a.id, p_reason: a.reason })), onSuccess: refresh })
}
export function useRecordPayment() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (a: { invoiceId: string; amountPaise: number; paidOn: string; method: string; reference?: string; note?: string }) =>
      unwrap(await supabase.rpc('record_invoice_payment', { p_invoice_id: a.invoiceId, p_amount_paise: a.amountPaise, p_paid_on: a.paidOn, p_method: a.method, p_reference: a.reference || null, p_note: a.note || null })),
    onSuccess: refresh,
  })
}
export function useVoidPayment() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: async (a: { id: string; reason: string }) => unwrap(await supabase.rpc('void_invoice_payment', { p_payment_id: a.id, p_reason: a.reason })), onSuccess: refresh })
}
export function useSaveBusinessProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: BusinessProfile) => unwrap(await supabase.rpc('save_business_profile', {
      p_display_name: p.display_name, p_phone: p.phone, p_email: p.email, p_website: p.website, p_city: p.city, p_address: p.address,
      p_payment_details: p.payment_details, p_invoice_prefix: p.invoice_prefix, p_show_invoice_number: p.show_invoice_number, p_thank_you: p.thank_you, p_default_notes: p.default_notes,
    })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business_profile'] }),
  })
}
