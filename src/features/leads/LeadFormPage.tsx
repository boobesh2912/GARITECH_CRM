import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { formatPaise, rupeesToPaise } from '@/lib/format'
import { useDirectory, useLookups, useStages } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, ErrorState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { DuplicateMatch, InterestLevel, Lead } from '@/types/db'
import { findDuplicates, useLead, useSaveLead, type LeadInput } from './api'
import { DuplicateWarning } from './DuplicateWarning'

interface FormState {
  business_name: string; contact_person: string; phone: string; alt_phone: string; email: string; website: string
  instagram_url: string; linkedin_url: string; other_links: string; address: string; city: string; service_area: string
  industry_id: string; source_id: string; stage_key: string; interest_level: InterestLevel; service_interest: string[]
  requirement: string; estimated_value: string; notes: string; lost_reason: string; owner_id: string; call_priority: '' | '1' | '2' | '3'
  headline: string; company: string
}

const blank: FormState = {
  business_name: '', contact_person: '', phone: '', alt_phone: '', email: '', website: '', instagram_url: '',
  linkedin_url: '', other_links: '', address: '', city: 'Chennai', service_area: '', industry_id: '', source_id: '',
  stage_key: 'new', interest_level: 'unknown', service_interest: [], requirement: '', estimated_value: '', notes: '',
  lost_reason: '', owner_id: '', call_priority: '', headline: '', company: '',
}

function fromLead(l: Lead): FormState {
  return {
    business_name: l.business_name, contact_person: l.contact_person ?? '', phone: l.phone ?? '', alt_phone: l.alt_phone ?? '',
    email: l.email ?? '', website: l.website ?? '', instagram_url: l.instagram_url ?? '', linkedin_url: l.linkedin_url ?? '',
    other_links: l.other_links ?? '', address: l.address ?? '', city: l.city ?? '', service_area: l.service_area ?? '',
    industry_id: l.industry_id ?? '', source_id: l.source_id ?? '', stage_key: l.stage_key, interest_level: l.interest_level,
    service_interest: l.service_interest ?? [], requirement: l.requirement ?? '',
    estimated_value: l.estimated_value_paise != null ? String(l.estimated_value_paise / 100) : '',
    notes: l.notes ?? '', lost_reason: l.lost_reason ?? '', owner_id: l.owner_id ?? '',
    call_priority: l.call_priority ? (String(l.call_priority) as FormState['call_priority']) : '',
    headline: l.headline ?? '', company: l.company ?? '',
  }
}

const optionalUrl = z.string().trim().max(300).refine((v) => !v || /^(https?:\/\/)?[^\s.]+\.[^\s]+$/i.test(v), 'Enter a valid link')
const schema = z.object({
  business_name: z.string().trim().min(1, 'Business or person name is required').max(200),
  phone: z.string().trim().max(40).refine((v) => !v || v.replace(/\D/g, '').length >= 6, 'Phone number looks too short'),
  alt_phone: z.string().trim().max(40),
  email: z.string().trim().max(200).refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email'),
  website: optionalUrl, instagram_url: optionalUrl, linkedin_url: optionalUrl,
  estimated_value: z.string().refine((v) => !v || !Number.isNaN(rupeesToPaise(v) ?? 0), 'Enter an amount in rupees'),
})

const nul = (s: string) => (s.trim() ? s.trim() : null)

export function LeadFormPage() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const toast = useToast()
  const { profile, can } = useAuth()
  const leadQ = useLead(id)
  const { data: industries } = useLookups('industry')
  const { data: sources } = useLookups('lead_source')
  const { data: services } = useLookups('service')
  const { data: lostReasons } = useLookups('lost_reason')
  const { data: stages } = useStages()
  const { data: directory } = useDirectory()
  const save = useSaveLead()

  const [form, setForm] = useState<FormState>(() => ({ ...blank, owner_id: profile?.id ?? '' }))
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([])
  const [checking, setChecking] = useState(false)
  const [confirmDup, setConfirmDup] = useState(false)

  if (leadQ.data && loadedId !== leadQ.data.id) {
    setLoadedId(leadQ.data.id)
    setForm(fromLead(leadQ.data))
  }

  const dupKey = useMemo(
    () => JSON.stringify([form.business_name.trim(), form.city.trim(), form.phone.trim(), form.email.trim(), form.website.trim()]),
    [form.business_name, form.city, form.phone, form.email, form.website],
  )

  // Debounced duplicate check as identifying fields change.
  useEffect(() => {
    const [name, city, phone, email, website] = JSON.parse(dupKey) as string[]
    if (!name && !phone && !email && !website) return
    let cancelled = false
    const t = setTimeout(async () => {
      setChecking(true)
      try {
        const res = await findDuplicates({ business_name: name, city, phone, email, website }, id)
        if (!cancelled) setDuplicates(res)
      } catch {
        // Non-blocking: duplicate warnings must never prevent work.
      } finally {
        if (!cancelled) setChecking(false)
      }
    }, 450)
    return () => { cancelled = true; clearTimeout(t) }
  }, [dupKey, id])

  const activePeople = (directory?.list ?? []).filter((p) => p.status === 'active')
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))
  const bind = (k: keyof FormState) => ({
    value: form[k] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never),
  })

  if (isEdit && leadQ.isLoading) return <PageLoader />
  if (isEdit && leadQ.error) return <ErrorState message={errorMessage(leadQ.error)} onRetry={() => void leadQ.refetch()} />
  if (isEdit && !leadQ.data) return <ErrorState message="Lead not found or you don’t have access." />

  function toValues(): Partial<LeadInput> {
    return {
      business_name: form.business_name.trim(), contact_person: nul(form.contact_person), phone: nul(form.phone),
      alt_phone: nul(form.alt_phone), email: nul(form.email)?.toLowerCase() ?? null, website: nul(form.website),
      instagram_url: nul(form.instagram_url), linkedin_url: nul(form.linkedin_url), other_links: nul(form.other_links),
      address: nul(form.address), city: nul(form.city), service_area: nul(form.service_area),
      industry_id: form.industry_id || null, source_id: form.source_id || null, stage_key: form.stage_key,
      interest_level: form.interest_level, service_interest: form.service_interest, requirement: nul(form.requirement),
      estimated_value_paise: rupeesToPaise(form.estimated_value), notes: nul(form.notes),
      lost_reason: form.stage_key === 'lost' ? nul(form.lost_reason) : null,
      call_priority: form.call_priority ? (Number(form.call_priority) as 1 | 2 | 3) : null,
      ...(leadQ.data?.channel === 'linkedin' ? { headline: nul(form.headline), company: nul(form.company) } : {}),
      ...(isEdit ? {} : { owner_id: form.owner_id || null }),
    }
  }

  async function doSave() {
    setConfirmDup(false)
    setFormError(null)
    try {
      const newId = await save.mutateAsync({ id, values: toValues(), createdBy: profile!.id, duplicates: isEdit ? [] : duplicates })
      toast.success(isEdit ? 'Lead updated' : 'Lead created')
      navigate(`/leads/${newId}`, { replace: true })
    } catch (e) {
      setFormError(errorMessage(e))
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = schema.safeParse(form)
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])))
      setFormError('Please fix the highlighted fields.')
      return
    }
    setErrors({})
    if (!isEdit && duplicates.length) return setConfirmDup(true)
    void doSave()
  }

  const canChooseOwner = !isEdit && can('leads.assign')
  const est = rupeesToPaise(form.estimated_value)

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={isEdit ? `Edit ${leadQ.data?.business_name}` : 'New lead'}
        back={{ to: isEdit ? `/leads/${id}` : '/leads', label: isEdit ? 'Back to lead' : 'Leads' }}
      />
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError message={formError} />

        <Card>
          <CardHeader title="Business" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="Business / person name" required error={errors.business_name} className="sm:col-span-2">
              {(fid, d) => <Input id={fid} aria-describedby={d} invalid={!!errors.business_name} autoFocus={!isEdit} {...bind('business_name')} />}
            </Field>
            {leadQ.data?.channel === 'linkedin' && (
              <>
                <Field label="Headline / what they do" className="sm:col-span-2">{(fid) => <Input id={fid} {...bind('headline')} />}</Field>
                <Field label="Company / practice">{(fid) => <Input id={fid} {...bind('company')} />}</Field>
              </>
            )}
            <Field label="Contact person">{(fid) => <Input id={fid} autoComplete="off" {...bind('contact_person')} />}</Field>
            <Field label="Industry / category">
              {(fid) => (
                <Select id={fid} {...bind('industry_id')}>
                  <option value="">Select…</option>
                  {industries?.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Lead source">
              {(fid) => (
                <Select id={fid} {...bind('source_id')}>
                  <option value="">Select…</option>
                  {sources?.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </Select>
              )}
            </Field>
            {!isEdit && (
              canChooseOwner ? (
                <Field label="Owner">
                  {(fid) => (
                    <Select id={fid} {...bind('owner_id')}>
                      <option value="">Open to anyone (no owner)</option>
                      {activePeople.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                    </Select>
                  )}
                </Field>
              ) : (
                <div className="flex items-end pb-2">
                  <Checkbox label="Assign this lead to me" checked={form.owner_id === profile?.id}
                    onChange={(e) => set('owner_id', e.target.checked ? profile!.id : '')} />
                </div>
              )
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Contact" subtitle={checking ? 'Checking for duplicates…' : 'Phone, email, website and name + city are checked for duplicates.'} />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="Phone" error={errors.phone}>
              {(fid, d) => <Input id={fid} aria-describedby={d} type="tel" inputMode="tel" invalid={!!errors.phone} {...bind('phone')} />}
            </Field>
            <Field label="Alternate phone">{(fid) => <Input id={fid} type="tel" inputMode="tel" {...bind('alt_phone')} />}</Field>
            <Field label="Email" error={errors.email}>
              {(fid, d) => <Input id={fid} aria-describedby={d} type="email" inputMode="email" invalid={!!errors.email} {...bind('email')} />}
            </Field>
            <Field label="Website" error={errors.website}>
              {(fid, d) => <Input id={fid} aria-describedby={d} inputMode="url" placeholder="example.com" invalid={!!errors.website} {...bind('website')} />}
            </Field>
            <Field label="Instagram" error={errors.instagram_url}>
              {(fid, d) => <Input id={fid} aria-describedby={d} inputMode="url" placeholder="instagram.com/…" invalid={!!errors.instagram_url} {...bind('instagram_url')} />}
            </Field>
            <Field label="LinkedIn" error={errors.linkedin_url}>
              {(fid, d) => <Input id={fid} aria-describedby={d} inputMode="url" invalid={!!errors.linkedin_url} {...bind('linkedin_url')} />}
            </Field>
            <Field label="Other links" className="sm:col-span-2">{(fid) => <Input id={fid} placeholder="Google Maps link, directory listing…" {...bind('other_links')} />}</Field>
            <Field label="Address" className="sm:col-span-2">{(fid) => <Input id={fid} {...bind('address')} />}</Field>
            <Field label="City">{(fid) => <Input id={fid} {...bind('city')} />}</Field>
            <Field label="Service area">{(fid) => <Input id={fid} placeholder="e.g. Mylapore, Adyar" {...bind('service_area')} />}</Field>
          </div>
          {duplicates.length > 0 && <div className="px-4 pb-4 sm:px-5 sm:pb-5"><DuplicateWarning matches={duplicates} /></div>}
        </Card>

        <Card>
          <CardHeader title="Opportunity" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="Pipeline stage">
              {(fid) => (
                <Select id={fid} {...bind('stage_key')}>
                  {stages?.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Call priority" hint="Hot leads float to the top when sorting by priority.">
              {(fid, d) => (
                <Select id={fid} aria-describedby={d} {...bind('call_priority')}>
                  <option value="">Not set</option><option value="1">🔥 Hot</option><option value="2">Warm</option><option value="3">Normal</option>
                </Select>
              )}
            </Field>
            <Field label="Interest level">
              {(fid) => (
                <Select id={fid} {...bind('interest_level')}>
                  <option value="unknown">Unknown</option><option value="low">Low</option>
                  <option value="medium">Medium</option><option value="high">High</option>
                </Select>
              )}
            </Field>
            {form.stage_key === 'lost' && (
              <Field label="Lost reason" className="sm:col-span-2">
                {(fid) => (
                  <Select id={fid} {...bind('lost_reason')}>
                    <option value="">Not recorded</option>
                    {lostReasons?.map((x) => <option key={x.id} value={x.label}>{x.label}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-medium text-navy-900">Service interest</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {services?.map((s) => {
                  const on = form.service_interest.includes(s.label)
                  return (
                    <button key={s.id} type="button" aria-pressed={on}
                      onClick={() => set('service_interest', on ? form.service_interest.filter((x) => x !== s.label) : [...form.service_interest, s.label])}
                      className={`h-9 rounded-full px-3 text-sm ring-1 ring-inset ${on ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50'}`}>
                      {s.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <Field label="Business problem / requirement" className="sm:col-span-2">
              {(fid) => <Textarea id={fid} rows={3} {...bind('requirement')} />}
            </Field>
            <Field label="Estimated deal value (₹, optional)" error={errors.estimated_value}
              hint={est && !Number.isNaN(est) ? formatPaise(est) : 'Internal estimate only.'}>
              {(fid, d) => <Input id={fid} aria-describedby={d} inputMode="decimal" invalid={!!errors.estimated_value} {...bind('estimated_value')} />}
            </Field>
            <Field label="Notes" className="sm:col-span-2">{(fid) => <Textarea id={fid} rows={4} {...bind('notes')} />}</Field>
          </div>
        </Card>

        <div className="sticky bottom-20 z-10 flex justify-end gap-2 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" variant="dark" loading={save.isPending}>{isEdit ? 'Save changes' : 'Create lead'}</Button>
        </div>
      </form>

      <Dialog open={confirmDup} onClose={() => setConfirmDup(false)} title="Save despite possible duplicates?"
        description="Duplicates are allowed. Your decision will be recorded with the new lead."
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmDup(false)}>Go back</Button>
          <Button variant="dark" loading={save.isPending} onClick={() => void doSave()}>It’s a separate lead — save</Button>
        </>}>
        <DuplicateWarning matches={duplicates} />
      </Dialog>
    </div>
  )
}
