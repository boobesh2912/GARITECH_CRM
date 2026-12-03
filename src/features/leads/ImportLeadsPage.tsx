import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, FileUp } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { parseCsv } from '@/lib/csv'
import { errorMessage } from '@/lib/errors'
import { normalizePhone } from '@/lib/normalize'
import { stageInChannel, useDirectory, useLookups, useStages } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardHeader, PageHeader } from '@/components/ui/display'
import { Checkbox, Field, FormError, Select } from '@/components/ui/form'
import type { LookupValue } from '@/types/db'
import { MATCH_LABELS } from './labels'
import { FIELDS, guessMapping, matchStage, parseCount, parsePriority, parseRating, placeIdFromMaps, type FieldKey } from './importMapping'

interface Row {
  index: number
  values: Partial<Record<FieldKey, string>>
  errors: string[]
  fileDuplicateOf: number | null
  dbMatches: Array<{ id: string; business_name: string; city: string | null; match_reasons: string[] }>
  include: boolean
}

function matchLookup(list: LookupValue[] | undefined, value: string | undefined) {
  if (!value || !list) return null
  const v = value.trim().toLowerCase()
  return list.find((x) => x.label.toLowerCase() === v)?.id ?? list.find((x) => x.label.toLowerCase().includes(v) || v.includes(x.label.toLowerCase()))?.id ?? null
}

export function ImportLeadsPage() {
  const { profile, can } = useAuth()
  const [params] = useSearchParams()
  const channel: 'call' | 'linkedin' = params.get('channel') === 'linkedin' ? 'linkedin' : 'call'
  const qc = useQueryClient()
  const { data: stages } = useStages()
  const { data: industries } = useLookups('industry')
  const { data: sources } = useLookups('lead_source')
  const { data: directory } = useDirectory()
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<string[][] | null>(null)
  const [mapping, setMapping] = useState<Record<FieldKey, number | -1> | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [defaultSource, setDefaultSource] = useState('')
  const [stageChoice, setStageChoice] = useState('')
  const defaultStage = stageChoice || (channel === 'linkedin' ? 'li_found' : 'ready_to_call')
  const linkedInSource = sources?.find((x) => x.label === 'LinkedIn Sales Navigator')?.id ?? ''
  const [owner, setOwner] = useState<string>(profile!.id)
  const [sampleOnly, setSampleOnly] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ imported: number; skipped: number } | null>(null)

  const headers = table?.[0] ?? []
  const dataRows = useMemo(() => table?.slice(1) ?? [], [table])

  async function onFile(file: File) {
    setError(null); setRows(null); setResult(null)
    if (file.size > 5 * 1024 * 1024) return setError('File is larger than 5 MB. Split it into smaller files.')
    const text = await file.text()
    const parsed = parseCsv(text)
    if (parsed.length < 2) return setError('The file needs a header row and at least one data row.')
    if (parsed.length > 5001) return setError('Import up to 5,000 rows at a time.')
    setFileName(file.name)
    setTable(parsed)
    setMapping(guessMapping(parsed[0]!))
  }

  async function analyse() {
    if (!mapping) return
    if (mapping.business_name === -1) return setError('Map the “Business / person name” column first.')
    setBusy(true); setError(null)
    try {
      const seenPhones = new Map<string, number>()
      const built: Row[] = dataRows.map((cells, i) => {
        const values: Row['values'] = {}
        for (const f of FIELDS) {
          const idx = mapping[f.key]
          if (idx !== -1) values[f.key] = (cells[idx] ?? '').trim()
        }
        const errors: string[] = []
        if (!values.business_name) errors.push('Missing name')
        if (values.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) errors.push('Invalid email')
        const ph = normalizePhone(values.phone)
        let fileDuplicateOf: number | null = null
        if (ph) { if (seenPhones.has(ph)) fileDuplicateOf = seenPhones.get(ph)!; else seenPhones.set(ph, i) }
        return { index: i, values, errors, fileDuplicateOf, dbMatches: [], include: errors.length === 0 && fileDuplicateOf === null }
      })
      for (let start = 0; start < built.length; start += 500) {
        const chunk = built.slice(start, start + 500)
        const { data, error } = await supabase.rpc('check_import_duplicates', {
          p_rows: chunk.map((r) => ({ business_name: r.values.business_name, city: r.values.city, phone: r.values.phone, email: r.values.email, website: r.values.website, linkedin: r.values.linkedin_url })),
        })
        if (error) throw error
        for (const m of data as Array<{ row_index: number; matches: Row['dbMatches'] }>) {
          const row = chunk[m.row_index]
          if (row && m.matches.length) { row.dbMatches = m.matches; row.include = false }
        }
      }
      setRows(built)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    if (!rows) return
    let selected = rows.filter((r) => r.include && r.errors.length === 0)
    if (sampleOnly) selected = selected.slice(0, 10)
    if (!selected.length) return setError('No rows selected to import.')
    setBusy(true); setError(null)
    try {
      const { data: batch, error: bErr } = await supabase.from('lead_import_batches')
        .insert({ file_name: fileName, total_rows: rows.length, created_by: profile!.id }).select('id').single()
      if (bErr) throw bErr
      let imported = 0
      for (let start = 0; start < selected.length; start += 200) {
        const chunk = selected.slice(start, start + 200)
        const payload = chunk.map((r) => {
          const v = r.values
          return {
            business_name: (v.business_name || v.company)!, contact_person: v.contact_person || (channel === 'linkedin' ? v.business_name : null) || null, phone: v.phone || null,
            alt_phone: v.alt_phone || null, email: v.email?.toLowerCase() || null, website: v.website || null,
            instagram_url: v.instagram_url || null, linkedin_url: v.linkedin_url || null, address: v.address || null,
            city: v.city || null, service_area: v.service_area || null,
            industry_id: matchLookup(industries, v.industry),
            source_id: matchLookup(sources, v.source) ?? (defaultSource || (channel === 'linkedin' ? linkedInSource : '') || null),
            requirement: v.requirement || null, notes: v.notes || null,
            owner_id: owner || null, created_by: profile!.id, import_batch_id: batch.id,
            channel, stage_key: matchStage(v.stage, (stages ?? []).filter((x) => stageInChannel(x, channel))) ?? defaultStage,
            headline: v.headline || null, company: v.company || null,
            call_priority: parsePriority(v.priority), call_order: (() => { const n = parseCount(v.call_order, 99); return n && n > 0 ? n : null })(),
            rating: parseRating(v.rating), review_count: parseCount(v.review_count),
            maps_url: v.maps_url || null, place_id: placeIdFromMaps(v.maps_url), external_id: v.external_id || null,
          }
        })
        const { data: inserted, error } = await supabase.from('leads').insert(payload).select('id')
        if (error) throw error
        imported += inserted.length
        const decisions = chunk.map((r, i) => ({ r, id: inserted[i]?.id })).filter((x) => x.r.dbMatches.length && x.id)
        if (decisions.length) {
          await supabase.from('lead_duplicate_decisions').insert(decisions.map((d) => ({
            lead_id: d.id!, matched_lead_ids: d.r.dbMatches.map((m) => m.id),
            match_reasons: [...new Set(d.r.dbMatches.flatMap((m) => m.match_reasons))], decided_by: profile!.id,
          })))
        }
      }
      await supabase.from('lead_import_batches').update({ imported_rows: imported, skipped_rows: rows.length - imported }).eq('id', batch.id)
      setResult({ imported, skipped: rows.length - imported })
      void qc.invalidateQueries({ queryKey: ['leads'] })
    } catch (e) {
      setError(`${errorMessage(e)} Rows imported before the error remain saved; check the lead list before retrying.`)
    } finally {
      setBusy(false)
    }
  }

  if (!can('leads.import')) {
    return <Card className="p-6 text-sm text-slate-700">You don’t have permission to import leads.</Card>
  }

  const counts = rows ? {
    ok: rows.filter((r) => !r.errors.length && !r.dbMatches.length && r.fileDuplicateOf === null).length,
    dup: rows.filter((r) => r.dbMatches.length || r.fileDuplicateOf !== null).length,
    err: rows.filter((r) => r.errors.length).length,
    selected: rows.filter((r) => r.include && !r.errors.length).length,
  } : null

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title={channel === 'linkedin' ? 'Import LinkedIn prospects' : 'Import leads'} back={{ to: channel === 'linkedin' ? '/linkedin' : '/leads', label: channel === 'linkedin' ? 'LinkedIn outreach' : 'Leads' }}
        subtitle="Upload a CSV exported from Google Sheets (File → Download → CSV). Map the columns, review duplicates, then import." />
      <FormError message={error} />

      {result ? (
        <Card className="p-6">
          <CheckCircle2 className="size-8 text-emerald-600" />
          <p className="mt-3 font-medium text-navy-950">Imported {result.imported} lead{result.imported === 1 ? '' : 's'}; {result.skipped} row{result.skipped === 1 ? '' : 's'} not imported.</p>
          <p className="mt-1 text-sm text-slate-600">{sampleOnly ? 'This was a sample import. Check the records, then import the rest (already-imported rows will show as duplicates).' : 'Review the imported leads in the list.'}</p>
          <div className="mt-4 flex gap-2">
            <ButtonLink to="/leads" variant="dark">View leads</ButtonLink>
            <Button variant="secondary" onClick={() => { setResult(null); setRows(null); setTable(null); setMapping(null) }}>Import another file</Button>
          </div>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader title="1. Choose file" />
            <div className="p-4 sm:p-5">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center hover:bg-slate-50">
                <FileUp className="size-8 text-navy-700" aria-hidden />
                <span className="text-sm font-medium text-navy-900">{fileName || 'Select a .csv file'}</span>
                <span className="text-xs text-slate-500">{table ? `${dataRows.length} data rows detected` : 'Up to 5,000 rows, 5 MB'}</span>
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f) }} />
              </label>
            </div>
          </Card>

          {mapping && (
            <Card>
              <CardHeader title="2. Map columns" subtitle="We guessed from your headers — check each one." />
              <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
                {FIELDS.map((f) => (
                  <Field key={f.key} label={f.label} required={'required' in f && f.required}>
                    {(id) => (
                      <Select id={id} value={mapping[f.key]} onChange={(e) => { setMapping({ ...mapping, [f.key]: Number(e.target.value) }); setRows(null) }}>
                        <option value={-1}>— Not imported —</option>
                        {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                      </Select>
                    )}
                  </Field>
                ))}
                <Field label="Default source (when blank)">
                  {(id) => (
                    <Select id={id} value={defaultSource} onChange={(e) => setDefaultSource(e.target.value)}>
                      <option value="">None</option>
                      {sources?.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Stage after import" hint={channel === 'linkedin' ? 'Where they start on the LinkedIn board.' : 'Ready to Call = they appear in the call queue.'}>
                  {(id, d) => (
                    <Select id={id} aria-describedby={d} value={defaultStage} onChange={(e) => setStageChoice(e.target.value)}>
                      {(stages ?? []).filter((x) => stageInChannel(x, channel)).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Owner of imported leads">
                  {(id) => (
                    <Select id={id} value={owner} onChange={(e) => setOwner(e.target.value)}>
                      <option value={profile!.id}>Me</option>
                      <option value="">Open to anyone (no owner)</option>
                      {can('leads.assign') && directory?.list.filter((p) => p.status === 'active' && p.id !== profile!.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
              <div className="flex justify-end border-t border-slate-100 px-4 py-3">
                <Button variant="dark" loading={busy && !rows} onClick={() => void analyse()}>Check rows & duplicates</Button>
              </div>
            </Card>
          )}

          {rows && counts && (
            <Card>
              <CardHeader title="3. Review"
                subtitle={`${counts.ok} new · ${counts.dup} possible duplicates (skipped unless you tick them) · ${counts.err} with errors`} />
              <div className="max-h-[60vh] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-white text-xs text-slate-500 uppercase shadow-sm">
                    <tr><th className="px-3 py-2">Import</th><th className="px-3 py-2">#</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">City</th><th className="px-3 py-2">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.index} className={r.errors.length ? 'bg-red-50/40' : r.dbMatches.length || r.fileDuplicateOf !== null ? 'bg-amber-50/40' : ''}>
                        <td className="px-3 py-2">
                          <input type="checkbox" aria-label={`Import row ${r.index + 2}`} className="size-4 accent-navy-800" disabled={r.errors.length > 0} checked={r.include}
                            onChange={(e) => setRows(rows.map((x) => x.index === r.index ? { ...x, include: e.target.checked } : x))} />
                        </td>
                        <td className="px-3 py-2 text-slate-500">{r.index + 2}</td>
                        <td className="px-3 py-2 font-medium text-navy-950">{r.values.business_name || '—'}</td>
                        <td className="px-3 py-2">{r.values.phone || '—'}</td>
                        <td className="px-3 py-2">{r.values.city || '—'}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {r.errors.map((e) => <Badge key={e} tone="red">{e}</Badge>)}
                            {r.fileDuplicateOf !== null && <Badge tone="amber">Same phone as row {r.fileDuplicateOf + 2}</Badge>}
                            {r.dbMatches.slice(0, 2).map((m) => (
                              <Link key={m.id} to={`/leads/${m.id}`} target="_blank" rel="noopener">
                                <Badge tone="amber">{m.match_reasons.map((x) => MATCH_LABELS[x] ?? x).join(', ')}: {m.business_name}</Badge>
                              </Link>
                            ))}
                            {!r.errors.length && !r.dbMatches.length && r.fileDuplicateOf === null && <Badge tone="green">New</Badge>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <Checkbox label="Import a 10-row sample first (recommended)" checked={sampleOnly} onChange={(e) => setSampleOnly(e.target.checked)} />
                <Button variant="dark" loading={busy} onClick={() => void runImport()}>
                  Import {sampleOnly ? Math.min(10, counts.selected) : counts.selected} lead{counts.selected === 1 ? '' : 's'}
                </Button>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
