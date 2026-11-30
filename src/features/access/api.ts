import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { AccessRequest, Permission, PermissionRow, UserGrant } from '@/types/db'

export function usePermissionCatalog() {
  return useQuery({
    queryKey: ['permissions'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('permissions').select('*').order('category').order('key')) as PermissionRow[],
  })
}

export function useMyAccessRequests(userId: string) {
  return useQuery({
    queryKey: ['access', 'mine', userId],
    queryFn: async () => unwrap(await supabase.from('access_requests').select('*').eq('requester_id', userId).order('created_at', { ascending: false }).limit(10)) as AccessRequest[],
  })
}

export function usePendingAccessRequests(enabled: boolean) {
  return useQuery({
    queryKey: ['access', 'pending'],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await supabase.from('access_requests').select('*').eq('status', 'pending').order('created_at')) as AccessRequest[],
  })
}

export function useUserGrants(profileId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['access', 'grants', profileId],
    enabled: Boolean(profileId) && enabled,
    queryFn: async () => unwrap(await supabase.from('user_permissions').select('*').eq('profile_id', profileId!).order('created_at', { ascending: false })) as UserGrant[],
  })
}

/** Permission keys the person's ROLE already gives (so we don't offer them again). */
export function useRolePermissionKeys(roleId: string | undefined) {
  return useQuery({
    queryKey: ['role_permissions', roleId],
    enabled: Boolean(roleId),
    queryFn: async () => (unwrap(await supabase.from('role_permissions').select('permission_key').eq('role_id', roleId!)) as Array<{ permission_key: Permission }>).map((r) => r.permission_key),
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: ['access'] }); void qc.invalidateQueries({ queryKey: ['radar'] }); void qc.invalidateQueries({ queryKey: ['notifications'] }) }
}

export function useRequestAccess() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { keys: Permission[]; reason: string }) => unwrap(await supabase.rpc('request_access', { p_keys: a.keys, p_reason: a.reason })) as string,
    onSuccess: invalidate,
  })
}
export function useWithdrawAccessRequest() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: async (id: string) => unwrap(await supabase.rpc('withdraw_access_request', { p_request_id: id })), onSuccess: invalidate })
}
export function useDecideAccessRequest() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { id: string; approve: boolean; days: number | null; note?: string; keys?: Permission[] }) =>
      unwrap(await supabase.rpc('decide_access_request', { p_request_id: a.id, p_approve: a.approve, p_duration_days: a.days, p_note: a.note || null, p_keys: a.keys ?? null })),
    onSuccess: invalidate,
  })
}
export function useGrantAccess() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (a: { profileId: string; keys: Permission[]; days: number | null; reason?: string }) =>
      unwrap(await supabase.rpc('grant_user_permission', { p_profile_id: a.profileId, p_keys: a.keys, p_duration_days: a.days, p_reason: a.reason || null })),
    onSuccess: invalidate,
  })
}
export function useRevokeAccess() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: async (a: { profileId: string; key: Permission }) => unwrap(await supabase.rpc('revoke_user_permission', { p_profile_id: a.profileId, p_key: a.key })), onSuccess: invalidate })
}

export const DURATIONS: Array<{ label: string; days: number | null }> = [
  { label: '1 day', days: 1 }, { label: '1 week', days: 7 }, { label: '1 month', days: 30 }, { label: '3 months', days: 90 }, { label: 'Until I remove it', days: null },
]
