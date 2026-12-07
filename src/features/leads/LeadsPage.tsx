import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CategoryOverview } from './CategoryOverview'
import { CalledDialog } from '@/features/calls/CalledDialog'
import { useLastCalls, type LastCall } from '@/features/calls/api'
import { Download, Filter, KanbanSquare, List, Phone, Plus, Search, Star, Upload } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { downloadCsv, toCsv } from '@/lib/csv'
import { computeRange, isPast } from '@/lib/dates'
import { LinkedInStats } from './LinkedInStats'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatRelative } from '@/lib/format'
import { telHref } from '@/lib/normalize'
import { labelOf, stageInChannel, useDirectory, useLookups, useNameOf, useOutcomes, useStages } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader, Pagination } from '@/components/ui/display'
import { Kanban, type KanbanColumn } from '@/components/ui/Kanban'
import { Input, Select } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { BOARD_LIMIT, buildLeadQuery, emptyLeadFilters, LEADS_PAGE_SIZE, useLeadBoard, useLeads, useMoveLeadStage, type LeadFilters, type LeadListRow } from './api'
import { CallPriorityBadge, StageBadge } from './ui'

type View = 'list' | 'board'
function useFilters(fixedChannel: 'call' | 'linkedin'): [LeadFilters, (f: Partial<LeadFilters>) => void, number, (p: number) => void, View, (v: View) => void] {
  const [params, setParams] = useSearchParams()
  const filters: LeadFilters = {
    search: params.get('q') ?? '',
    stage: params.get('stage') ?? '',
    owner: params.get('owner') ?? '',
    source: params.get('source') ?? '',
    industry: params.get('industry') ?? '',
    followUp: (params.get('followUp') as LeadFilters['followUp']) ?? '',
    priority: (params.get('priority') as LeadFilters['priority']) ?? '',
    calledBy: params.get('calledBy') ?? '',
    lastOutcome: params.get('lastOutcome') ?? '',
    called: (params.get('called') as LeadFilters['called']) ?? '',
    channel: fixedChannel ?? ((params.get('channel') as LeadFilters['channel']) ?? ''),
    sort: params.get('sort') === 'priority' ? 'priority' : 'new',
    archived: params.get('archived') === '1',
  }
  const page = Number(params.get('page') ?? 0) || 0
  const update = (f: Partial<LeadFilters>) => {
    const next = { ...filters, ...f }
    const p = new URLSearchParams()
    if (next.search) p.set('q', next.search)
    if (next.stage) p.set('stage', next.stage)
    if (next.owner) p.set('owner', next.owner)
    if (next.source) p.set('source', next.source)
    if (next.industry) p.set('industry', next.industry)
    if (next.followUp) p.set('followUp', next.followUp)
    if (next.priority) p.set('priority', next.priority)
    if (next.calledBy) p.set('calledBy', next.calledBy)
    if (next.lastOutcome) p.set('lastOutcome', next.lastOutcome)
    if (next.called) p.set('called', next.called)
    if (!fixedChannel && next.channel) p.set('channel', next.channel)
    if (params.get('view') === 'list') p.set('view', 'list')
    if (next.sort === 'priority') p.set('sort', 'priority')
    if (params.get('view') === 'board') p.set('view', 'board')
    if (next.archived) p.set('archived', '1')
    setParams(p, { replace: true })
  }
  const setPage = (n: number) => {
    const p = new URLSearchParams(params)
    if (n) p.set('page', String(n)); else p.delete('page')
    setParams(p, { replace: true })
  }
  const defaultView: View = fixedChannel === 'linkedin' ? 'board' : 'list'
  const view: View = params.get('view') === 'board' ? 'board' : params.get('view') === 'list' ? 'list' : defaultView
  const setView = (v: View) => {
    const p = new URLSearchParams(params)
    p.set('view', v)
    p.delete('page')
    setParams(p, { replace: true })
  }
  return [filters, update, page, setPage, view, setView]
}

function FollowUpCell({ at }: { at: string | null }) {
  if (!at) return <span className="text-slate-400">—</span>
  const overdue = isPast(at)
  return <span className={overdue ? 'font-medium text-red-700' : 'text-slate-700'}>{overdue ? 'Overdue · ' : ''}{formatDateTime(at)}</span>
}

export function LeadsPage({ channel }: { channel?: 'linkedin' } = {}) {
  const isLinkedIn = channel === 'linkedin'
  const { profile, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [filters, setFilters, page, setPage, view, setView] = useFilters(channel ?? 'call')
  const [searchDraft, setSearchDraft] = useState(filters.search)
  const [showFilters, setShowFilters] = useState(Boolean(filters.stage || filters.owner || filters.source || filters.industry || filters.followUp || filters.priority || filters.calledBy || filters.lastOutcome || filters.called || filters.archived))
  const [exporting, setExporting] = useState(false)
  const today = useMemo(() => computeRange('today'), [])
  const dayBounds = { start: today.from.toISOString(), end: today.to.toISOString() }
  const listQ = useLeads(filters, page, profile!.id, dayBounds)
  const boardQ = useLeadBoard(filters, profile!.id, dayBounds, view === 'board')
  const { data, isLoading, error, refetch, isFetching } = view === 'board' ? boardQ : listQ
  const moveStage = useMoveLeadStage()
  const [calledLead, setCalledLead] = useState<LeadListRow | null>(null)
  const lastCalls = useLastCalls((view === 'list' ? (listQ.data?.rows ?? []) : []).map((r) => r.id))
  const { data: stages } = useStages()
  const channelStages = (stages ?? []).filter((s) => !filters.channel || stageInChannel(s, filters.channel))
  const { data: sources } = useLookups('lead_source')
  const { data: industries } = useLookups('industry')
  const { data: outcomes } = useOutcomes()
  const { data: directory } = useDirectory()
  const nameOf = useNameOf()
  const activeFilterCount = [filters.stage, filters.owner, filters.source, filters.industry, filters.followUp, filters.priority, filters.calledBy, filters.lastOutcome, filters.called, filters.archived ? '1' : ''].filter(Boolean).length

  async function exportCsv() {
    setExporting(true)
    try {
      const all: Record<string, unknown>[] = []
      for (let from = 0; from < 20000; from += 1000) {
        const res = await buildLeadQuery(filters, profile!.id, dayBounds, '*').order('created_at', { ascending: false }).range(from, from + 999)
        if (res.error) throw res.error
        all.push(...(res.data as unknown as Record<string, unknown>[]))
        if ((res.data?.length ?? 0) < 1000) break
      }
      const headers = ['Business', 'Contact person', 'Phone', 'Alt phone', 'Email', 'Website', 'Instagram', 'LinkedIn', 'Address', 'City',
        'Service area', 'Industry', 'Source', 'Stage', 'Interest', 'Service interest', 'Requirement', 'Estimated value (INR)', 'Owner',
        'Created by', 'Created at', 'Last contacted', 'Next follow-up', 'Do not contact', 'Lost reason', 'Notes', 'Lead ID']
      const rows = all.map((l) => [
        l.business_name, l.contact_person, l.phone, l.alt_phone, l.email, l.website, l.instagram_url, l.linkedin_url, l.address, l.city,
        l.service_area, labelOf(industries, l.industry_id as string), labelOf(sources, l.source_id as string), labelOf(stages, l.stage_key as string),
        l.interest_level, l.service_interest, l.requirement, l.estimated_value_paise != null ? Number(l.estimated_value_paise) / 100 : '',
        nameOf(l.owner_id as string), nameOf(l.created_by as string), l.created_at, l.last_contacted_at, l.next_follow_up_at,
        l.do_not_contact ? 'yes' : 'no', l.lost_reason, l.notes, l.id,
      ])
      downloadCsv(`garitech-leads-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows))
      await supabase.rpc('record_client_event', { p_action: 'export.leads', p_details: { rows: rows.length, filters } })
      toast.success(`Exported ${rows.length} leads`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setExporting(false)
    }
  }

  const rows = data?.rows ?? []
  return (
    <div>
      <PageHeader
        title={isLinkedIn ? 'LinkedIn outreach 🤝' : 'Sales CRM · Calling leads 📞'}
        subtitle={data ? `${data.total} ${filters.archived ? 'archived ' : ''}lead${data.total === 1 ? '' : 's'}${activeFilterCount || filters.search ? ' match your filters' : ''}` : 'Leads and prospects'}
        actions={<>
          {can('leads.import') && <ButtonLink to={isLinkedIn ? '/leads/import?channel=linkedin' : '/leads/import'} variant="secondary"><Upload className="size-4" /> Import</ButtonLink>}
          {can('leads.export') && <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Download className="size-4" /> Export</Button>}
          {can('leads.create') && <ButtonLink to={isLinkedIn ? '/linkedin/new' : '/leads/new'}><Plus className="size-4" /> {isLinkedIn ? 'Add prospect' : 'New lead'}</ButtonLink>}
        </>}
      />

      <Card className="mb-4 p-3">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setFilters({ search: searchDraft.trim() }) }} role="search">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Search leads" placeholder="Search name, contact, city, email or phone" className="pl-9" value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)} onBlur={() => searchDraft.trim() !== filters.search && setFilters({ search: searchDraft.trim() })} />
          </div>
          <div role="radiogroup" aria-label="View" className="hidden shrink-0 rounded-lg bg-slate-100 p-1 sm:inline-flex">
            {([['list', List, 'List'], ['board', KanbanSquare, 'Board']] as const).map(([v, Icon, label]) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium ${view === v ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'}`}>
                <Icon className="size-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <Button variant={showFilters ? 'dark' : 'secondary'} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
            <Filter className="size-4" /> <span className="hidden sm:inline">Filters</span>
            {activeFilterCount > 0 && <span className="rounded bg-brand-400 px-1.5 text-xs text-navy-950">{activeFilterCount}</span>}
          </Button>
        </form>
        {showFilters && (
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <Select aria-label="Stage" value={filters.stage} onChange={(e) => setFilters({ stage: e.target.value })}>
              <option value="">All stages</option>
              {channelStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
            <Select aria-label="Owner" value={filters.owner} onChange={(e) => setFilters({ owner: e.target.value })}>
              <option value="">Any owner</option>
              <option value="me">My leads</option>
              <option value="unassigned">Open to anyone</option>
              {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
            <Select aria-label="Follow-up" value={filters.followUp} onChange={(e) => setFilters({ followUp: e.target.value as LeadFilters['followUp'] })}>
              <option value="">Any follow-up</option>
              <option value="overdue">Follow-up overdue</option>
              <option value="today">Follow-up today</option>
              <option value="none">No follow-up set</option>
            </Select>
            <Select aria-label="Called status" value={filters.called} onChange={(e) => setFilters({ called: e.target.value as LeadFilters['called'] })}>
              <option value="">Called or not</option>
              <option value="never">Never called</option>
              <option value="yes">Already called</option>
            </Select>
            <Select aria-label="Last called by" value={filters.calledBy} onChange={(e) => setFilters({ calledBy: e.target.value })}>
              <option value="">Last called by anyone</option>
              {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
            <Select aria-label="Last outcome" value={filters.lastOutcome} onChange={(e) => setFilters({ lastOutcome: e.target.value })}>
              <option value="">Any last outcome</option>
              <option value="__ask">Needs action (pricing, portfolio, call back…)</option>
              {outcomes?.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
            <Select aria-label="Source" value={filters.source} onChange={(e) => setFilters({ source: e.target.value })}>
              <option value="">All sources</option>
              {sources?.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
            <Select aria-label="Industry" value={filters.industry} onChange={(e) => setFilters({ industry: e.target.value })}>
              <option value="">All industries</option>
              {industries?.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
            <Select aria-label="Priority" value={filters.priority} onChange={(e) => setFilters({ priority: e.target.value as LeadFilters['priority'] })}>
              <option value="">Any priority</option>
              <option value="1">🔥 Hot</option><option value="2">Warm</option><option value="3">Normal</option>
            </Select>
            {view === 'list' && (
              <Select aria-label="Sort" value={filters.sort} onChange={(e) => setFilters({ sort: e.target.value as LeadFilters['sort'] })}>
                <option value="new">Newest first</option><option value="priority">Hottest first (call order)</option>
              </Select>
            )}
            <Select aria-label="Archived" value={filters.archived ? '1' : ''} onChange={(e) => setFilters({ archived: e.target.value === '1' })}>
              <option value="">Active leads</option>
              <option value="1">Archived leads</option>
            </Select>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" className="col-span-2 justify-self-start md:col-span-1" onClick={() => setFilters({ ...emptyLeadFilters, search: filters.search })}>
                Clear filters
              </Button>
            )}
          </div>
        )}
      </Card>

      {isLinkedIn && <LinkedInStats />}
      {!isLinkedIn && <CategoryOverview selected={filters.industry} onSelect={(id) => setFilters({ industry: id })} />}

      <div role="radiogroup" aria-label="View" className="mb-3 inline-flex rounded-lg bg-slate-200/60 p-1 sm:hidden">
        {([['list', 'List'], ['board', 'Board']] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
            className={`h-8 rounded-md px-4 text-sm font-medium ${view === v ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'}`}>{label}</button>
        ))}
      </div>

      {view === 'board' && (
        isLoading ? <PageLoader /> : error ? <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card> : (
          <>
            {(data?.total ?? 0) > BOARD_LIMIT && (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                Showing the first {BOARD_LIMIT} of {data?.total} leads. Use filters (priority, owner, stage) to focus the board.
              </p>
            )}
            <LeadBoard rows={rows} nameOf={nameOf} stages={channelStages} canMoveAny={can('leads.edit_all')} meId={profile!.id}
              onMove={async (id, stage) => {
                try { await moveStage.mutateAsync({ id, stage }); toast.success('Moved') }
                catch (e) { toast.error(errorMessage(e)); throw e }
              }} />
          </>
        )
      )}

      {view === 'list' && <Card className={isFetching && !isLoading ? 'opacity-70 transition-opacity' : ''}>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : rows.length === 0 ? (
          <EmptyState
            title={filters.search || activeFilterCount ? 'No leads match 🔍' : 'No leads yet… yet 👀'}
            description={filters.search || activeFilterCount ? 'Try a different search or clear the filters.' : 'Add your first prospect or import your existing lead sheet.'}
            action={can('leads.create') && !filters.search && !activeFilterCount ? <ButtonLink to="/leads/new"><Plus className="size-4" /> New lead</ButtonLink> : undefined}
          />
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((l) => <LeadCard key={l.id} lead={l} ownerName={nameOf(l.owner_id)} last={lastCalls.data?.get(l.id)} lastName={nameOf(lastCalls.data?.get(l.id)?.caller_id)} onCalled={can('calls.log') && !isLinkedIn ? () => setCalledLead(l) : undefined} />)}
            </ul>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th scope="col" className="px-4 py-3">Lead</th>
                    <th scope="col" className="px-4 py-3">Stage</th>
                    <th scope="col" className="px-4 py-3">Owner</th>
                    <th scope="col" className="px-4 py-3">Last called by</th>
                    <th scope="col" className="px-4 py-3">Next follow-up</th>
                    <th scope="col" className="px-4 py-3">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((l) => (
                    <tr key={l.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/leads/${l.id}`)}>
                      <td className="px-4 py-3">
                        <Link to={`/leads/${l.id}`} className="font-medium text-navy-950 hover:underline" onClick={(e) => e.stopPropagation()}>{l.business_name}</Link>
                        <div className="text-xs text-slate-500">{(l.channel === 'linkedin' ? [l.headline, l.company] : [l.contact_person, l.city]).filter(Boolean).join(' · ') || '—'}
                          {l.channel !== 'linkedin' && telHref(l.phone) && !l.do_not_contact && <>{(l.contact_person || l.city) && ' · '}<a href={telHref(l.phone)!} onClick={(e) => e.stopPropagation()} className="font-medium text-emerald-700 hover:underline">📞 {l.phone}</a></>}</div>
                        <div className="mt-1 flex flex-wrap gap-1"><CallPriorityBadge priority={l.call_priority} />{l.do_not_contact && <Badge tone="red">Do not contact</Badge>}</div>
                      </td>
                      <td className="px-4 py-3"><StageBadge stageKey={l.stage_key} /></td>
                      <td className="px-4 py-3 text-slate-700">{l.owner_id ? nameOf(l.owner_id) : <span className="text-slate-400">Open to anyone</span>}</td>
                      <td className="px-4 py-3 text-slate-700" onClick={(e) => e.stopPropagation()}>
                        {lastCalls.data?.get(l.id) ? <CalledBy last={lastCalls.data.get(l.id)} name={nameOf(lastCalls.data.get(l.id)!.caller_id)} /> : l.last_contacted_at ? formatRelative(l.last_contacted_at) : <span className="text-slate-400">Never</span>}
                        {can('calls.log') && !isLinkedIn && !l.do_not_contact && <button type="button" onClick={() => setCalledLead(l)} className="mt-1 block rounded-full bg-navy-900 px-3 py-1 text-xs font-medium text-white hover:bg-navy-800">✓ I called</button>}
                      </td>
                      <td className="px-4 py-3"><FollowUpCell at={l.next_follow_up_at} /></td>
                      <td className="px-4 py-3 text-slate-500">{formatDate(l.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={LEADS_PAGE_SIZE} total={data?.total ?? 0} onPage={setPage} />
          </>
        )}
      </Card>}
      <CalledDialog lead={calledLead} onClose={() => setCalledLead(null)} />
    </div>
  )
}

function CalledBy({ last, name }: { last?: LastCall; name: string }) {
  if (!last) return null
  const label = last.outcome_key.replace(/_/g, ' ')
  return <p className="text-xs text-slate-600">📞 <strong>{name}</strong> · {formatRelative(last.called_at)} <span className="text-slate-400">({label})</span></p>
}

function LeadBoard({ rows, nameOf, stages, canMoveAny, meId, onMove }: {
  rows: LeadListRow[]; nameOf: (id: string | null | undefined) => string; stages: Array<{ key: string; label: string }>
  canMoveAny: boolean; meId: string; onMove: (id: string, stage: string) => Promise<void>
}) {
  const ACCENT: Record<string, string> = { won: 'bg-emerald-500', lost: 'bg-red-500', interested: 'bg-brand-500', qualified: 'bg-violet-500', meeting_booked: 'bg-violet-500' }
  const columns: KanbanColumn[] = stages.map((s) => ({ key: s.key, label: s.label, accent: ACCENT[s.key] }))
  return (
    <Kanban
      columns={columns}
      items={rows}
      getId={(l) => l.id}
      getColumn={(l) => l.stage_key}
      canMove={(l) => canMoveAny || l.owner_id === meId}
      onMove={(l, to) => onMove(l.id, to)}
      emptyText="No leads in this stage"
      renderCard={(l) => (
        <div>
          <Link to={`/leads/${l.id}`} draggable={false} className="block text-sm font-medium text-navy-950 hover:underline">{l.business_name}</Link>
          <p className="mt-0.5 truncate text-xs text-slate-500">{l.channel === 'linkedin' ? (l.headline ?? l.company ?? '—') : ([l.service_area ?? l.city, l.contact_person].filter(Boolean).join(' · ') || '—')}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <CallPriorityBadge priority={l.call_priority} />
            {l.rating != null && <span className="inline-flex items-center gap-0.5 text-xs text-slate-600"><Star className="size-3 fill-brand-400 text-brand-500" aria-hidden />{l.rating.toFixed(1)}{l.review_count != null && <span className="text-slate-400"> ({l.review_count})</span>}</span>}
            {l.do_not_contact && <Badge tone="red">DNC</Badge>}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-slate-500">{l.owner_id ? nameOf(l.owner_id) : 'Open to anyone'}</span>
            {l.next_follow_up_at && <FollowUpCell at={l.next_follow_up_at} />}
          </div>
        </div>
      )}
    />
  )
}

function LeadCard({ lead: l, ownerName, last, lastName, onCalled }: { lead: LeadListRow; ownerName: string; last?: LastCall; lastName: string; onCalled?: () => void }) {
  const tel = telHref(l.phone)
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Link to={`/leads/${l.id}`} className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-navy-950">{l.business_name}</span>
          <StageBadge stageKey={l.stage_key} />
          <CallPriorityBadge priority={l.call_priority} />
          {l.do_not_contact && <Badge tone="red">DNC</Badge>}
        </div>
        <p className="mt-0.5 truncate text-xs text-slate-500">{(l.channel === 'linkedin' ? [l.headline] : [l.contact_person, l.city]).filter(Boolean).join(' · ') || '—'} · {l.owner_id ? ownerName : 'Open to anyone'}</p>
        <p className="mt-1 text-xs"><FollowUpCell at={l.next_follow_up_at} /></p>
        <CalledBy last={last} name={lastName} />
      </Link>
      <div className="flex flex-col items-center gap-1.5">
        {tel && !l.do_not_contact && (
          <a href={tel} className="rounded-full bg-emerald-50 p-3 text-emerald-700 ring-1 ring-emerald-200" aria-label={`Call ${l.business_name}`}>
            <Phone className="size-5" />
          </a>
        )}
        {onCalled && !l.do_not_contact && <button type="button" onClick={onCalled} className="rounded-full bg-navy-900 px-2.5 py-1 text-[11px] font-medium text-white">I called</button>}
      </div>
    </li>
  )
}
