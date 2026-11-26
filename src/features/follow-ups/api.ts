import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { FollowUp } from '@/types/db'

export type FollowUpView = 'overdue' | 'today' | 'upcoming' | 'closed'

export function useFollowUps(view: FollowUpView, owner: 'me' | 'all' | string, userId: string, today: { start: string; end: string }) {
  return useQuery({
    queryKey: ['follow_ups', view, owner, today.start],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('follow_ups')
        .select('*, lead:leads(id, business_name, phone, contact_person, stage_key, city)', { count: 'exact' })
      if (owner === 'me') q = q.eq('owner_id', userId)
      else if (owner !== 'all') q = q.eq('owner_id', owner)
      const now = new Date().toISOString()
      if (view === 'overdue') q = q.eq('status', 'pending').lt('due_at', now).order('due_at')
      if (view === 'today') q = q.eq('status', 'pending').gte('due_at', now).lt('due_at', today.end).order('due_at')
      if (view === 'upcoming') q = q.eq('status', 'pending').gte('due_at', today.end).order('due_at')
      if (view === 'closed') q = q.neq('status', 'pending').order('completed_at', { ascending: false })
      const res = await q.limit(200)
      if (res.error) throw res.error
      return { rows: (res.data ?? []) as FollowUp[], total: res.count ?? 0 }
    },
  })
}

export function useFollowUpCounts(owner: 'me' | 'all' | string, userId: string, today: { end: string }) {
  return useQuery({
    queryKey: ['follow_ups', 'counts', owner, today.end],
    queryFn: async () => {
      const base = () => {
        let q = supabase.from('follow_ups').select('id', { count: 'exact', head: true }).eq('status', 'pending')
        if (owner === 'me') q = q.eq('owner_id', userId)
        else if (owner !== 'all') q = q.eq('owner_id', owner)
        return q
      }
      const now = new Date().toISOString()
      const [o, t, u] = await Promise.all([
        base().lt('due_at', now),
        base().gte('due_at', now).lt('due_at', today.end),
        base().gte('due_at', today.end),
      ])
      if (o.error || t.error || u.error) throw o.error ?? t.error ?? u.error
      return { overdue: o.count ?? 0, today: t.count ?? 0, upcoming: u.count ?? 0 }
    },
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['follow_ups'] })
    void qc.invalidateQueries({ queryKey: ['lead'] })
    void qc.invalidateQueries({ queryKey: ['leads'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export function useCreateFollowUp() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { leadId: string; ownerId: string; createdBy: string; dueAt: string; note?: string }) =>
      unwrap(await supabase.from('follow_ups').insert({
        lead_id: a.leadId, owner_id: a.ownerId, created_by: a.createdBy, due_at: a.dueAt, note: a.note || null,
      }).select('id').single()),
    onSuccess: invalidate,
  })
}

export function useFollowUpAction() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { id: string; action: 'complete' | 'cancel' | 'reschedule'; note?: string; dueAt?: string }) => {
      if (a.action === 'complete') return unwrap(await supabase.rpc('complete_follow_up', { p_id: a.id, p_outcome_note: a.note || null }))
      if (a.action === 'cancel') return unwrap(await supabase.rpc('cancel_follow_up', { p_id: a.id, p_reason: a.note || null }))
      return unwrap(await supabase.rpc('reschedule_follow_up', { p_id: a.id, p_due_at: a.dueAt!, p_note: a.note || null }))
    },
    onSuccess: invalidate,
  })
}
