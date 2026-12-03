import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Info } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import { useBusinessProfile, useInvoice } from './api'
import { InvoiceDocument } from './InvoiceDocument'

const SHEET_PX = 793.7 // 210mm at 96dpi

/** Print-ready invoice. "Download PDF" opens the browser's print dialog → choose "Save as PDF". */
export function PrintPage() {
  const { id } = useParams()
  const q = useInvoice(id)
  const profile = useBusinessProfile()
  const wrap = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  const ready = Boolean(q.data?.invoice) && !profile.isLoading
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const fit = () => setScale(Math.min(1, (el.clientWidth - 24) / SHEET_PX))
    fit()
    const ro = new ResizeObserver(fit); ro.observe(el)
    return () => ro.disconnect()
  }, [q.isLoading, ready])

  useEffect(() => {
    const inv = q.data?.invoice
    if (inv) document.title = `${inv.number} — ${inv.bill_to_name}`      // becomes the suggested PDF file name
    return () => { document.title = 'Gari Tech HQ' }
  }, [q.data?.invoice])

  if (q.isLoading || profile.isLoading) return <PageLoader />
  if (q.error) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
  const inv = q.data?.invoice
  if (!inv || !profile.data) return <ErrorState message={!inv ? 'Invoice not found.' : 'Add your business details first (Invoices → Business details).'} />

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-slate-300 bg-white/95 px-4 py-3 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <Link to={`/invoices/${inv.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-navy-800 hover:underline"><ArrowLeft className="size-4" /> Back to invoice</Link>
          <Button variant="dark" onClick={() => window.print()}><Download className="size-4" /> Download PDF</Button>
        </div>
        <p className="mx-auto mt-2 flex max-w-3xl items-start gap-1.5 text-xs text-slate-600"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          In the window that opens, set <strong>Destination → Save as PDF</strong>, leave margins on “None”, and tick <strong>Background graphics</strong> if the navy bars look white. Then Save.</p>
      </div>
      <div ref={wrap} className="invoice-stage mx-auto w-full max-w-[860px] p-3 print:max-w-none print:p-0">
        <div style={{ width: `${SHEET_PX * scale}px`, height: `${1122.5 * scale}px` }} className="mx-auto overflow-hidden print:!h-auto print:!w-auto print:overflow-visible">
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }} className="invoice-scale shadow-xl print:!transform-none print:shadow-none">
            <InvoiceDocument invoice={inv} items={q.data!.items} profile={profile.data} />
          </div>
        </div>
      </div>
    </div>
  )
}
