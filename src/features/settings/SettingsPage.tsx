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
import { AlertsSetup } from '@/features/push/AlertsSetup'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Pagination, Tabs } from '@/components/ui/display'
import { Checkbox, Field, FormError, Input, Select } from '@/components/ui/form'
import { Dialog } from '@/components/ui/Dialog'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { AuditLog, LookupKind, PermissionRow } from '@/types/db'

type Section = 'lists' | 'roles' | 'targets' | 'alerts' | 'audit'
const KINDS: Array<{ kind: LookupKind; label: string }> = [
  { kind: 'lead_source', label: 'Lead sources' }, { kind: 'industry', label: 'Industries' }, { kind: 'service', label: 'Services' },
  { kind: 'department', label: 'Departments' }, { kind: 'rejection_reason', label: 'Rejection reasons' }, { kind: 'lost_reason', label: 'Lost reasons' },
]

export function SettingsPage() {
  const { can, isFounder } = useAuth()
  const items: Array<{ value: Section; label: string }> = []
  if (can('settings.manage')) items.push({ value: 'lists', label: 'Lists' })
  if (isFounder) items.push({ value: 'roles', label: 'Roles & permissions' })
  if (isFounder) items.push({ value: 'targets', label: 'Daily targets' })
  if (isFounder) items.push({ value: 'alerts', label: 'Alerts 🔔' })
  if (can('audit.view')) items.push({ value: 'audit', label: 'Audit log' })
  const [section, setSection] = useState<Section>(items[0]?.value ?? 'lists')
  return (
    <div>
      <PageHeader title="Settings" subtitle="Configuration for Gari Tech HQ." />
      <Tabs className="mb-4" value={section} onChange={setSection} items={items} />
      {section === 'lists' && can('settings.manage') && <ListsSection />}
      {section === 'roles' && isFounder && <RolesSection />}
      {section === 'targets' && isFounder && <TargetsSection />}
      {section === 'alerts' && isFounder && <AlertsSetup />}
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
  const { data: departments } = useLookups('department')
  const [newRoleOpen, setNewRoleOpen] = useState(false)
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
  const newRoleDialog = newRoleOpen ? <NewRoleDialog onClose={() => setNewRoleOpen(false)} onCreated={(id) => { setRoleId(id); void qc.invalidateQueries({ queryKey: ['roles'] }) }} /> : null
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
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Default department for this role" hint="Pre-filled when you invite someone to this role. You can still change it per person." className="min-w-56">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={editable.find((r) => r.id === current)?.default_department ?? ''}
                onChange={(e) => void supabase.rpc('set_role_default_department', { p_role_id: current, p_department: e.target.value }).then(({ error }) => { if (error) toast.error(errorMessage(error)); else { toast.success('Saved'); void qc.invalidateQueries({ queryKey: ['roles'] }) } })}>
                <option value="">— None —</option>
                {departments?.map((x) => <option key={x.id} value={x.label}>{x.label}</option>)}
              </Select>
            )}
          </Field>
          <Button size="sm" variant="secondary" onClick={() => setNewRoleOpen(true)}><Plus className="size-4" /> New role</Button>
        </div>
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
      {newRoleDialog}
    </Card>
  )
}

function NewRoleDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function create() {
    const key = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    if (name.trim().length < 2 || !/^[a-z][a-z0-9_]{1,40}$/.test(key)) return setError('Give the role a name, e.g. “Video Editor”.')
    setBusy(true)
    const { data, error } = await supabase.rpc('create_role', { p_key: key, p_name: name.trim(), p_description: description.trim() || null })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    toast.success('Role created — now tick what it can do'); onCreated(data as string); onClose()
  }
  return (
    <Dialog open onClose={onClose} size="sm" title="New role" description="Start with nothing, then tick what this role can do."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={busy} onClick={() => void create()}>Create role</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="Role name" required>{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Video Editor" />}</Field>
        <Field label="What is it for? (optional)">{(id) => <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

function TargetsSection() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['app_settings'], queryFn: async () => unwrap(await supabase.from('app_settings').select('key, value')) as Array<{ key: string; value: number }> })
  const [calls, setCalls] = useState<string | null>(null)
  const [outreach, setOutreach] = useState<string | null>(null)
  const cur = (k: string) => String(q.data?.find((x) => x.key === k)?.value ?? '')
  const save = useMutation({
    mutationFn: async () => {
      if (calls !== null) unwrap(await supabase.rpc('set_setting', { p_key: 'daily_call_goal', p_value: Number(calls) }))
      if (outreach !== null) unwrap(await supabase.rpc('set_setting', { p_key: 'daily_outreach_goal', p_value: Number(outreach) }))
    },
    onSuccess: () => { setCalls(null); setOutreach(null); void qc.invalidateQueries({ queryKey: ['app_settings'] }); void qc.invalidateQueries({ queryKey: ['engage'] }); toast.success('Targets saved') },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardHeader title="Daily targets 🎯" subtitle="Shown to the team as a progress ring. Your SOP says 25 dials a day — change anything once you see real numbers." />
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <Field label="Calls per day (per person)">{(id) => <Input id={id} inputMode="numeric" value={calls ?? cur('daily_call_goal')} onChange={(e) => setCalls(e.target.value)} />}</Field>
        <Field label="LinkedIn touches per day (requests + messages)">{(id) => <Input id={id} inputMode="numeric" value={outreach ?? cur('daily_outreach_goal')} onChange={(e) => setOutreach(e.target.value)} />}</Field>
      </div>
      <div className="border-t border-slate-100 px-4 py-3"><Button variant="dark" loading={save.isPending} disabled={calls === null && outreach === null} onClick={() => save.mutate()}>Save targets</Button></div>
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
