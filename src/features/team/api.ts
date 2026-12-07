import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export interface InboxRow {
  call_id: string; lead_id: string; business_name: string; phone: string | null; caller_id: string; caller_name: string
  called_at: string; outcome_key: string; outcome_label: string; notes: string | null; next_action: string | null
  urgency: number; waiting_hours: number; done_at: string | null; done_by_name: string | null; done_note: string | null
}
export interface TeamDayRow {
  profile_id: string; full_name: string; day: string; calls: number; connected: number; interested: number
  first_call: string | null; last_call: string | null; first_check_in: string | null; last_check_out: string | null; minutes_in: number
}

export function useActionInbox(status: 'open' | 'done') {
  return useQuery({
    queryKey: ['inbox', status],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('action_inbox', { p_status: status, p_limit: 300 })
      if (error) throw error
      return (data ?? []) as InboxRow[]
    },
  })
}

export function useOpenInboxCount(enabled: boolean) {
  return useQuery({
    queryKey: ['inbox', 'count'],
    enabled,
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('action_inbox', { p_status: 'open', p_limit: 500 })
      if (error) throw error
      return (data ?? []).length
    },
  })
}

export function useMarkActioned() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { callId: string; note?: string; reopen?: boolean }) => {
      const res = a.reopen
        ? await supabase.rpc('reopen_call_action', { p_call_id: a.callId })
        : await supabase.rpc('mark_call_actioned', { p_call_id: a.callId, p_note: a.note ?? null })
      if (res.error) throw res.error
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['inbox'] }) },
  })
}

export function useTeamSummary(from: Date, to: Date, caller: string) {
  return useQuery({
    queryKey: ['team-summary', from.toISOString(), to.toISOString(), caller],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('team_call_summary', { p_from: from.toISOString(), p_to: to.toISOString(), p_caller: caller || null })
      if (error) throw error
      return (data ?? []) as TeamDayRow[]
    },
  })
}
