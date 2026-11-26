import { useMutation, useQueryClient } from '@tanstack/react-query'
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
