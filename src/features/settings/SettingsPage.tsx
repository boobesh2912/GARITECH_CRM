import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useRoles } from '@/features/employees/api'
import { errorMessage } from '@/lib/errors'
import { formatDateTime, humanize } from '@/lib/format'
import { unwrap, useLookups, useNameOf } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Pagination, Tabs } from '@/components/ui/display'
import { Checkbox, Input, Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { AuditLog, LookupKind, PermissionRow } from '@/types/db'

type Section = 'lists' | 'roles' | 'audit'
const KINDS: Array<{ kind: LookupKind; label: string }> = [
  { kind: 'lead_source', label: 'Lead sources' }, { kind: 'industry', label: 'Industries' }, { kind: 'service', label: 'Services' },
  { kind: 'department', label: 'Departments' }, { kind: 'rejection_reason', label: 'Rejection reasons' }, { kind: 'lost_reason', label: 'Lost reasons' },
]

export function SettingsPage() {
  const { can, isFounder } = useAuth()
  const items: Array<{ value: Section; label: string }> = []
  if (can('settings.manage')) items.push({ value: 'lists', label: 'Lists' })
  if (isFounder) items.push({ value: 'roles', label: 'Roles & permissions' })
  if (can('audit.view')) items.push({ value: 'audit', label: 'Audit log' })
  const [section, setSection] = useState<Section>(items[0]?.value ?? 'lists')
  return (
    <div>
      <PageHeader title="Settings" subtitle="Configuration for Gari Tech HQ." />
      <Tabs className="mb-4" value={section} onChange={setSection} items={items} />
      {section === 'lists' && can('settings.manage') && <ListsSection />}
      {section === 'roles' && isFounder && <RolesSection />}
      {section === 'audit' && can('audit.view') && <AuditSection />}
    </div>
  )
}

function ListsSection() {
  const [kind, setKind] = useState<LookupKind>('lead_source')
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading } = useLookups(kind, true)
  const [label, setLabel] = useState('')
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['lookup_values'] })
  const add = useMutation({
    mutationFn: async () => unwrap(await supabase.from('lookup_values').insert({ kind, label: label.trim(), sort_order: ((data?.length ?? 0) + 1) * 10 }).select('id').single()),
    onSuccess: () => { setLabel(''); invalidate(); toast.success('Added') },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const toggle = useMutation({
    mutationFn: async (a: { id: string; active: boolean }) => unwrap(await supabase.from('lookup_values').update({ is_active: a.active }).eq('id', a.id).select('id').single()),
    onSuccess: invalidate,
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardHeader title="Configurable lists" subtitle="Deactivate instead of deleting so historical records keep their labels." />
      <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
        <Select aria-label="List" className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as LookupKind)}>
          {KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </Select>
        <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (label.trim()) add.mutate() }}>
          <Input aria-label="New value" placeholder="Add a value…" value={label} onChange={(e) => setLabel(e.target.value)} className="min-w-40" />
          <Button type="submit" variant="secondary" loading={add.isPending} disabled={!label.trim()}><Plus className="size-4" /> Add</Button>
        </form>
      </div>
      {isLoading ? <PageLoader /> : (
        <ul className="divide-y divide-slate-100">
          {data?.map((v) => (
            <li key={v.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className={v.is_active ? 'text-navy-950' : 'text-slate-400 line-through'}>{v.label}</span>
              <Button size="sm" variant="ghost" onClick={() => toggle.mutate({ id: v.id, active: !v.is_active })}>{v.is_active ? 'Deactivate' : 'Reactivate'}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function RolesSection() {
  const qc = useQueryClient()
  const toast = useToast()
  const { data: roles } = useRoles()
  const perms = useQuery({ queryKey: ['permissions'], queryFn: async () => unwrap(await supabase.from('permissions').select('*').order('category').order('key')) as PermissionRow[] })
  const rp = useQuery({ queryKey: ['role_permissions'], queryFn: async () => unwrap(await supabase.from('role_permissions').select('*')) as Array<{ role_id: string; permission_key: string }> })
  const [roleId, setRoleId] = useState('')
  const editable = roles?.filter((r) => !r.is_founder) ?? []
  const current = roleId || editable[0]?.id || ''
  const [draft, setDraft] = useState<Set<string> | null>(null)
  const [draftFor, setDraftFor] = useState('')
  const saved = new Set(rp.data?.filter((x) => x.role_id === current).map((x) => x.permission_key))
  const selected = draft && draftFor === current ? draft : saved
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('set_role_permissions', { p_role_id: current, p_permission_keys: [...selected] })),
    onSuccess: () => { setDraft(null); void qc.invalidateQueries({ queryKey: ['role_permissions'] }); toast.success('Permissions saved') },
    onError: (e) => toast.error(errorMessage(e)),
  })
  if (perms.isLoading || rp.isLoading) return <PageLoader />
  if (perms.error) return <ErrorState message={errorMessage(perms.error)} />
  const categories = [...new Set(perms.data?.map((p) => p.category))]
  const toggle = (k: string) => { const s = new Set(selected); if (s.has(k)) s.delete(k); else s.add(k); setDraft(s); setDraftFor(current) }

  return (
    <Card>
      <CardHeader title="Role permissions" subtitle="The founder role always has every permission. Changes apply immediately and are audited."
        action={<Button size="sm" variant="dark" loading={save.isPending} disabled={!draft || draftFor !== current} onClick={() => save.mutate()}>Save</Button>} />
      <div className="border-b border-slate-100 p-4">
        <Select aria-label="Role" className="w-auto" value={current} onChange={(e) => { setRoleId(e.target.value); setDraft(null) }}>
          {editable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <p className="mt-2 text-xs text-slate-500">{editable.find((r) => r.id === current)?.description}</p>
      </div>
      <div className="grid gap-5 p-4 sm:grid-cols-2">
        {categories.map((c) => (
          <fieldset key={c}>
            <legend className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{c}</legend>
            <div className="space-y-2">
              {perms.data!.filter((p) => p.category === c).map((p) => (
                <Checkbox key={p.key} checked={selected.has(p.key)} onChange={() => toggle(p.key)}
                  label={<span>{p.description} <code className="text-[11px] text-slate-400">{p.key}</code></span>} />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </Card>
  )
}

function AuditSection() {
  const nameOf = useNameOf()
  const [page, setPage] = useState(0)
  const size = 50
  const { data, isLoading, error } = useQuery({
    queryKey: ['audit', page],
    queryFn: async () => {
      const res = await supabase.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
      if (res.error) throw res.error
      return { rows: res.data as AuditLog[], total: res.count ?? 0 }
    },
  })
  if (isLoading) return <PageLoader />
  if (error) return <ErrorState message={errorMessage(error)} />
  return (
    <Card>
      <CardHeader title="Audit log" subtitle="Approvals, role and status changes, reassignments, stipend changes and exports. Append-only." />
      {!data?.rows.length ? <EmptyState title="No audit entries yet" /> : (
        <>
          <ul className="divide-y divide-slate-100">
            {data.rows.map((a) => (
              <li key={a.id} className="px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="navy">{a.action}</Badge>
                  <span className="text-slate-600">{nameOf(a.actor_id)} · {formatDateTime(a.created_at)}</span>
                </div>
                {Object.keys(a.details ?? {}).length > 0 && (
                  <p className="mt-1 text-xs break-all text-slate-500">
                    {Object.entries(a.details).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${humanize(k)}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={size} total={data.total} onPage={setPage} />
        </>
      )}
    </Card>
  )
}
