import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { FounderRadar } from '@/types/db'

export function useFounderRadar(enabled = true) {
  return useQuery({
    queryKey: ['radar'],
    enabled,
    refetchInterval: 90_000,
    queryFn: async () => unwrap(await supabase.rpc('founder_radar')) as FounderRadar,
  })
}

/** Decisions waiting for you, as a short plain-English brief. */
export function buildBrief(r: FounderRadar): { headline: string; lines: string[] } {
  const d = r.decisions
  const lines: string[] = []
  if (d.access_requests) lines.push(`${d.access_requests} access request${d.access_requests > 1 ? 's' : ''} waiting`)
  if (d.pending_people) lines.push(`${d.pending_people} new ${d.pending_people > 1 ? 'people need' : 'person needs'} approval`)
  if (d.task_assignments) lines.push(`${d.task_assignments} task assignment${d.task_assignments > 1 ? 's' : ''} to approve`)
  if (d.awaiting_review) lines.push(`${d.awaiting_review} submission${d.awaiting_review > 1 ? 's' : ''} to review`)
  if (d.unassigned_hot_leads) lines.push(`${d.unassigned_hot_leads} hot lead${d.unassigned_hot_leads > 1 ? 's have' : ' has'} no owner`)
  if (r.hot_stale.length) lines.push(`${r.hot_stale.length} warm lead${r.hot_stale.length > 1 ? 's are' : ' is'} going cold`)
  if (d.forgotten_checkouts) lines.push(`${d.forgotten_checkouts} person forgot to check out`)
  const ending = d.internships_ending.filter((x) => x.days_left <= 14)
  if (ending.length) lines.push(`${ending.length} internship${ending.length > 1 ? 's end' : ' ends'} within 2 weeks`)
  return {
    headline: lines.length ? `${lines.length} thing${lines.length > 1 ? 's need' : ' needs'} you` : 'Inbox zero, boss. Nothing needs you right now 😌',
    lines,
  }
}
