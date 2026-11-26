import { Badge, type Tone } from '@/components/ui/display'
import type { TaskPriority, TaskStatus } from '@/types/db'
import { PRIORITY_LABEL, STATUS_LABEL } from './api'

const STATUS_TONE: Record<TaskStatus, Tone> = {
  awaiting_approval: 'amber', assignment_rejected: 'neutral', not_started: 'neutral', in_progress: 'blue',
  submitted: 'purple', revision_required: 'amber', approved: 'green', completed: 'green', blocked: 'red', cancelled: 'neutral',
}
const PRIORITY_TONE: Record<TaskPriority, Tone> = { low: 'neutral', medium: 'navy', high: 'brand', urgent: 'red' }

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
}
export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  if (priority === 'medium') return null
  return <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>
}
