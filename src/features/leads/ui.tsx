import { Badge, type Tone } from '@/components/ui/display'
import { useStages } from '@/lib/queries'
import type { InterestLevel } from '@/types/db'

const STAGE_TONES: Record<string, Tone> = {
  new: 'neutral', researching: 'neutral', ready_to_call: 'navy', attempted_contact: 'amber', connected: 'blue',
  interested: 'brand', qualified: 'purple', meeting_booked: 'purple', proposal_sent: 'blue', negotiation: 'blue',
  won: 'green', lost: 'red', nurture: 'neutral',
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
