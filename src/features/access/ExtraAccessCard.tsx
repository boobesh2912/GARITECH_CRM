import { useState } from 'react'
import { ShieldPlus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { isPast } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatRelative } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input, Select } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Permission, Profile } from '@/types/db'
import { DURATIONS, useGrantAccess, usePermissionCatalog, useRevokeAccess, useRolePermissionKeys, useUserGrants } from './api'
import { PermissionPicker } from './PermissionPicker'

/** On a person's profile: extra access beyond their role, with expiry. */
export function ExtraAccessCard({ profile }: { profile: Profile }) {
  const { permissions, isFounder } = useAuth()
  const toast = useToast()
  const nameOf = useNameOf()
  const { data: catalog } = usePermissionCatalog()
  const grants = useUserGrants(profile.id, true)
  const { data: roleKeys } = useRolePermissionKeys(profile.role_id)
  const grant = useGrantAccess()
  const revoke = useRevokeAccess()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Permission[]>([])
  const [days, setDays] = useState('7')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const label = (k: string) => catalog?.find((p) => p.key === k)?.description ?? k
  const active = (grants.data ?? []).filter((g) => !g.expires_at || !isPast(g.expires_at))
  const have = new Set([...(roleKeys ?? []), ...active.map((g) => g.permission_key)])
  // You can only give what you hold yourself (the founder holds everything).
  const options = (catalog ?? []).filter((p) => !have.has(p.key) && (isFounder || permissions.has(p.key)))

  async function submit() {
    if (!picked.length) return setError('Tick what to give.')
    try {
      await grant.mutateAsync({ profileId: profile.id, keys: picked, days: days === 'forever' ? null : Number(days), reason })
      toast.success('Access given ✅'); setOpen(false); setPicked([]); setReason(''); setError(null)
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Card>
      <CardHeader title="Extra access" subtitle={`Things ${profile.full_name.split(' ')[0]} can do beyond their ${profile.role?.name ?? 'role'}. Can be temporary.`}
        action={<Button size="sm" variant="secondary" onClick={() => { setError(null); setOpen(true) }}><ShieldPlus className="size-4" /> Give access</Button>} />
      {!active.length ? <p className="px-4 py-4 text-sm text-slate-500">None. They have only what their role gives.</p> : (
        <ul className="divide-y divide-slate-100">
          {active.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-navy-950">{label(g.permission_key)}</span>
                <span className="block text-xs text-slate-500">
                  {g.expires_at ? <Badge tone="amber">ends {formatDate(g.expires_at)} ({formatRelative(g.expires_at)})</Badge> : <Badge tone="navy">no end date</Badge>}
                  {' '}given by {nameOf(g.granted_by)}{g.reason ? ` — “${g.reason}”` : ''}
                </span>
              </span>
              <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables?.key === g.permission_key}
                onClick={() => void revoke.mutateAsync({ profileId: profile.id, key: g.permission_key }).then(() => toast.success('Access removed')).catch((e) => toast.error(errorMessage(e)))}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Give extra access" description={profile.full_name}
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button variant="dark" loading={grant.isPending} onClick={() => void submit()}>Give access</Button></>}>
        <div className="space-y-5">
          <FormError message={error} />
          <PermissionPicker options={options} selected={picked} onChange={setPicked} />
          <Field label="For how long?">{(id) => <Select id={id} value={days} onChange={(e) => setDays(e.target.value)}>{DURATIONS.map((x) => <option key={x.label} value={x.days ?? 'forever'}>{x.label}</option>)}</Select>}</Field>
          <Field label="Note (optional)">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why you’re giving it" />}</Field>
        </div>
      </Dialog>
    </Card>
  )
}
