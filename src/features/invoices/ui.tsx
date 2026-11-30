import { Badge, type Tone } from '@/components/ui/display'
import type { InvoiceState } from './money'

const STATE: Record<InvoiceState, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, sent: { label: 'Awaiting payment', tone: 'blue' }, partial: { label: 'Part paid', tone: 'amber' },
  paid: { label: 'Paid ✅', tone: 'green' }, overdue: { label: 'Overdue', tone: 'red' }, void: { label: 'Void', tone: 'neutral' },
}
export function InvoiceStateBadge({ state }: { state: InvoiceState }) {
  const s = STATE[state]
  return <Badge tone={s.tone}>{s.label}</Badge>
}
