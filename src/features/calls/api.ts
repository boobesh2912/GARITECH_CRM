import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'

export interface LogCallInput {
  leadId: string
  outcomeKey: string
  calledAt?: string | null
  durationSeconds?: number | null
  notes?: string
  nextAction?: string
  rejectionReasonId?: string | null
  newStage?: string | null
  followUpAt?: string | null
  followUpNote?: string
  clientRef: string
}

export function useLogCall() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (i: LogCallInput) =>
      unwrap(await supabase.rpc('log_call', {
        p_lead_id: i.leadId,
        p_outcome_key: i.outcomeKey,
        p_called_at: i.calledAt ?? null,
        p_duration_seconds: i.durationSeconds ?? null,
        p_notes: i.notes || null,
        p_next_action: i.nextAction || null,
        p_rejection_reason_id: i.rejectionReasonId || null,
        p_new_stage: i.newStage || null,
        p_follow_up_at: i.followUpAt || null,
        p_follow_up_note: i.followUpNote || null,
        p_client_ref: i.clientRef,
      })) as string,
    onSuccess: (_id, i) => {
      void qc.invalidateQueries({ queryKey: ['lead', i.leadId] })
      void qc.invalidateQueries({ queryKey: ['leads'] })
      void qc.invalidateQueries({ queryKey: ['follow_ups'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export interface BatchCall { lead_id: string; outcome_key: string; called_at?: string; notes?: string; client_ref: string }

/** Log several calls in one go (optionally on behalf of a teammate). */
export function useLogCallsBatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { callerId: string | null; calls: BatchCall[] }) =>
      unwrap(await supabase.rpc('log_calls_batch', { p_caller: a.callerId, p_calls: a.calls })) as { inserted: number; skipped: number },
    onSuccess: () => {
      for (const k of ['leads', 'lead', 'calls', 'follow_ups', 'dashboard', 'engage', 'queue']) void qc.invalidateQueries({ queryKey: [k] })
    },
  })
}

export interface LastCall { lead_id: string; caller_id: string; called_at: string; outcome_key: string }

/** Latest call on each of the given leads (who called, when, what happened). */
export function useLastCalls(leadIds: string[]) {
  const key = [...leadIds].sort().join(',')
  return useQuery({
    queryKey: ['calls', 'last', key], enabled: leadIds.length > 0,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('call_activities').select('lead_id, caller_id, called_at, outcome_key')
        .in('lead_id', leadIds).order('called_at', { ascending: false }).limit(leadIds.length * 5)) as LastCall[]
      const m = new Map<string, LastCall>()
      for (const r of rows) if (!m.has(r.lead_id)) m.set(r.lead_id, r)
      return m
    },
  })
}
