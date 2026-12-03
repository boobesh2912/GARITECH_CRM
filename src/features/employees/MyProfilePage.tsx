import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import { unwrap } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { PushCard } from '@/features/push/PushCard'
import { Card, CardHeader, PageHeader } from '@/components/ui/display'
import { Field, FormError, Input } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { PermissionRow } from '@/types/db'
import { ProfileEditor } from './ProfileEditor'
import { RequestAccessDialog } from '@/features/access/RequestAccessDialog'
import { useMyAccessRequests, useWithdrawAccessRequest } from '@/features/access/api'
import { formatRelative } from '@/lib/format'
import { Badge } from '@/components/ui/display'

const CATEGORY_TITLES: Record<string, string> = {
  Sales: 'Leads & calls', Tasks: 'Tasks', People: 'People', Dashboard: 'Dashboard', Reports: 'Reports',
  Settings: 'Settings', Money: 'Money board', Team: 'Team',
}

export function MyProfilePage() {
  const { profile, permissions, refresh, signOut, isFounder } = useAuth()
  const toast = useToast()
  const [askOpen, setAskOpen] = useState(false)
  const myRequests = useMyAccessRequests(profile!.id)
  const withdraw = useWithdrawAccessRequest()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const perms = useQuery({
    queryKey: ['permissions'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('permissions').select('*').order('category').order('key')) as PermissionRow[],
  })

  async function changePassword() {
    if (password.length < 8) return setError('Use at least 8 characters.')
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setPassword('')
    toast.success('Password updated')
  }

  const mine = (perms.data ?? []).filter((p) => permissions.has(p.key))
  const categories = [...new Set(mine.map((p) => p.category))]

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="My profile" subtitle={`${profile!.role?.name ?? ''}${profile!.designation ? ` · ${profile!.designation}` : ''}`} />
      <PushCard />
      <Card className="p-5"><ProfileEditor profile={profile!} onSaved={refresh} /></Card>
      <Card>
        <CardHeader title="What you can do here"
          subtitle={isFounder ? 'You’re the founder, so you can do everything.' : 'Your role decides this. Need more? Ask the founder.'} />
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          {categories.map((c) => (
            <div key={c}>
              <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{CATEGORY_TITLES[c] ?? c}</p>
              <ul className="space-y-1.5">
                {mine.filter((p) => p.category === c).map((p) => (
                  <li key={p.key} className="flex items-start gap-2 text-sm text-navy-950"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden /> {p.description}</li>
                ))}
              </ul>
            </div>
          ))}
          {!categories.length && <p className="text-sm text-slate-500">Nothing yet — you can still see your own tasks and profile.</p>}
        </div>
      </Card>
      <Card>
        <CardHeader title="Need more access?" subtitle="Ask the founder to unlock something for your work — for a day, a week, or longer."
          action={!isFounder ? <Button size="sm" variant="dark" onClick={() => setAskOpen(true)}>Ask for access</Button> : undefined} />
        {myRequests.data?.length ? (
          <ul className="divide-y divide-slate-100">
            {myRequests.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span className="min-w-0"><span className="text-navy-950">{r.permission_keys.map((k) => perms.data?.find((p) => p.key === k)?.description ?? k).join(' · ')}</span>
                  <span className="block text-xs text-slate-500">{formatRelative(r.created_at)}{r.decision_note ? ` — “${r.decision_note}”` : ''}</span></span>
                <span className="flex items-center gap-2"><Badge tone={r.status === 'approved' ? 'green' : r.status === 'pending' ? 'amber' : 'neutral'}>{r.status}</Badge>
                  {r.status === 'pending' && <Button size="sm" variant="ghost" onClick={() => void withdraw.mutateAsync(r.id).catch((e) => toast.error(errorMessage(e)))}>Withdraw</Button>}</span>
              </li>
            ))}
          </ul>
        ) : <p className="px-5 py-4 text-sm text-slate-500">No requests yet.</p>}
        <RequestAccessDialog open={askOpen} onClose={() => setAskOpen(false)} />
      </Card>
      <Card>
        <CardHeader title="Change password" />
        <div className="space-y-3 p-5">
          <FormError message={error} />
          <Field label="New password" hint="At least 8 characters.">{(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <div className="flex gap-2">
            <Button variant="dark" loading={busy} onClick={() => void changePassword()}>Update password</Button>
            <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
