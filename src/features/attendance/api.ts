import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { AttendanceRow, AttendanceSession } from '@/types/db'

/** The current user's open session (null when checked out). Persisted in the database, so it survives closing the tab. */
export function useMySession(userId: string) {
  return useQuery({
    queryKey: ['attendance', 'open', userId],
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('attendance_sessions').select('*').eq('profile_id', userId).is('checked_out_at', null).limit(1)) as AttendanceSession[]
      return rows[0] ?? null
    },
  })
}

export function useMySessions(userId: string, fromIso: string) {
  return useQuery({
    queryKey: ['attendance', 'mine', userId, fromIso],
    queryFn: async () => unwrap(await supabase.from('attendance_sessions').select('*').eq('profile_id', userId)
      .gte('checked_in_at', fromIso).order('checked_in_at', { ascending: false }).limit(200)) as AttendanceSession[],
  })
}

export function useAttendanceSummary(from: Date, to: Date, enabled: boolean) {
  return useQuery({
    queryKey: ['attendance', 'summary', from.toISOString(), to.toISOString()],
    enabled,
    refetchInterval: 120_000,
    queryFn: async () => (unwrap(await supabase.rpc('attendance_summary', { p_from: from.toISOString(), p_to: to.toISOString() })) as AttendanceRow[])
      .map((r) => ({ ...r, seconds_worked: Number(r.seconds_worked), days_present: Number(r.days_present), sessions: Number(r.sessions) })),
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['attendance'] })
}

export function useCheckIn() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: async () => unwrap(await supabase.rpc('check_in')), onSuccess: invalidate })
}
export function useCheckOut() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: async (note: string) => unwrap(await supabase.rpc('check_out', { p_note: note || null })), onSuccess: invalidate })
}
export function useForceCheckOut() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { sessionId: string; outAt?: string | null; note?: string }) =>
      unwrap(await supabase.rpc('force_check_out', { p_session_id: a.sessionId, p_out_at: a.outAt || null, p_note: a.note || null })),
    onSuccess: invalidate,
  })
}

export function formatDuration(seconds: number) {
  const m = Math.max(0, Math.round(seconds / 60))
  const h = Math.floor(m / 60)
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`
}
