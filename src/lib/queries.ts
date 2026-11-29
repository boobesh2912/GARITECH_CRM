import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { CallOutcome, LookupKind, LookupValue, PipelineStage, Profile } from '@/types/db'

/** Throws Supabase errors so React Query surfaces them. */
export function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  return res.data as T
}

const LONG = 5 * 60_000

export function useStages() {
  return useQuery({
    queryKey: ['pipeline_stages'],
    staleTime: LONG,
    queryFn: async () => unwrap(await supabase.from('pipeline_stages').select('*').order('sort_order')) as PipelineStage[],
  })
}

export function useOutcomes() {
  return useQuery({
    queryKey: ['call_outcomes'],
    staleTime: LONG,
    queryFn: async () => unwrap(await supabase.from('call_outcomes').select('*').eq('is_active', true).order('sort_order')) as CallOutcome[],
  })
}

export function useLookups(kind?: LookupKind, includeInactive = false) {
  return useQuery({
    queryKey: ['lookup_values', kind ?? 'all', includeInactive],
    staleTime: LONG,
    queryFn: async () => {
      let q = supabase.from('lookup_values').select('*').order('sort_order').order('label')
      if (kind) q = q.eq('kind', kind)
      if (!includeInactive) q = q.eq('is_active', true)
      return unwrap(await q) as LookupValue[]
    },
  })
}

export type DirectoryEntry = Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'status' | 'email' | 'designation' | 'role_id'> & {
  role: { key: string; name: string; is_founder: boolean } | null
}

/** Everyone visible to the current user (active users can see colleagues). */
export function useDirectory() {
  return useQuery({
    queryKey: ['directory'],
    staleTime: 60_000,
    queryFn: async () => {
      const rows = unwrap(await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, status, email, designation, role_id, role:roles(key, name, is_founder)')
        .order('full_name')) as unknown as DirectoryEntry[]
      return { list: rows, byId: new Map(rows.map((r) => [r.id, r])) }
    },
  })
}

export function useNameOf() {
  const { data } = useDirectory()
  return (id: string | null | undefined) => (id ? data?.byId.get(id)?.full_name ?? 'Former member' : '—')
}

export function labelOf<T extends { key?: string; id?: string; label: string }>(list: T[] | undefined, keyOrId: string | null | undefined) {
  if (!keyOrId) return '—'
  return list?.find((x) => x.key === keyOrId || x.id === keyOrId)?.label ?? '—'
}

/** Does this pipeline stage belong to the channel? Tolerates a database that hasn't had the LinkedIn update yet. */
export function stageInChannel(stage: { channels?: string[] | null }, channel: 'call' | 'linkedin') {
  return (stage.channels ?? ['call', 'linkedin']).includes(channel)
}
