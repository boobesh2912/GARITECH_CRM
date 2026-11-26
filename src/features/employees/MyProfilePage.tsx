import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader, PageHeader } from '@/components/ui/display'
import { Field, FormError, Input } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { ProfileEditor } from './ProfileEditor'

export function MyProfilePage() {
  const { profile, permissions, refresh, signOut } = useAuth()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function changePassword() {
    if (password.length < 8) return setError('Use at least 8 characters.')
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setPassword('')
    toast.success('Password updated')
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="My profile" subtitle={`${profile!.role?.name ?? ''}${profile!.designation ? ` · ${profile!.designation}` : ''}`} />
      <Card className="p-5"><ProfileEditor profile={profile!} onSaved={refresh} /></Card>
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
      <Card>
        <CardHeader title="What you can do" subtitle="Set by your role. Ask the founder if you need more access." />
        <div className="flex flex-wrap gap-1.5 p-5">
          {[...permissions].sort().map((p) => <Badge key={p} tone="navy">{p}</Badge>)}
        </div>
      </Card>
    </div>
  )
}
