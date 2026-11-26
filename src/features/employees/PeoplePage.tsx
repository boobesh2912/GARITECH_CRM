import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, KeyRound, UserPlus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatRelative } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Avatar, Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, type Tone } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { EmploymentStatus, Invitation } from '@/types/db'
import { STATUS_LABEL, useCreateInvitation, useEmployees, useInvitations, useRevokeInvitation, useRoles, useSetEmployeeStatus } from './api'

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

function InviteDialog({ onClose }: { onClose: () => void }) {
  const { data: roles } = useRoles()
  const create = useCreateInvitation()
  const assignable = roles?.filter((r) => !r.is_founder) ?? []
  const [roleId, setRoleId] = useState('')
  const [email, setEmail] = useState('')
  const [designation, setDesignation] = useState('')
  const [department, setDepartment] = useState('')
  const [validHours, setValidHours] = useState(72)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<{ code: string; expires_at: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const role = roleId || assignable.find((r) => r.key === 'sales_intern')?.id || assignable[0]?.id || ''
  const link = issued ? `${window.location.origin}/register?code=${encodeURIComponent(issued.code)}` : ''

  async function submit() {
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Enter a valid email or leave it blank.')
    try {
      const res = await create.mutateAsync({ roleId: role, email: email.trim(), validHours, designation, department })
      setIssued(res)
    } catch (e) { setError(errorMessage(e)) }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard unavailable */ }
  }

  return (
    <Dialog open onClose={onClose} title={issued ? 'Invitation created' : 'Invite an employee'}
      description={issued ? 'Share this code privately with the person. It will not be shown again.' : 'A single-use code that expires. They’ll register, then you approve them.'}
      footer={issued ? <Button variant="dark" onClick={onClose}>Done</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={create.isPending} onClick={() => void submit()} disabled={!role}>Create invitation</Button></>}>
      {issued ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-navy-950 p-4 text-center">
            <KeyRound className="mx-auto size-6 text-brand-300" aria-hidden />
            <p className="mt-2 font-mono text-xl font-semibold tracking-wider text-white select-all">{issued.code}</p>
            <p className="mt-1 text-xs text-navy-200">Expires {formatDateTime(issued.expires_at)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void copy(issued.code)}><Copy className="size-4" /> {copied ? 'Copied' : 'Copy code'}</Button>
            <Button variant="secondary" onClick={() => void copy(link)}><Copy className="size-4" /> Copy sign-up link</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="Role" required hint="The role is fixed by the invitation; the employee cannot change it.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={role} onChange={(e) => setRoleId(e.target.value)}>
                {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Email (recommended)" hint="If set, only this email can use the code.">
            {(id, d) => <Input id={id} aria-describedby={d} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Designation">{(id) => <Input id={id} value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Sales Intern" />}</Field>
            <Field label="Department">{(id) => <Input id={id} value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Sales" />}</Field>
          </div>
          <Field label="Valid for">
            {(id) => (
              <Select id={id} value={validHours} onChange={(e) => setValidHours(Number(e.target.value))}>
                <option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={336}>14 days</option>
              </Select>
            )}
          </Field>
        </div>
      )}
    </Dialog>
  )
}
