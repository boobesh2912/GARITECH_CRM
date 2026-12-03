import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, ListChecks } from 'lucide-react'
import { LogManyDialog } from './LogManyDialog'
import { useAuth } from '@/features/auth/AuthProvider'
import { RangePicker } from '@/features/dashboard/RangePicker'
import { downloadCsv, toCsv } from '@/lib/csv'
import { computeRange, type DateRange } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { labelOf, useDirectory, useLookups, useNameOf, useOutcomes } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader, Pagination } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { CallActivity } from '@/types/db'

const PAGE = 50
const INTEREST = ['interested', 'requested_portfolio', 'requested_pricing', 'meeting_booked']
type CallRow = CallActivity & { lead: { id: string; business_name: string } | null }

/** Call activity log — the records behind the dashboard's call metrics. */
export function CallsPage() {
  const { can, profile } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const { data: outcomes } = useOutcomes()
  const { data: reasons } = useLookups('rejection_reason')
  const { data: directory } = useDirectory()
  const nameOf = useNameOf()
  const [page, setPage] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [many, setMany] = useState(false)
  const range: DateRange = useMemo(() => {
    const f = params.get('from'); const t = params.get('to')
    return f && t ? { key: 'custom', from: new Date(f), to: new Date(t), label: 'Selected period' } : computeRange('today')
  }, [params])
  const caller = params.get('caller') ?? ''
  const outcome = params.get('outcome') ?? ''
  const connectedOnly = params.get('connected') === '1'
  const connectedKeys = useMemo(() => (outcomes ?? []).filter((o) => o.is_connected).map((o) => o.key), [outcomes])

  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v); else p.delete(k)
    setParams(p, { replace: true }); setPage(0)
  }

  const build = (cols: string) => {
    let q = supabase.from('call_activities').select(cols, { count: 'exact' })
      .gte('called_at', range.from.toISOString()).lt('called_at', range.to.toISOString())
    if (caller) q = q.eq('caller_id', caller)
    if (outcome === '__interest') q = q.in('outcome_key', INTEREST)
    else if (outcome) q = q.eq('outcome_key', outcome)
    if (connectedOnly) q = q.in('outcome_key', connectedKeys)
    return q.order('called_at', { ascending: false })
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['calls', range.from.toISOString(), range.to.toISOString(), caller, outcome, connectedOnly, page, connectedKeys.length],
    enabled: !connectedOnly || connectedKeys.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await build('*, lead:leads(id, business_name)').range(page * PAGE, page * PAGE + PAGE - 1)
      if (res.error) throw res.error
      return { rows: (res.data ?? []) as unknown as CallRow[], total: res.count ?? 0 }
    },
  })

  async function exportCsv() {
    setExporting(true)
    try {
      const all: CallRow[] = []
      for (let from = 0; from < 50000; from += 1000) {
        const res = await build('*, lead:leads(id, business_name)').range(from, from + 999)
        if (res.error) throw res.error
        all.push(...(res.data as unknown as CallRow[]))
        if ((res.data?.length ?? 0) < 1000) break
      }
      const csv = toCsv(['Called at', 'Lead', 'Caller', 'Outcome', 'Connected', 'Duration (min)', 'Rejection reason', 'Notes', 'Next action', 'Stage before', 'Stage after', 'Lead ID', 'Call ID'],
        all.map((c) => {
          const o = outcomes?.find((x) => x.key === c.outcome_key)
          return [c.called_at, c.lead?.business_name, nameOf(c.caller_id), o?.label ?? c.outcome_key, o?.is_connected ? 'yes' : 'no',
            c.duration_seconds != null ? Math.round(c.duration_seconds / 60) : '', labelOf(reasons, c.rejection_reason_id), c.notes, c.next_action,
            c.stage_before, c.stage_after, c.lead_id, c.id]
        }))
      downloadCsv(`garitech-calls-${new Date().toISOString().slice(0, 10)}.csv`, csv)
      await supabase.rpc('record_client_event', { p_action: 'export.calls', p_details: { rows: all.length } })
      toast.success(`Exported ${all.length} calls`)
    } catch (e) { toast.error(errorMessage(e)) } finally { setExporting(false) }
  }

  const canSeeTeam = can('dashboard.view_team')
  return (
    <div>
      <LogManyDialog open={many} onClose={() => setMany(false)} />
      <PageHeader title="Call activity" subtitle={data ? `${data.total} call attempt${data.total === 1 ? '' : 's'} · ${range.label}` : undefined} back={{ to: '/', label: 'Overview' }}
        actions={<>{can('calls.log') && <Button variant="secondary" onClick={() => setMany(true)}><ListChecks className="size-4" /> Log several calls</Button>}{can('leads.export') && <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Download className="size-4" /> Export</Button>}</>} />
      <Card className="mb-4 flex flex-wrap gap-2 p-3">
        <RangePicker value={range} onChange={(r) => { const p = new URLSearchParams(params); p.set('from', r.from.toISOString()); p.set('to', r.to.toISOString()); setParams(p, { replace: true }); setPage(0) }} />
        <Select aria-label="Caller" className="w-auto min-w-40" value={caller} onChange={(e) => setParam('caller', e.target.value)}>
          <option value="">{canSeeTeam ? 'Everyone' : 'Anyone'}</option>
          <option value={profile!.id}>Me</option>
          {directory?.list.filter((p) => p.id !== profile!.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </Select>
        <Select aria-label="Outcome" className="w-auto min-w-40" value={outcome} onChange={(e) => setParam('outcome', e.target.value)}>
          <option value="">All outcomes</option>
          <option value="__interest">Any interest signal</option>
          {outcomes?.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </Select>
        <Select aria-label="Connection" className="w-auto" value={connectedOnly ? '1' : ''} onChange={(e) => setParam('connected', e.target.value)}>
          <option value="">Connected & not</option>
          <option value="1">Connected only</option>
        </Select>
      </Card>
      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : !data?.rows.length ? (
          <EmptyState title="No calls here (yet) 📞" description="Try a wider date range or different filters." />
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {data.rows.map((c) => {
                const o = outcomes?.find((x) => x.key === c.outcome_key)
                return (
                  <li key={c.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/leads/${c.lead_id}`} className="font-medium text-navy-950 hover:underline">{c.lead?.business_name ?? 'Lead'}</Link>
                      <Badge tone={o?.is_connected ? 'green' : 'neutral'}>{o?.label ?? c.outcome_key}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(c.called_at)} · {nameOf(c.caller_id)}{c.rejection_reason_id ? ` · ${labelOf(reasons, c.rejection_reason_id)}` : ''}</p>
                    {c.notes && <p className="mt-1 line-clamp-2 text-sm text-slate-700">{c.notes}</p>}
                  </li>
                )
              })}
            </ul>
            <Pagination page={page} pageSize={PAGE} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  )
}
