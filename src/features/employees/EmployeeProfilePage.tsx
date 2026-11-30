import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ExtraAccessCard } from '@/features/access/ExtraAccessCard'
import { useLookups } from '@/lib/queries'
import { FileText, Lock, Upload } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatPaise, formatRelative, humanize, rupeesToPaise } from '@/lib/format'
import { todayYmd, ymdToString } from '@/lib/dates'
import { Button } from '@/components/ui/Button'
import { Avatar, Badge, Card, CardHeader, DescriptionList, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { EmployeeDetails, EmploymentStatus, Profile, StipendChange } from '@/types/db'
import {
  employeeDocumentUrl, STATUS_LABEL, useAddStipendChange, useChangeRole, useEmployee, useEmployeePrivate, useRoles, useSaveEmployeeDetails,
  useExtendEngagement, useSetEmployeeStatus, useUpdateWorkInfo, useUploadEmployeeDocument,
} from './api'
import { EmploymentBadge } from './PeoplePage'

export function EmployeeProfilePage() {
  const { id } = useParams()
  const { can, isFounder, profile: me } = useAuth()
  const q = useEmployee(id)
  const canPrivate = can('employees.private')
  const priv = useEmployeePrivate(id, canPrivate)

  if (q.isLoading) return <PageLoader />
  if (q.error) return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
  const p = q.data
  if (!p) return <ErrorState message="Employee not found." />
  const isSelf = p.id === me!.id
  const targetIsFounder = Boolean(p.role?.is_founder)

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader back={{ to: '/people', label: 'People' }} title={(
        <span className="flex items-center gap-3"><Avatar name={p.full_name} url={p.avatar_url} size="lg" /><span>{p.full_name}</span></span>
      )} subtitle={<span className="flex flex-wrap items-center gap-2"><EmploymentBadge status={p.status} /> {p.role?.name} · {p.email}{p.phone ? ` · ${p.phone}` : ''}</span>} />

      <div className="grid gap-5 lg:grid-cols-2">
        <WorkInfoCard profile={p} canEdit={can('employees.manage') && !targetIsFounder} />
        {can('employees.manage') && !isSelf && !targetIsFounder && <AccessCard profile={p} canChangeRole={isFounder} />}
        {can('access.manage') && !isSelf && !targetIsFounder && <ExtraAccessCard profile={p} />}
        {canPrivate && (priv.isLoading ? <Card className="p-6"><PageLoader /></Card> : priv.error ? <ErrorState message={errorMessage(priv.error)} /> : priv.data && (
          <>
            <DetailsCard profileId={p.id} details={priv.data.details} />
            <StipendCard profileId={p.id} history={priv.data.stipends} />
            <DocumentsCard profileId={p.id} docs={priv.data.documents} />
          </>
        ))}
        {!canPrivate && (
          <Card className="flex items-center gap-3 p-4 text-sm text-slate-600"><Lock className="size-4" /> Stipend, documents and private notes are visible only to the founder.</Card>
        )}
      </div>
    </div>
  )
}

function WorkInfoCard({ profile: p, canEdit }: { profile: Profile; canEdit: boolean }) {
  const toast = useToast()
  const save = useUpdateWorkInfo()
  const { data: departments } = useLookups('department')
  const [editing, setEditing] = useState(false)
  const [designation, setDesignation] = useState(p.designation ?? '')
  const [department, setDepartment] = useState(p.department ?? '')
  return (
    <Card>
      <CardHeader title="Work" action={canEdit && !editing ? <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button> : undefined} />
      <div className="p-4">
        {editing ? (
          <div className="space-y-3">
            <Field label="Designation">{(id) => <Input id={id} value={designation} onChange={(e) => setDesignation(e.target.value)} />}</Field>
            <Field label="Department / team">
              {(id) => (
                <Select id={id} value={department} onChange={(e) => setDepartment(e.target.value)}>
                  <option value="">— None —</option>
                  {[...new Set([...(departments?.map((d) => d.label) ?? []), ...(department ? [department] : [])])].map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              )}
            </Field>
            <div className="flex gap-2">
              <Button size="sm" variant="dark" loading={save.isPending} onClick={() => void save.mutateAsync({ id: p.id, designation, department })
                .then(() => { toast.success('Saved'); setEditing(false) }).catch((e) => toast.error(errorMessage(e)))}>Save</Button>
              <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <DescriptionList items={[
            { label: 'Designation', value: p.designation ?? '—' },
            { label: 'Department', value: p.department ?? '—' },
            { label: 'Role', value: p.role?.name ?? '—' },
            { label: 'Registered', value: formatDate(p.created_at) },
            { label: 'Approved', value: p.approved_at ? formatDate(p.approved_at) : '—' },
            { label: 'Status', value: STATUS_LABEL[p.status] },
          ]} />
        )}
      </div>
    </Card>
  )
}

function AccessCard({ profile: p, canChangeRole }: { profile: Profile; canChangeRole: boolean }) {
  const toast = useToast()
  const { data: roles } = useRoles()
  const setStatus = useSetEmployeeStatus()
  const changeRole = useChangeRole()
  const [target, setTarget] = useState<EmploymentStatus | null>(null)
  const [reason, setReason] = useState('')
  const [roleId, setRoleId] = useState(p.role_id)
  const options: EmploymentStatus[] = (['active', 'paused', 'completed', 'exited'] as EmploymentStatus[]).filter((s) => s !== p.status)

  return (
    <Card>
      <CardHeader title="Access" subtitle="Changes take effect immediately and are recorded in the audit log." />
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          {options.map((s) => (
            <Button key={s} size="sm" variant={s === 'active' ? 'dark' : 'secondary'} onClick={() => { setReason(''); setTarget(s) }}>
              {s === 'active' ? (p.status === 'pending_approval' ? 'Approve & activate' : 'Reactivate') : s === 'paused' ? 'Pause access' : s === 'completed' ? 'Mark completed' : 'Mark exited'}
            </Button>
          ))}
        </div>
        {canChangeRole && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Role" className="min-w-48 flex-1">
              {(id) => (
                <Select id={id} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                  {roles?.filter((r) => !r.is_founder).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              )}
            </Field>
            <Button variant="secondary" disabled={roleId === p.role_id} loading={changeRole.isPending}
              onClick={() => void changeRole.mutateAsync({ id: p.id, roleId }).then(() => toast.success('Role changed')).catch((e) => toast.error(errorMessage(e)))}>
              Change role
            </Button>
          </div>
        )}
      </div>
      <Dialog open={Boolean(target)} onClose={() => setTarget(null)} size="sm" title={target ? `Set status to “${STATUS_LABEL[target]}”?` : ''}
        description={target && target !== 'active' ? `${p.full_name} will lose access to the workspace immediately. Their records are kept.` : `${p.full_name} will be able to sign in with their role’s permissions.`}
        footer={<>
          <Button variant="secondary" onClick={() => setTarget(null)}>Back</Button>
          <Button variant={target === 'active' ? 'dark' : 'danger'} loading={setStatus.isPending}
            onClick={() => void setStatus.mutateAsync({ id: p.id, status: target!, reason }).then(() => { toast.success('Status updated'); setTarget(null) }).catch((e) => toast.error(errorMessage(e)))}>
            Confirm
          </Button>
        </>}>
        <Field label="Reason (optional, kept in audit log)">{(id) => <Textarea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </Dialog>
    </Card>
  )
}

function DetailsCard({ profileId, details }: { profileId: string; details: EmployeeDetails | null }) {
  const { profile: me } = useAuth()
  const toast = useToast()
  const save = useSaveEmployeeDetails()
  const [f, setF] = useState({
    joining_date: details?.joining_date ?? '', end_date: details?.end_date ?? '', engagement_type: details?.engagement_type ?? '',
    duration_label: details?.duration_label ?? '', private_notes: details?.private_notes ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    if (f.joining_date && f.end_date && f.end_date < f.joining_date) return setError('End date must be after the joining date.')
    setError(null)
    try {
      await save.mutateAsync({ id: profileId, updatedBy: me!.id, values: {
        joining_date: f.joining_date || null, end_date: f.end_date || null, engagement_type: f.engagement_type || null,
        duration_label: f.duration_label || null, private_notes: f.private_notes || null,
      } })
      toast.success('Employment details saved')
    } catch (e) { setError(errorMessage(e)) }
  }
  return (
    <Card>
      <CardHeader title="Employment (private)" />
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error} /></div>
        <Field label="Joining date">{(id) => <Input id={id} type="date" value={f.joining_date} onChange={(e) => setF({ ...f, joining_date: e.target.value })} />}</Field>
        <Field label="End date">{(id) => <Input id={id} type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} />}</Field>
        <Field label="Engagement">
          {(id) => (
            <Select id={id} value={f.engagement_type} onChange={(e) => setF({ ...f, engagement_type: e.target.value })}>
              <option value="">—</option><option value="internship">Internship</option><option value="full_time">Full-time</option>
              <option value="part_time">Part-time</option><option value="contract">Contract</option><option value="freelance">Freelance</option>
            </Select>
          )}
        </Field>
        <Field label="Duration">{(id) => <Input id={id} placeholder="e.g. 3 months" value={f.duration_label} onChange={(e) => setF({ ...f, duration_label: e.target.value })} />}</Field>
        <Field label="Private notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={f.private_notes} onChange={(e) => setF({ ...f, private_notes: e.target.value })} />}</Field>
        <div className="sm:col-span-2"><EngagementTimeline profileId={profileId} start={details?.joining_date ?? null} end={details?.end_date ?? null} /></div>
        <div><Button size="sm" variant="dark" loading={save.isPending} onClick={() => void submit()}>Save</Button></div>
      </div>
    </Card>
  )
}

function EngagementTimeline({ profileId, start, end }: { profileId: string; start: string | null; end: string | null }) {
  const toast = useToast()
  const extend = useExtendEngagement()
  const today = ymdToString(todayYmd())
  const daysLeft = end ? Math.round((new Date(end).getTime() - new Date(today).getTime()) / 86_400_000) : null
  function addMonths(base: string, n: number) {
    const d = new Date(base + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10)
  }
  async function go(newEnd: string | null, label: string) {
    try { await extend.mutateAsync({ id: profileId, newEnd, reason: label }); toast.success(newEnd ? `End date is now ${formatDate(newEnd)}` : 'End date cleared (ongoing)') }
    catch (e) { toast.error(errorMessage(e)) }
  }
  const base = end && end > today ? end : today
  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
      <p className="text-sm font-medium text-navy-900">
        {start ? formatDate(start) : 'Start not set'} → {end ? formatDate(end) : 'ongoing'}{' '}
        {daysLeft !== null && (daysLeft < 0 ? <Badge tone="neutral">Ended {-daysLeft}d ago</Badge> : daysLeft <= 14 ? <Badge tone="amber">Ends in {daysLeft}d</Badge> : <Badge tone="green">{daysLeft}d left</Badge>)}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" loading={extend.isPending} onClick={() => void go(addMonths(base, 1), 'Extended by 1 month')}>+1 month</Button>
        <Button size="sm" variant="secondary" loading={extend.isPending} onClick={() => void go(addMonths(base, 3), 'Extended by 3 months')}>+3 months</Button>
        <Button size="sm" variant="ghost" loading={extend.isPending} onClick={() => void go(null, 'Made ongoing')}>Make ongoing</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Extending is recorded in the audit log. To end early, change the date above and save, or set their status to Completed in Access.</p>
    </div>
  )
}

const FREQ: Record<StipendChange['frequency'], string> = { monthly: 'per month', weekly: 'per week', one_time: 'one-time', unpaid: 'unpaid' }

function StipendCard({ profileId, history }: { profileId: string; history: StipendChange[] }) {
  const toast = useToast()
  const add = useAddStipendChange()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [frequency, setFrequency] = useState<StipendChange['frequency']>('monthly')
  const [effective, setEffective] = useState(ymdToString(todayYmd()))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const current = history.find((h) => h.effective_from <= ymdToString(todayYmd()))

  async function submit() {
    const paise = frequency === 'unpaid' ? 0 : rupeesToPaise(amount)
    if (paise === null || Number.isNaN(paise)) return setError('Enter the amount in rupees.')
    try {
      await add.mutateAsync({ id: profileId, amountPaise: paise, frequency, effectiveFrom: effective, note })
      toast.success('Stipend change recorded')
      setOpen(false); setAmount(''); setNote(''); setError(null)
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Card>
      <CardHeader title="Stipend history (private)" subtitle={current ? `Current: ${formatPaise(current.amount_paise)} ${FREQ[current.frequency]}` : 'No stipend recorded'}
        action={<Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Record change</Button>} />
      {history.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">Changes are stored as dated records — earlier amounts are never overwritten.</p> : (
        <ul className="divide-y divide-slate-100">
          {history.map((h) => (
            <li key={h.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
              <span><span className="font-medium text-navy-950">{formatPaise(h.amount_paise)}</span> <span className="text-slate-500">{FREQ[h.frequency]}</span>{h.note && <span className="block text-xs text-slate-500">{h.note}</span>}</span>
              <span className="text-slate-600">from {formatDate(h.effective_from)}</span>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} size="sm" title="Record stipend change"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button variant="dark" loading={add.isPending} onClick={() => void submit()}>Save</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="Frequency">
            {(id) => (
              <Select id={id} value={frequency} onChange={(e) => setFrequency(e.target.value as StipendChange['frequency'])}>
                <option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="one_time">One-time</option><option value="unpaid">Unpaid</option>
              </Select>
            )}
          </Field>
          {frequency !== 'unpaid' && <Field label="Amount (₹)" required>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>}
          <Field label="Effective from" required>{(id) => <Input id={id} type="date" value={effective} onChange={(e) => setEffective(e.target.value)} />}</Field>
          <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        </div>
      </Dialog>
    </Card>
  )
}

function DocumentsCard({ profileId, docs }: { profileId: string; docs: Array<{ id: string; kind: string; title: string; storage_path: string; created_at: string }> }) {
  const { profile: me } = useAuth()
  const toast = useToast()
  const upload = useUploadEmployeeDocument(profileId)
  const fileRef = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState('offer_letter')
  const [title, setTitle] = useState('')
  return (
    <Card>
      <CardHeader title="Documents (private)" subtitle="Offer letters, certificates. PDF or image, up to 10 MB." />
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-4">
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="offer_letter">Offer letter</option><option value="certificate">Certificate</option><option value="id_document">ID document</option><option value="other">Other</option>
            </Select>
          )}
        </Field>
        <Field label="Title" className="min-w-40 flex-1">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose document"
          onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = ''
            if (!f) return
            void upload.mutateAsync({ file: f, kind, title: title.trim() || f.name, uploadedBy: me!.id })
              .then(() => { toast.success('Document uploaded'); setTitle('') }).catch((err) => toast.error(errorMessage(err)))
          }} />
        <Button variant="secondary" loading={upload.isPending} onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Upload</Button>
      </div>
      {docs.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">No documents.</p> : (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
              <FileText className="size-4 text-slate-400" aria-hidden />
              <button type="button" className="flex-1 text-left text-navy-700 hover:underline"
                onClick={() => void employeeDocumentUrl(d.storage_path).then((u) => window.open(u, '_blank', 'noopener')).catch((e) => toast.error(errorMessage(e)))}>
                {d.title}
              </button>
              <span className="text-xs text-slate-500">{humanize(d.kind)} · {formatRelative(d.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
