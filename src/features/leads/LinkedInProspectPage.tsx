import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, Info } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { useLookups } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, PageHeader } from '@/components/ui/display'
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { DuplicateMatch } from '@/types/db'
import { findDuplicates, useSaveLead } from './api'
import { DuplicateWarning } from './DuplicateWarning'

const blank = { name: '', url: '', headline: '', company: '', city: 'Chennai', phone: '', email: '', priority: '', notes: '' }

/**
 * Quick-add for interns working in LinkedIn Sales Navigator: find a prospect there, paste the details here.
 * (Saved by hand — we don't scrape LinkedIn.)
 */
export function LinkedInProspectPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: sources } = useLookups('lead_source')
  const save = useSaveLead()
  const [f, setF] = useState(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [dups, setDups] = useState<DuplicateMatch[]>([])
  const sourceId = useMemo(() => sources?.find((s) => s.label === 'LinkedIn Sales Navigator')?.id ?? null, [sources])
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  const key = JSON.stringify([f.name.trim(), f.url.trim(), f.phone.trim(), f.email.trim()])
  useEffect(() => {
    const [name, url, phone, email] = JSON.parse(key) as string[]
    if (!name && !url && !phone && !email) return
    let off = false
    const t = setTimeout(async () => {
      try { const r = await findDuplicates({ business_name: name, linkedin: url, phone, email }); if (!off) setDups(r) } catch { /* never block work */ }
    }, 400)
    return () => { off = true; clearTimeout(t) }
  }, [key])

  async function submit(addAnother: boolean) {
    const errs: Record<string, string> = {}
    if (f.name.trim().length < 2) errs.name = 'Enter their name.'
    if (!f.url.trim()) errs.url = 'Paste their LinkedIn profile link.'
    else if (!/linkedin\.com\//i.test(f.url)) errs.url = 'That doesn’t look like a LinkedIn link.'
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) errs.email = 'Enter a valid email.'
    setErrors(errs)
    if (Object.keys(errs).length) return setFormError('Please fix the highlighted fields.')
    setFormError(null)
    const url = /^https?:\/\//i.test(f.url.trim()) ? f.url.trim() : `https://${f.url.trim()}`
    try {
      const id = await save.mutateAsync({
        createdBy: profile!.id, duplicates: dups,
        values: {
          business_name: f.company.trim() || f.name.trim(), contact_person: f.name.trim(), linkedin_url: url, headline: f.headline.trim() || null,
          company: f.company.trim() || null, city: f.city.trim() || null, phone: f.phone.trim() || null, email: f.email.trim().toLowerCase() || null,
          notes: f.notes.trim() || null, channel: 'linkedin', stage_key: 'li_found', owner_id: profile!.id, source_id: sourceId,
          call_priority: f.priority ? (Number(f.priority) as 1 | 2 | 3) : null,
        },
      })
      toast.success(addAnother ? `Saved ${f.name.trim()} ✅ next one!` : 'Prospect saved')
      if (addAnother) { setF({ ...blank, city: f.city }); setDups([]) } else navigate(`/leads/${id}`)
    } catch (e) { setFormError(errorMessage(e)) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Add a LinkedIn prospect" back={{ to: '/linkedin', label: 'LinkedIn outreach' }}
        subtitle="Found someone in Sales Navigator? Save them here so they’re tracked, nurtured and closed — not lost in DMs." />
      <div className="mb-4 flex gap-2 rounded-xl bg-navy-50 p-3 text-sm text-navy-900 ring-1 ring-navy-100">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>Open their profile in LinkedIn, copy the link from the address bar, and paste it below. Name and headline are right under their photo.
          Please add people one by one — don’t use bots or scrapers (LinkedIn can ban the account).</p>
      </div>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(false) }} noValidate className="space-y-5">
        <FormError message={formError} />
        <Card>
          <CardHeader title="The person" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="Full name" required error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} autoFocus invalid={!!errors.name} value={f.name} onChange={set('name')} />}</Field>
            <Field label="LinkedIn profile link" required error={errors.url}
              hint={f.url && /linkedin\.com\//i.test(f.url) ? <a className="inline-flex items-center gap-1 text-navy-700 underline" href={/^https?:\/\//i.test(f.url) ? f.url : `https://${f.url}`} target="_blank" rel="noopener noreferrer">Check the link <ExternalLink className="size-3" aria-hidden /></a> : 'linkedin.com/in/…'}>
              {(id, d) => <Input id={id} aria-describedby={d} inputMode="url" invalid={!!errors.url} placeholder="https://www.linkedin.com/in/…" value={f.url} onChange={set('url')} />}
            </Field>
            <Field label="Headline / what they do" className="sm:col-span-2">{(id) => <Input id={id} placeholder="Counselling psychologist · private practice" value={f.headline} onChange={set('headline')} />}</Field>
            <Field label="Company / practice">{(id) => <Input id={id} value={f.company} onChange={set('company')} />}</Field>
            <Field label="City">{(id) => <Input id={id} value={f.city} onChange={set('city')} />}</Field>
            <Field label="Phone (if you found it)">{(id) => <Input id={id} type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} />}</Field>
            <Field label="Email (if you found it)" error={errors.email}>{(id, d) => <Input id={id} aria-describedby={d} type="email" inputMode="email" invalid={!!errors.email} value={f.email} onChange={set('email')} />}</Field>
            <Field label="Priority">
              {(id) => (
                <Select id={id} value={f.priority} onChange={set('priority')}>
                  <option value="">Not set</option><option value="1">🔥 Hot — ideal client</option><option value="2">Warm</option><option value="3">Normal</option>
                </Select>
              )}
            </Field>
            <Field label="Why are they a fit? (notes)" className="sm:col-span-2">{(id) => <Textarea id={id} rows={3} value={f.notes} onChange={set('notes')} placeholder="Posts weekly, sells programmes, no video yet…" />}</Field>
          </div>
          {dups.length > 0 && <div className="px-4 pb-4 sm:px-5 sm:pb-5"><DuplicateWarning matches={dups} /></div>}
        </Card>
        <div className="sticky bottom-20 z-10 flex flex-wrap justify-end gap-2 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
          <Link to="/linkedin" className="inline-flex h-11 items-center rounded-lg px-4 text-sm font-medium text-navy-800 hover:bg-navy-50 sm:h-10">Cancel</Link>
          <Button variant="secondary" loading={save.isPending} onClick={() => void submit(true)}>{dups.length ? 'Save anyway & add next' : 'Save & add next'}</Button>
          <Button type="submit" variant="dark" loading={save.isPending}>{dups.length ? 'Save anyway' : 'Save prospect'}</Button>
        </div>
      </form>
    </div>
  )
}
