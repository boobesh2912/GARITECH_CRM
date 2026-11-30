import { Globe, Mail, MapPin, Phone } from 'lucide-react'
import { LogoMark } from '@/components/brand/LogoMark'
import type { BusinessProfile, Invoice, InvoiceItem } from './api'
import { docDate, inr } from './money'
import './invoice.css'

interface Props { invoice: Invoice; items: InvoiceItem[]; profile: BusinessProfile }

/** The printable invoice. Pure presentation — all numbers come from the server-computed invoice. */
export function InvoiceDocument({ invoice: inv, items, profile }: Props) {
  const commission = inv.layout === 'commission'
  const showRate = !commission && items.some((i) => i.qty !== 1)
  const notes = (inv.notes ?? '').split('\n').map((l) => l.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean)
  const dense = items.length > 10 ? 'inv-denser' : items.length > 6 ? 'inv-dense' : ''
  const paid = inv.status === 'sent' && inv.total_paise > 0 && inv.paid_paise >= inv.total_paise
  const colSpan = commission ? 4 : showRate ? 4 : 3
  const labelCols = colSpan - 1

  return (
    <div className={`inv-sheet ${dense}`}>
      <header className="inv-head">
        <h1 className="inv-title">Invoice</h1>
        <div className="inv-headdate">{docDate(inv.issue_date)}</div>
        <ul className="inv-contact">
          {profile.phone && <li>{profile.phone}<Phone aria-hidden /></li>}
          {profile.email && <li>{profile.email}<Mail aria-hidden /></li>}
          {profile.website && <li>{profile.website}<Globe aria-hidden /></li>}
          {profile.city && <li>{profile.city}<MapPin aria-hidden /></li>}
        </ul>
      </header>

      <div className="inv-frame">
        <div className="inv-strip">
          <span>{inv.due_date ? `Due ${docDate(inv.due_date)}` : ''}</span>
          {paid && <span className="inv-paid">Paid</span>}
          <span>{profile.show_invoice_number ? `No. ${inv.number}` : ''}</span>
        </div>
        <div className="inv-body">
          <div className="inv-meta">
            <div>
              <div className="inv-label">Issue date:</div>
              <div className="inv-val">{docDate(inv.issue_date)}</div>
            </div>
            <div className="r">
              <div className="inv-label">Invoice to:</div>
              <div className="inv-val">
                {inv.bill_to_name}
                {inv.bill_to_subtitle && <><br />{inv.bill_to_subtitle}</>}
                {inv.bill_to_address && <><br />{inv.bill_to_address}</>}
                {inv.bill_to_phone && <><br />{inv.bill_to_phone}</>}
                {inv.bill_to_email && <><br />{inv.bill_to_email}</>}
              </div>
            </div>
          </div>

          <table className="inv-table">
            <colgroup>
              {commission ? <><col style={{ width: '40%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /></>
                : showRate ? <><col style={{ width: '46%' }} /><col style={{ width: '12%' }} /><col style={{ width: '20%' }} /><col style={{ width: '22%' }} /></>
                : <><col style={{ width: '64.5%' }} /><col style={{ width: '18%' }} /><col style={{ width: '17.5%' }} /></>}
            </colgroup>
            <thead>
              <tr>
                <th>Item</th>
                {commission ? <><th className="c">Actual Website Price</th><th className="c">Percentage For Commission</th></>
                  : <><th className="c">Qty</th>{showRate && <th className="c">Rate</th>}</>}
                <th className="c">Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="item">{i.description}</td>
                  {commission ? <><td className="c">{inr(i.base_paise)}</td><td className="c">{i.percent}%</td></>
                    : <><td className="c">{i.qty}</td>{showRate && <td className="c">{inr(i.unit_price_paise)}</td>}</>}
                  <td className="c">{inr(i.amount_paise)}</td>
                </tr>
              ))}
              {inv.discount_paise > 0 && (
                <>
                  <tr className="inv-sumrow"><td colSpan={labelCols} style={{ textAlign: 'right' }}>Subtotal</td><td className="c">{inr(inv.subtotal_paise)}</td></tr>
                  <tr className="inv-sumrow"><td colSpan={labelCols} style={{ textAlign: 'right' }}>Discount</td><td className="c">−{inr(inv.discount_paise)}</td></tr>
                </>
              )}
              <tr className="inv-totalrow">
                <td colSpan={labelCols} style={{ textAlign: 'right', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', fontSize: '3.2mm' }}>{inv.discount_paise > 0 ? 'Total' : ''}</td>
                <td className="t">{inr(inv.total_paise)}</td>
              </tr>
            </tbody>
          </table>

          {notes.length > 0 && (
            <div className="inv-notes">
              <div className="inv-label">Note:</div>
              <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </div>
          )}
          {profile.payment_details && <div className="inv-pay"><div className="inv-label" style={{ marginBottom: '1.2mm' }}>Payment details:</div>{profile.payment_details}</div>}

          <div className="inv-bottom">
            <div className="inv-company">
              <div className="h">Company details</div>
              <div>{profile.display_name}</div>
              {profile.phone && <div>{profile.phone}</div>}
              {profile.website && <div>{profile.website}</div>}
              {profile.email && <div>{profile.email}</div>}
              {profile.address && <div>{profile.address}</div>}
              <div className="inv-thanks">{profile.thank_you}</div>
            </div>
            <LogoMark className="inv-logo" title={profile.display_name} />
          </div>
        </div>
      </div>
      <div className="inv-foot" />
      {inv.status === 'void' && <div className="inv-void"><span>VOID</span></div>}
    </div>
  )
}
