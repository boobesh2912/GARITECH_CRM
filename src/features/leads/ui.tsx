import { Badge, type Tone } from '@/components/ui/display'
import { useStages } from '@/lib/queries'
import type { InterestLevel } from '@/types/db'

const STAGE_TONES: Record<string, Tone> = {
  new: 'neutral', researching: 'neutral', ready_to_call: 'navy', attempted_contact: 'amber', connected: 'blue',
  interested: 'brand', qualified: 'purple', meeting_booked: 'purple', proposal_sent: 'blue', negotiation: 'blue',
  won: 'green', lost: 'red', nurture: 'neutral',
  li_found: 'neutral', li_request_sent: 'amber', li_connected: 'blue', li_messaged: 'navy', li_replied: 'brand',
}

export function StageBadge({ stageKey }: { stageKey: string }) {
  const { data: stages } = useStages()
  const label = stages?.find((s) => s.key === stageKey)?.label ?? stageKey
  return <Badge tone={STAGE_TONES[stageKey] ?? 'neutral'}>{label}</Badge>
}

const INTEREST: Record<InterestLevel, { label: string; tone: Tone }> = {
  unknown: { label: 'Interest unknown', tone: 'neutral' },
  low: { label: 'Low interest', tone: 'neutral' },
  medium: { label: 'Medium interest', tone: 'amber' },
  high: { label: 'High interest', tone: 'green' },
}
export function InterestBadge({ level }: { level: InterestLevel }) {
  if (level === 'unknown') return null
  const i = INTEREST[level]
  return <Badge tone={i.tone}>{i.label}</Badge>
}

const PRIORITY: Record<number, { label: string; tone: Tone }> = {
  1: { label: '🔥 Hot', tone: 'red' }, 2: { label: 'Warm', tone: 'amber' }, 3: { label: 'Normal', tone: 'neutral' },
}
export function CallPriorityBadge({ priority }: { priority: 1 | 2 | 3 | null }) {
  if (!priority) return null
  const p = PRIORITY[priority]!
  return <Badge tone={p.tone}>{p.label}</Badge>
}
