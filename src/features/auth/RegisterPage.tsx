import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, MailCheck } from 'lucide-react'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Field, FormError, Input } from '@/components/ui/form'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './AuthProvider'

interface InvitationCheck { valid: boolean; reason: string | null; role_name: string | null; email: string | null }

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  email: z.email('Enter a valid email'),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(8, 'Use at least 8 characters').max(72),
})

export function RegisterPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { refresh } = useAuth()
  const [code, setCode] = useState(params.get('code') ?? '')
  const [invitation, setInvitation] = useState<InvitationCheck | null>(null)
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [awaitingEmail, setAwaitingEmail] = useState(false)

  async function checkCode(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('check_invitation', { p_code: code })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    const row = (data as InvitationCheck[])[0]
    if (!row?.valid) return setError(row?.reason ?? 'This invitation code is not valid.')
    setInvitation(row)
    if (row.email) setForm((f) => ({ ...f, email: row.email! }))
  }

  async function register(e: FormEvent) {
    e.preventDefault()
    const parsed = schema.safeParse(form)
    if (!parsed.success) {
      setFieldErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])))
      return
    }
    setFieldErrors({})
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { invitation_code: code, full_name: parsed.data.fullName, phone: parsed.data.phone ?? '' },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    if (data.session) {
      await refresh()
      navigate('/pending', { replace: true })
    } else {
      setAwaitingEmail(true)
    }
  }

  if (awaitingEmail) {
    return (
      <AuthLayout title="Confirm your email">
        <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <MailCheck className="size-8 text-navy-700" />
          <p className="mt-3 text-sm text-slate-700">
            We sent a confirmation link to <strong>{form.email}</strong>. After confirming, sign in — the founder will then review and activate your account.
          </p>
          <Link to="/login" className="mt-4 inline-block text-sm font-medium text-navy-700 hover:underline">Go to sign in</Link>
        </div>
      </AuthLayout>
    )
  }

  if (!invitation) {
    return (
      <AuthLayout title="Join Gari Tech HQ" subtitle="Registration is by invitation only. Enter the code the founder shared with you.">
        <form onSubmit={checkCode} className="space-y-4">
          <FormError message={error} />
          <Field label="Invitation code" required hint="Looks like GT-XXXX-XXXX-XXXX-XXXX. Codes are single-use and expire.">
            {(id, d) => (
              <Input id={id} aria-describedby={d} required autoComplete="off" autoCapitalize="characters" spellCheck={false}
                className="font-mono tracking-wider uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
            )}
          </Field>
          <Button type="submit" variant="dark" size="lg" className="w-full" loading={busy} disabled={code.trim().length < 8}>
            Continue
          </Button>
          <p className="text-center text-sm text-slate-600">
            Already registered? <Link to="/login" className="font-medium text-navy-700 hover:underline">Sign in</Link>
          </p>
        </form>
      </AuthLayout>
    )
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  return (
    <AuthLayout title="Create your account" subtitle={<span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4 text-emerald-600" /> Invitation valid · role: <strong>{invitation.role_name}</strong></span>}>
      <form onSubmit={register} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Full name" required error={fieldErrors.fullName}>
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="name" invalid={!!fieldErrors.fullName} value={form.fullName} onChange={set('fullName')} />}
        </Field>
        <Field label="Email" required error={fieldErrors.email} hint={invitation.email ? 'This invitation is linked to this email.' : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} type="email" autoComplete="email" readOnly={!!invitation.email} invalid={!!fieldErrors.email} value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Phone (optional)" error={fieldErrors.phone}>
          {(id, d) => <Input id={id} aria-describedby={d} type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={set('phone')} />}
        </Field>
        <Field label="Password" required error={fieldErrors.password} hint="At least 8 characters.">
          {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" invalid={!!fieldErrors.password} value={form.password} onChange={set('password')} />}
        </Field>
        <p className="text-xs text-slate-500">You can add a profile picture after signing in. Your role is set by the invitation and cannot be changed here.</p>
        <Button type="submit" variant="dark" size="lg" className="w-full" loading={busy}>Create account</Button>
        <button type="button" className="w-full text-center text-sm text-slate-600 hover:underline" onClick={() => setInvitation(null)}>
          Use a different code
        </button>
      </form>
    </AuthLayout>
  )
}
