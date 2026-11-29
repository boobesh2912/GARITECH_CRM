import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { EmployeeDetails, EmploymentStatus, Invitation, Profile, Role, StipendChange } from '@/types/db'

export const STATUS_LABEL: Record<EmploymentStatus, string> = {
  invited: 'Invited', pending_approval: 'Pending approval', active: 'Active', paused: 'Paused', completed: 'Completed', exited: 'Exited',
}

export function useEmployees() {
  return useQuery({
    queryKey: ['employees'],
    queryFn: async () => unwrap(await supabase.from('profiles')
      .select('*, role:roles(id, key, name, is_founder)').order('status').order('full_name')) as Profile[],
  })
}

export function useEmployee(id: string | undefined) {
  return useQuery({
    queryKey: ['employee', id],
    enabled: Boolean(id),
    queryFn: async () => unwrap(await supabase.from('profiles').select('*, role:roles(id, key, name, is_founder)').eq('id', id!).maybeSingle()) as Profile | null,
  })
}

export function useEmployeePrivate(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['employee', id, 'private'],
    enabled: Boolean(id) && enabled,
    queryFn: async () => {
      const [details, stipends, docs] = await Promise.all([
        supabase.from('employee_details').select('*').eq('profile_id', id!).maybeSingle(),
        supabase.from('stipend_history').select('*').eq('profile_id', id!).order('effective_from', { ascending: false }),
        supabase.from('employee_documents').select('*').eq('profile_id', id!).is('archived_at', null).order('created_at', { ascending: false }),
      ])
      return {
        details: unwrap(details) as EmployeeDetails | null,
        stipends: unwrap(stipends) as StipendChange[],
        documents: unwrap(docs) as Array<{ id: string; kind: string; title: string; storage_path: string; created_at: string }>,
      }
    },
  })
}

export function useRoles() {
  return useQuery({
    queryKey: ['roles'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('roles').select('*').order('is_founder', { ascending: false }).order('name')) as Role[],
  })
}

export function useInvitations(enabled: boolean) {
  return useQuery({
    queryKey: ['invitations'],
    enabled,
    queryFn: async () => unwrap(await supabase.from('invitations').select('*, role:roles(name)').order('created_at', { ascending: false }).limit(100)) as Invitation[],
  })
}

function useInvalidatePeople() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['employees'] })
    void qc.invalidateQueries({ queryKey: ['employee'] })
    void qc.invalidateQueries({ queryKey: ['directory'] })
    void qc.invalidateQueries({ queryKey: ['invitations'] })
  }
}

export function useCreateInvitation() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: async (a: {
      roleId: string; email?: string; validHours: number; designation?: string; department?: string; note?: string
      joiningDate?: string; endDate?: string; engagementType?: string
    }) => {
      const rows = unwrap(await supabase.rpc('create_invitation', {
        p_role_id: a.roleId, p_email: a.email || null, p_valid_hours: a.validHours, p_designation: a.designation || null,
        p_department: a.department || null, p_note: a.note || null, p_joining_date: a.joiningDate || null,
        p_end_date: a.endDate || null, p_engagement_type: a.engagementType || null,
      })) as Array<{ invitation_id: string; code: string; expires_at: string }>
      return rows[0]!
    },
    onSuccess: invalidate,
  })
}

export function useAddDepartment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => unwrap(await supabase.rpc('add_department', { p_name: name })) as string,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['lookup_values'] }),
  })
}

export function useExtendEngagement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; newEnd: string | null; reason?: string }) =>
      unwrap(await supabase.rpc('extend_engagement', { p_profile_id: a.id, p_new_end_date: a.newEnd, p_reason: a.reason || null })),
    onSuccess: (_d, a) => void qc.invalidateQueries({ queryKey: ['employee', a.id, 'private'] }),
  })
}

export function useRevokeInvitation() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('revoke_invitation', { p_invitation_id: id })),
    onSuccess: invalidate,
  })
}

export function useSetEmployeeStatus() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: async (a: { id: string; status: EmploymentStatus; reason?: string }) =>
      unwrap(await supabase.rpc('set_employee_status', { p_profile_id: a.id, p_status: a.status, p_reason: a.reason || null })),
    onSuccess: invalidate,
  })
}

export function useChangeRole() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: async (a: { id: string; roleId: string }) => unwrap(await supabase.rpc('change_employee_role', { p_profile_id: a.id, p_role_id: a.roleId })),
    onSuccess: invalidate,
  })
}

export function useUpdateWorkInfo() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: async (a: { id: string; designation: string; department: string }) =>
      unwrap(await supabase.rpc('update_employee_work_info', { p_profile_id: a.id, p_designation: a.designation, p_department: a.department })),
    onSuccess: invalidate,
  })
}

export function useSaveEmployeeDetails() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; values: Partial<EmployeeDetails>; updatedBy: string }) =>
      unwrap(await supabase.from('employee_details').update({ ...a.values, updated_by: a.updatedBy }).eq('profile_id', a.id).select('profile_id').single()),
    onSuccess: (_d, a) => void qc.invalidateQueries({ queryKey: ['employee', a.id, 'private'] }),
  })
}

export function useAddStipendChange() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; amountPaise: number; frequency: StipendChange['frequency']; effectiveFrom: string; note?: string }) =>
      unwrap(await supabase.rpc('add_stipend_change', {
        p_profile_id: a.id, p_amount_paise: a.amountPaise, p_frequency: a.frequency, p_effective_from: a.effectiveFrom, p_note: a.note || null,
      })),
    onSuccess: (_d, a) => void qc.invalidateQueries({ queryKey: ['employee', a.id, 'private'] }),
  })
}

export function useUploadEmployeeDocument(profileId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { file: File; kind: string; title: string; uploadedBy: string }) => {
      const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
      if (!allowed.includes(a.file.type)) throw new Error('Upload a PDF or image (PNG, JPEG, WebP).')
      if (a.file.size > 10 * 1024 * 1024) throw new Error('Documents must be 10 MB or smaller.')
      const path = `${profileId}/${crypto.randomUUID()}-${a.file.name.replace(/[^\w.-]+/g, '_').slice(-100)}`
      const up = await supabase.storage.from('employee-docs').upload(path, a.file, { contentType: a.file.type })
      if (up.error) throw up.error
      const res = await supabase.from('employee_documents').insert({
        profile_id: profileId, kind: a.kind, title: a.title, storage_path: path, uploaded_by: a.uploadedBy,
      }).select('id').single()
      if (res.error) { await supabase.storage.from('employee-docs').remove([path]); throw res.error }
      return res.data
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['employee', profileId, 'private'] }),
  })
}

export async function employeeDocumentUrl(path: string) {
  const { data, error } = await supabase.storage.from('employee-docs').createSignedUrl(path, 300)
  if (error) throw error
  return data.signedUrl
}
