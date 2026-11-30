import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { formatRelative } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { AccessRequest, Permission } from '@/types/db'
import { DURATIONS, useDecideAccessRequest, usePendingAccessRequests, usePermissionCatalog } from './api'
import { PermissionPicker } from './PermissionPicker'

/** Founder / co-founder queue: people asking for more access. */
export function AccessRequestsCard() {
  const q = usePendingAccessRequests(true)
  const nameOf = useNameOf()
  const { data: catalog } = usePermissionCatalog()
  const decide = useDecideAccessRequest()
  const toast = useToast()
  const [target, setTarget] = useState<{ req: AccessRequest; mode: 'approve' | 'deny' } | null>(null)
  const [keys, setKeys] = useState<Permission[]>([])
  const [days, setDays] = useState<string>('7')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const label = (k: string) => catalog?.find((p) => p.key === k)?.description ?? k
  if (!q.data?.length) return null

  function open(req: AccessRequest, mode: 'approve' | 'deny') { setTarget({ req, mode }); setKeys(req.permission_keys); setDays('7'); setNote(''); setError(null) }
  async function submit() {
    if (!target) return
    try {
      await decide.mutateAsync({ id: target.req.id, approve: target.mode === 'approve', days: days === 'forever' ? null : Number(days), note, keys })
      toast.success(target.mode === 'approve' ? 'Access given ✅' : 'Request declined'); setTarget(null)
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Card className="ring-brand-300">
      <CardHeader title={`Access requests (${q.data.length})`} subtitle="People asking to do more than their role allows. You choose what and for how long." />
      <ul className="divide-y divide-slate-100">
        {q.data.map((r) => (
          <li key={r.id} className="px-4 py-3">
            <p className="text-sm font-medium text-navy-950"><KeyRound className="mr-1 inline size-4 text-brand-600" aria-hidden />{nameOf(r.requester_id)} <span className="font-normal text-slate-500">· {formatRelative(r.created_at)}</span></p>
            <div className="mt-1 flex flex-wrap gap-1.5">{r.permission_keys.map((k) => <Badge key={k} tone="navy">{label(k)}</Badge>)}</div>
            <p className="mt-1 text-sm text-slate-700">“{r.reason}”</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="dark" onClick={() => open(r, 'approve')}>Approve…</Button>
              <Button size="sm" variant="secondary" onClick={() => open(r, 'deny')}>Decline</Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(target)} onClose={() => setTarget(null)} size="sm" title={target?.mode === 'approve' ? 'Approve access' : 'Decline request'} description={target ? nameOf(target.req.requester_id) : ''}
        footer={<><Button variant="secondary" onClick={() => setTarget(null)}>Back</Button><Button variant={target?.mode === 'deny' ? 'danger' : 'dark'} loading={decide.isPending} onClick={() => void submit()}>{target?.mode === 'approve' ? 'Give access' : 'Decline'}</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          {target?.mode === 'approve' ? (
            <>
              <PermissionPicker options={(catalog ?? []).filter((p) => target.req.permission_keys.includes(p.key))} selected={keys} onChange={setKeys} />
              <Field label="For how long?" hint="You can remove it earlier from their profile any time.">
                {(id, d) => (
                  <Select id={id} aria-describedby={d} value={days} onChange={(e) => setDays(e.target.value)}>
                    {DURATIONS.map((x) => <option key={x.label} value={x.days ?? 'forever'}>{x.label}</option>)}
                  </Select>
                )}
              </Field>
            </>
          ) : (
            <Field label="Reason (they will see this)" required>{(id) => <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          )}
        </div>
      </Dialog>
    </Card>
  )
}
