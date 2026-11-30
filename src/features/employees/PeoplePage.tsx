import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, KeyRound, UserPlus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatRelative } from '@/lib/format'
import { useLookups, useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Avatar, Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, type Tone } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { EmploymentStatus, Invitation } from '@/types/db'
import { AccessRequestsCard } from '@/features/access/AccessRequestsCard'
import { STATUS_LABEL, useAddDepartment, useCreateInvitation, useEmployees, useInvitations, useRevokeInvitation, useRoles, useSetEmployeeStatus } from './api'

const STATUS_TONE: Record<EmploymentStatus, Tone> = {
  invited: 'neutral', pending_approval: 'amber', active: 'green', paused: 'neutral', completed: 'navy', exited: 'neutral',
}
export function EmploymentBadge({ status }: { status: EmploymentStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
}

function invitationState(i: Invitation): { label: string; tone: Tone } {
  if (i.used_at) return { label: 'Used', tone: 'green' }
  if (i.revoked_at) return { label: 'Revoked', tone: 'neutral' }
  if (new Date(i.expires_at).getTime() <= Date.now()) return { label: 'Expired', tone: 'neutral' }
  return { label: 'Open', tone: 'brand' }
}

export function PeoplePage() {
  const { can } = useAuth()
  const toast = useToast()
  const { data: people, isLoading, error, refetch } = useEmployees()
  const setStatus = useSetEmployeeStatus()
  const [inviteOpen, setInviteOpen] = useState(false)
  const pending = people?.filter((p) => p.status === 'pending_approval') ?? []
  const others = people?.filter((p) => p.status !== 'pending_approval') ?? []

  async function activate(id: string, name: string) {
    try {
      await setStatus.mutateAsync({ id, status: 'active' })
      toast.success(`${name} can now sign in`)
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <div>
      <PageHeader title="People" subtitle="Team members, invitations and access."
        actions={can('invitations.manage') ? <Button onClick={() => setInviteOpen(true)}><UserPlus className="size-4" /> Invite</Button> : undefined} />
      {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : (
        <div className="space-y-5">
          {can('access.manage') && <AccessRequestsCard />}
          {can('employees.manage') && pending.length > 0 && (
            <Card className="ring-brand-300">
              <CardHeader title={`Waiting for approval (${pending.length})`} subtitle="They registered with a valid invitation. Review the details, then activate." />
              <ul className="divide-y divide-slate-100">
                {pending.map((p) => (
                  <li key={p.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                    <Link to={`/people/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={p.full_name} url={p.avatar_url} />
                      <span className="min-w-0">
                        <span className="block font-medium text-navy-950">{p.full_name}</span>
                        <span className="block truncate text-xs text-slate-500">{p.email} · {p.role?.name} · registered {formatRelative(p.created_at)}</span>
                      </span>
                    </Link>
                    <Button size="sm" variant="dark" loading={setStatus.isPending && setStatus.variables?.id === p.id} onClick={() => void activate(p.id, p.full_name)}>
                      <Check className="size-4" /> Activate
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Team" />
            {!others.length ? <EmptyState title="No team members yet" description="Invite your first employee to get started." /> : (
              <ul className="divide-y divide-slate-100">
                {others.map((p) => (
                  <li key={p.id}>
                    <Link to={`/people/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                      <Avatar name={p.full_name} url={p.avatar_url} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-navy-950">{p.full_name}</span>
                        <span className="block truncate text-xs text-slate-500">{[p.designation ?? p.role?.name, p.department].filter(Boolean).join(' · ')}</span>
                      </span>
                      <EmploymentBadge status={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {can('invitations.manage') && <InvitationList />}
        </div>
      )}
      {inviteOpen && <InviteDialog onClose={() => setInviteOpen(false)} />}
    </div>
  )
}

function InvitationList() {
  const toast = useToast()
  const nameOf = useNameOf()
  const { data } = useInvitations(true)
  const revoke = useRevokeInvitation()
  if (!data?.length) return null
  return (
    <Card>
      <CardHeader title="Invitations" subtitle="Codes are shown only once when created. We store a hash, never the code." />
      <ul className="divide-y divide-slate-100">
        {data.map((i) => {
          const s = invitationState(i)
          return (
            <li key={i.id} className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-navy-950">{i.role?.name} · <span className="font-mono text-slate-500">…{i.code_hint}</span></p>
                <p className="text-xs text-slate-500">
                  {i.email ?? 'Any email'} · created {formatDate(i.created_at)} · {i.used_at ? `used ${formatRelative(i.used_at)} by ${nameOf(i.used_by)}` : `expires ${formatDateTime(i.expires_at)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={s.tone}>{s.label}</Badge>
                {s.label === 'Open' && (
                  <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables === i.id}
                    onClick={() => void revoke.mutateAsync(i.id).then(() => toast.success('Invitation revoked')).catch((e) => toast.error(errorMessage(e)))}>
                    Revoke
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const ADD_NEW = '__add_new__'

function InviteDialog({ onClose }: { onClose: () => void }) {
  const { data: roles } = useRoles()
  const { data: departments } = useLookups('department')
  const create = useCreateInvitation()
  const addDept = useAddDepartment()
  const assignable = roles?.filter((r) => !r.is_founder) ?? []
  const [roleId, setRoleId] = useState('')
  const [email, setEmail] = useState('')
  const [designation, setDesignation] = useState<string | null>(null) // null = follow the role name
  const [departmentChoice, setDepartmentChoice] = useState<string | null>(null) // null = follow the role's default
  const [newDept, setNewDept] = useState('')
  const [engagement, setEngagement] = useState('internship')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [validHours, setValidHours] = useState(72)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<{ code: string; expires_at: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const role = roleId || assignable.find((r) => r.key === 'sales_intern')?.id || assignable[0]?.id || ''
  const roleName = assignable.find((r) => r.id === role)?.name ?? ''
  const shownDesignation = designation ?? roleName
  const department = departmentChoice ?? assignable.find((r) => r.id === role)?.default_department ?? ''
  const link = issued ? `${window.location.origin}/register?code=${encodeURIComponent(issued.code)}` : ''

  async function submit() {
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Enter a valid email or leave it blank.')
    if (start && end && end < start) return setError('The end date must be after the start date.')
    try {
      let dept = department
      if (department === ADD_NEW) {
        if (newDept.trim().length < 2) return setError('Type the new department name.')
        await addDept.mutateAsync(newDept.trim())
        dept = newDept.trim()
      }
      const res = await create.mutateAsync({
        roleId: role, email: email.trim(), validHours, designation: shownDesignation, department: dept,
        joiningDate: start, endDate: end, engagementType: engagement,
      })
      setIssued(res)
    } catch (e) { setError(errorMessage(e)) }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard unavailable */ }
  }

  return (
    <Dialog open onClose={onClose} title={issued ? 'Invitation created 🎟️' : 'Invite someone'}
      description={issued ? 'Share this code privately. It won’t be shown again.' : 'They get a one-time code, sign up, then you approve them.'}
      footer={issued ? <Button variant="dark" onClick={onClose}>Done</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={create.isPending || addDept.isPending} onClick={() => void submit()} disabled={!role}>Create invitation</Button></>}>
      {issued ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-navy-950 p-4 text-center">
            <KeyRound className="mx-auto size-6 text-brand-300" aria-hidden />
            <p className="mt-2 font-mono text-xl font-semibold tracking-wider text-white select-all">{issued.code}</p>
            <p className="mt-1 text-xs text-navy-200">Code stops working {formatDateTime(issued.expires_at)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void copy(issued.code)}><Copy className="size-4" /> {copied ? 'Copied' : 'Copy code'}</Button>
            <Button variant="secondary" onClick={() => void copy(link)}><Copy className="size-4" /> Copy sign-up link</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="Role" required hint="Decides what they can do in the app. They can’t change it themselves. Edit what each role can do in Settings.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={role} onChange={(e) => { setRoleId(e.target.value); setDesignation(null); setDepartmentChoice(null) }}>
                {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Email (recommended)" hint="If you add it, only this email can use the code.">
            {(id, d) => <Input id={id} aria-describedby={d} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Job title" hint="Starts as the role name. Change it any time, e.g. “Reels Editor”.">
              {(id, d) => <Input id={id} aria-describedby={d} value={shownDesignation} onChange={(e) => setDesignation(e.target.value)} />}
            </Field>
            <Field label="Department">
              {(id) => (
                <Select id={id} value={department} onChange={(e) => setDepartmentChoice(e.target.value)}>
                  <option value="">— None —</option>
                  {[...new Set([...(departments?.map((d) => d.label) ?? []), ...(department && department !== ADD_NEW ? [department] : [])])].map((d) => <option key={d} value={d}>{d}</option>)}
                  <option value={ADD_NEW}>➕ Add a new department…</option>
                </Select>
              )}
            </Field>
            {department === ADD_NEW && (
              <Field label="New department name" className="sm:col-span-2">
                {(id) => <Input id={id} autoFocus placeholder="e.g. Video Editing" value={newDept} onChange={(e) => setNewDept(e.target.value)} />}
              </Field>
            )}
          </div>
          <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <p className="mb-3 text-sm font-medium text-navy-900">How long are they with us?</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Type">
                {(id) => (
                  <Select id={id} value={engagement} onChange={(e) => setEngagement(e.target.value)}>
                    <option value="internship">Internship</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option>
                    <option value="contract">Contract</option><option value="freelance">Freelance</option>
                  </Select>
                )}
              </Field>
              <Field label="Starts">{(id) => <Input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
              <Field label="Ends (optional)">{(id) => <Input id={id} type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />}</Field>
            </div>
            <p className="mt-2 text-xs text-slate-500">Leave “Ends” empty if it’s ongoing. You can extend it later from their profile.</p>
          </div>
          <Field label="Code works for" hint="This is only how long the sign-up code stays valid before it expires — not the internship length. After this, make a new code.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={validHours} onChange={(e) => setValidHours(Number(e.target.value))}>
                <option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={336}>14 days</option>
              </Select>
            )}
          </Field>
        </div>
      )}
    </Dialog>
  )
}
