import { useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/display'
import { Field, FormError, Input } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Profile } from '@/types/db'

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** Self-service profile fields (name, phone, picture). Role and status are not editable here. */
export function ProfileEditor({ profile, onSaved }: { profile: Profile; onSaved?: () => void | Promise<void> }) {
  const qc = useQueryClient()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [fullName, setFullName] = useState(profile.full_name)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (fullName.trim().length < 2) return setError('Enter your full name.')
    setBusy(true)
    setError(null)
    const { error } = await supabase.from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() || null })
      .eq('id', profile.id)
    setBusy(false)
    if (error) return setError(errorMessage(error))
    toast.success('Profile saved')
    await qc.invalidateQueries({ queryKey: ['directory'] })
    await onSaved?.()
  }

  async function upload(file: File) {
    if (!AVATAR_TYPES.includes(file.type)) return setError('Use a PNG, JPEG or WebP image.')
    if (file.size > MAX_AVATAR_BYTES) return setError('Image must be 2 MB or smaller.')
    setUploading(true)
    setError(null)
    const ext = file.type.split('/')[1]
    const path = `${profile.id}/${crypto.randomUUID()}.${ext}`
    const up = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, upsert: false })
    if (up.error) { setUploading(false); return setError(errorMessage(up.error)) }
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
    const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile.id)
    setUploading(false)
    if (error) return setError(errorMessage(error))
    setAvatarUrl(url)
    toast.success('Profile picture updated')
    await qc.invalidateQueries({ queryKey: ['directory'] })
    await onSaved?.()
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <FormError message={error} />
      <div className="flex items-center gap-4">
        <Avatar name={fullName} url={avatarUrl} size="lg" />
        <div>
          <input ref={fileRef} type="file" accept={AVATAR_TYPES.join(',')} className="sr-only" aria-label="Upload profile picture"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
          <Button variant="secondary" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
            <Camera className="size-4" /> {avatarUrl ? 'Change picture' : 'Add picture'}
          </Button>
          <p className="mt-1 text-xs text-slate-500">PNG, JPEG or WebP, up to 2 MB.</p>
        </div>
      </div>
      <Field label="Full name" required>
        {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />}
      </Field>
      <Field label="Email">
        {(id, d) => <Input id={id} aria-describedby={d} value={profile.email} readOnly disabled />}
      </Field>
      <Field label="Phone">
        {(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />}
      </Field>
      <Button type="submit" loading={busy}>Save profile</Button>
    </form>
  )
}
