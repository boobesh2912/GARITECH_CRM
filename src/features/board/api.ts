import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { Announcement } from '@/types/db'

export function useAnnouncements() {
  return useQuery({
    queryKey: ['announcements'],
    refetchInterval: 120_000,
    queryFn: async () => unwrap(await supabase.from('announcements').select('*').is('archived_at', null)
      .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(20)) as Announcement[],
  })
}

export function usePostAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { kind: Announcement['kind']; title: string; body?: string; url?: string; startsAt?: string | null; audience?: string[] | null; pinned?: boolean }) =>
      unwrap(await supabase.rpc('post_announcement', {
        p_kind: a.kind, p_title: a.title, p_body: a.body || null, p_url: a.url || null,
        p_starts_at: a.startsAt || null, p_audience: a.audience?.length ? a.audience : null, p_pinned: a.pinned ?? false,
      })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['announcements'] }),
  })
}

export function useArchiveAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('archive_announcement', { p_id: id })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['announcements'] }),
  })
}
