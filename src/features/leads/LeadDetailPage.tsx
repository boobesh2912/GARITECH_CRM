import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, CalendarPlus, ExternalLink, MessageCircle, Pencil, Phone, PhoneCall, Receipt, Send, UserCog } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { LogOutreachDialog } from './LogOutreachDialog'
import { AddFollowUpDialog, FollowUpActionDialog } from '@/features/follow-ups/dialogs'
import { isPast } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatPaise, formatRelative, humanize } from '@/lib/format'
import { ensureUrl, telHref, whatsappHref } from '@/lib/normalize'
import { labelOf, useDirectory, useLookups, useNameOf, useOutcomes, useStages } from '@/lib/queries'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardHeader, DescriptionList, EmptyState, ErrorState, PageHeader, Tabs } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Select, Textarea } from '@/components/ui/form'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { FollowUp, Lead } from '@/types/db'
import { useArchiveLead, useAssignLead, useLead, useLeadTimeline } from './api'
import { CallPriorityBadge, InterestBadge, StageBadge } from './ui'

type TabKey = 'calls' | 'outreach' | 'followups' | 'history' | 'tasks'

function ExtLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return <>—</>
  return <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-navy-700 hover:underline">{children} <ExternalLink className="size-3" aria-hidden /></a>
}

export function LeadDetailPage() {
  const { id } = useParams()
  const { profile, can } = useAuth()
  const toast = useToast()
  const leadQ = useLead(id)
  const timeline = useLeadTimeline(id)
  const { data: outcomes } = useOutcomes()
  const { data: stages } = useStages()
  const { data: industries } = useLookups('industry')
  const { data: sources } = useLookups('lead_source')
  const { data: reasons } = useLookups('rejection_reason')
  const nameOf = useNameOf()
  const archive = useArchiveLead()
  const [tabChoice, setTab] = useState<TabKey | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [outreachOpen, setOutreachOpen] = useState(false)
  const [fuOpen, setFuOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [fuAction, setFuAction] = useState<{ fu: FollowUp; action: 'complete' | 'reschedule' | 'cancel' } | null>(null)

  const lead = leadQ.data
  const isLinkedIn = lead?.channel === 'linkedin'
  const tab: TabKey = tabChoice ?? (isLinkedIn ? 'outreach' : 'calls')
  const canEdit = Boolean(lead && profile && (can('leads.edit_all') || (can('leads.edit') && (lead.owner_id === profile.id || lead.created_by === profile.id))))
  const canClaim = Boolean(lead && !lead.owner_id && can('leads.edit'))
  const canAssign = can('leads.assign') || canClaim

  const history = useMemo(() => {
    const t = timeline.data
    if (!t) return []
    return [
      ...t.assignments.map((a) => ({ at: a.created_at, text: a.from_owner_id
        ? `Reassigned from ${nameOf(a.from_owner_id)} to ${a.to_owner_id ? nameOf(a.to_owner_id) : 'nobody'}`
        : `Assigned to ${nameOf(a.to_owner_id)}`, by: a.assigned_by, note: a.note })),
      ...t.stages.map((s) => ({ at: s.created_at, text: s.from_stage ? `Stage: ${labelOf(stages, s.from_stage)} → ${labelOf(stages, s.to_stage)}` : `Created in ${labelOf(stages, s.to_stage)}`, by: s.changed_by, note: null })),
    ].sort((a, b) => b.at.localeCompare(a.at))
  }, [timeline.data, stages, nameOf])

  if (leadQ.isLoading) return <PageLoader />
  if (leadQ.error) return <ErrorState message={errorMessage(leadQ.error)} onRetry={() => void leadQ.refetch()} />
  if (!lead) return <ErrorState message="Lead not found or you don’t have access to it." />

  const tel = telHref(lead.phone)
  const wa = whatsappHref(lead.phone)
  const pendingFollowUps = timeline.data?.followUps.filter((f) => f.status === 'pending') ?? []

  async function toggleArchive() {
    try {
      await archive.mutateAsync({ id: lead!.id, archive: !lead!.archived_at })
      toast.success(lead!.archived_at ? 'Lead restored' : 'Lead archived')
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <div>
      <PageHeader
        back={{ to: '/leads', label: 'Leads' }}
        title={lead.business_name}
        subtitle={(
          <span className="flex flex-wrap items-center gap-2">
            <StageBadge stageKey={lead.stage_key} />
            <CallPriorityBadge priority={lead.call_priority} />
            <InterestBadge level={lead.interest_level} />
            {lead.do_not_contact && <Badge tone="red">Do not contact</Badge>}
            {lead.archived_at && <Badge tone="neutral">Archived</Badge>}
            <span className="text-slate-500">Owner: {lead.owner_id ? nameOf(lead.owner_id) : 'Open to anyone'}</span>
          </span>
        )}
        actions={<>
          {canEdit && <ButtonLink to={`/leads/${lead.id}/edit`} variant="secondary"><Pencil className="size-4" /> Edit</ButtonLink>}
          {canAssign && <Button variant="secondary" onClick={() => setAssignOpen(true)}><UserCog className="size-4" /> {canClaim && !can('leads.assign') ? 'Claim' : 'Assign'}</Button>}
          {can('invoices.manage') && !lead.archived_at && <ButtonLink to={`/invoices/new?lead=${lead.id}`} variant="secondary"><Receipt className="size-4" /> Create invoice</ButtonLink>}
          {can('leads.archive') && (
            <Button variant="ghost" loading={archive.isPending} onClick={() => void toggleArchive()}>
              {lead.archived_at ? <><ArchiveRestore className="size-4" /> Restore</> : <><Archive className="size-4" /> Archive</>}
            </Button>
          )}
        </>}
      />

      {/* Quick actions: large touch targets, first on mobile */}
      {!lead.archived_at && (
        <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {can('calls.log') && isLinkedIn && (
            <Button size="lg" variant="primary" className="col-span-2 sm:col-span-1" onClick={() => setOutreachOpen(true)}>
              <Send className="size-5" /> Log LinkedIn activity
            </Button>
          )}
          {isLinkedIn && lead.linkedin_url && (
            <a href={ensureUrl(lead.linkedin_url) ?? '#'} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#0a66c2] px-5 font-medium text-white hover:bg-[#084e96]">
              <ExternalLink className="size-5" /> Open LinkedIn
            </a>
          )}
          {can('calls.log') && (
            <Button size="lg" variant={isLinkedIn ? 'secondary' : 'primary'} className="col-span-2 sm:col-span-1" onClick={() => setLogOpen(true)}>
              <PhoneCall className="size-5" /> Log call
            </Button>
          )}
          {tel && !lead.do_not_contact && <a href={tel} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 font-medium text-white hover:bg-emerald-700"><Phone className="size-5" /> Call</a>}
          {wa && !lead.do_not_contact && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white px-5 font-medium text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50"><MessageCircle className="size-5" /> WhatsApp</a>}
          <Button size="lg" variant="secondary" onClick={() => setFuOpen(true)}><CalendarPlus className="size-5" /> Follow-up</Button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="order-2 min-w-0 space-y-5 lg:order-none lg:col-span-1">
          {pendingFollowUps.length > 0 && (
            <Card>
              <CardHeader title="Pending follow-ups" />
              <ul className="divide-y divide-slate-100">
                {pendingFollowUps.map((f) => (
                  <li key={f.id} className="px-4 py-3 text-sm">
                    <p className={`break-words ${isPast(f.due_at) ? 'font-medium text-red-700' : 'font-medium text-navy-950'}`}>{formatDateTime(f.due_at)} · {formatRelative(f.due_at)}</p>
                    <p className="text-xs text-slate-500">{nameOf(f.owner_id)}{f.note ? ` — ${f.note}` : ''}</p>
                    {(f.owner_id === profile!.id || can('followups.manage_all')) && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setFuAction({ fu: f, action: 'complete' })}>Done</Button>
                        <Button size="sm" variant="ghost" onClick={() => setFuAction({ fu: f, action: 'reschedule' })}>Reschedule</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <CardHeader title="Contact" />
            <div className="p-4">
              <DescriptionList items={[
                ...(isLinkedIn ? [{ label: 'Headline', value: lead.headline ?? '—', full: true }, { label: 'Company', value: lead.company ?? '—' }] : []),
                { label: 'Contact person', value: lead.contact_person ?? '—' },
                { label: 'Phone', value: tel ? <a href={tel} className="text-navy-700 hover:underline">{lead.phone}</a> : '—' },
                { label: 'Alternate phone', value: lead.alt_phone ?? '—' },
                { label: 'Email', value: lead.email ? <a href={`mailto:${lead.email}`} className="text-navy-700 hover:underline">{lead.email}</a> : '—' },
                { label: 'Website', value: <ExtLink href={ensureUrl(lead.website)}>{lead.website}</ExtLink> },
                { label: 'Instagram', value: <ExtLink href={ensureUrl(lead.instagram_url)}>Instagram</ExtLink> },
                { label: 'LinkedIn', value: <ExtLink href={ensureUrl(lead.linkedin_url)}>LinkedIn</ExtLink> },
                { label: 'Other links', value: lead.other_links ?? '—', full: true },
                { label: 'Address', value: lead.address ?? '—', full: true },
                { label: 'City', value: lead.city ?? '—' },
                { label: 'Service area', value: lead.service_area ?? '—' },
                { label: 'Google rating', value: lead.rating != null ? `⭐ ${lead.rating.toFixed(1)}${lead.review_count != null ? ` (${lead.review_count} reviews)` : ''}` : '—' },
                { label: 'Google Maps', value: <ExtLink href={lead.maps_url}>Open in Maps</ExtLink> },
                { label: 'Call order', value: lead.call_order != null ? `#${lead.call_order}` : '—' },
                { label: 'Sheet ID', value: lead.external_id ?? '—' },
              ]} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Opportunity" />
            <div className="p-4">
              <DescriptionList items={[
                { label: 'Industry', value: labelOf(industries, lead.industry_id) },
                { label: 'Source', value: labelOf(sources, lead.source_id) },
                { label: 'Service interest', value: lead.service_interest.length ? lead.service_interest.join(', ') : '—', full: true },
                { label: 'Requirement', value: lead.requirement ? <span className="whitespace-pre-wrap">{lead.requirement}</span> : '—', full: true },
                { label: 'Estimated value', value: formatPaise(lead.estimated_value_paise) },
                { label: 'Lost reason', value: lead.lost_reason ?? '—' },
                { label: 'Added', value: `${formatDate(lead.created_at)} by ${nameOf(lead.created_by)}` },
                { label: 'Last contacted', value: lead.last_contacted_at ? formatDateTime(lead.last_contacted_at) : 'Never' },
                { label: 'Notes', value: lead.notes ? <span className="whitespace-pre-wrap">{lead.notes}</span> : '—', full: true },
              ]} />
            </div>
          </Card>
        </div>

        <Card className="order-1 min-w-0 lg:order-none lg:col-span-2">
          <div className="border-b border-slate-100 px-3 pt-3">
            <Tabs value={tab} onChange={setTab} items={[
              ...(isLinkedIn || timeline.data?.outreach.length ? [{ value: 'outreach' as const, label: 'LinkedIn', count: timeline.data?.outreach.length }] : []),
              { value: 'calls', label: 'Calls', count: timeline.data?.calls.length },
              { value: 'followups', label: 'Follow-ups', count: timeline.data?.followUps.length },
              { value: 'history', label: 'History' },
              { value: 'tasks', label: 'Tasks', count: timeline.data?.tasks.length },
            ]} />
          </div>
          {timeline.isLoading ? <PageLoader /> : timeline.error ? <ErrorState message={errorMessage(timeline.error)} onRetry={() => void timeline.refetch()} /> : (
            <div>
              {tab === 'calls' && (!timeline.data!.calls.length
                ? <EmptyState title="No calls logged yet" description="Every call attempt is recorded separately with its outcome." />
                : (
                  <ol className="divide-y divide-slate-100">
                    {timeline.data!.calls.map((c) => {
                      const o = outcomes?.find((x) => x.key === c.outcome_key)
                      return (
                        <li key={c.id} className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={o?.is_connected ? 'green' : 'neutral'}>{o?.label ?? c.outcome_key}</Badge>
                            <span className="text-sm text-slate-600">{formatDateTime(c.called_at)} · {nameOf(c.caller_id)}</span>
                            {c.duration_seconds != null && <span className="text-xs text-slate-500">{Math.round(c.duration_seconds / 60)} min</span>}
                          </div>
                          {c.rejection_reason_id && <p className="mt-1 text-xs text-slate-600">Reason: {labelOf(reasons, c.rejection_reason_id)}</p>}
                          {c.notes && <p className="mt-1 text-sm whitespace-pre-wrap text-navy-950">{c.notes}</p>}
                          {c.next_action && <p className="mt-1 text-sm text-slate-600">Next: {c.next_action}</p>}
                          {c.stage_after && c.stage_after !== c.stage_before && (
                            <p className="mt-1 text-xs text-slate-500">Stage {labelOf(stages, c.stage_before)} → {labelOf(stages, c.stage_after)}</p>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                ))}
              {tab === 'outreach' && (!timeline.data!.outreach.length
                ? <EmptyState title="No LinkedIn activity yet" description="Log each request, message and reply so nothing gets lost." />
                : (
                  <ol className="divide-y divide-slate-100">
                    {timeline.data!.outreach.map((o) => (
                      <li key={o.id} className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={o.kind === 'reply_received' ? 'green' : 'navy'}>{humanize(o.kind)}</Badge>
                          <span className="text-sm text-slate-600">{formatDateTime(o.occurred_at)} · {nameOf(o.actor_id)}</span>
                        </div>
                        {o.notes && <p className="mt-1 text-sm whitespace-pre-wrap text-navy-950">{o.notes}</p>}
                        {o.stage_after && o.stage_after !== o.stage_before && <p className="mt-1 text-xs text-slate-500">Stage {labelOf(stages, o.stage_before)} → {labelOf(stages, o.stage_after)}</p>}
                      </li>
                    ))}
                  </ol>
                ))}
              {tab === 'followups' && (!timeline.data!.followUps.length
                ? <EmptyState title="No follow-ups" description="Schedule one from a call or with the Follow-up button." />
                : (
                  <ol className="divide-y divide-slate-100">
                    {timeline.data!.followUps.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                        <div>
                          <p className="font-medium text-navy-950">{formatDateTime(f.due_at)} · {nameOf(f.owner_id)}</p>
                          {f.note && <p className="text-slate-600">{f.note}</p>}
                          {f.outcome_note && <p className="text-xs text-slate-500">Outcome: {f.outcome_note}</p>}
                        </div>
                        <Badge tone={f.status === 'pending' ? 'brand' : f.status === 'completed' ? 'green' : 'neutral'}>{humanize(f.status)}</Badge>
                      </li>
                    ))}
                  </ol>
                ))}
              {tab === 'history' && (!history.length ? <EmptyState title="No history yet" /> : (
                <ol className="divide-y divide-slate-100">
                  {history.map((h, i) => (
                    <li key={i} className="px-4 py-3 text-sm">
                      <p className="text-navy-950">{h.text}</p>
                      <p className="text-xs text-slate-500">{formatDateTime(h.at)} · by {nameOf(h.by)}{h.note ? ` — “${h.note}”` : ''}</p>
                    </li>
                  ))}
                </ol>
              ))}
              {tab === 'tasks' && (!timeline.data!.tasks.length ? <EmptyState title="No linked tasks you can see" /> : (
                <ul className="divide-y divide-slate-100">
                  {timeline.data!.tasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between px-4 py-3 text-sm">
                      <Link to={`/tasks/${t.id}`} className="font-medium text-navy-900 hover:underline">{t.title}</Link>
                      <Badge>{humanize(t.status)}</Badge>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          )}
        </Card>
      </div>

      <LogCallDialog open={logOpen} onClose={() => setLogOpen(false)} lead={lead} canChangeStage={canEdit} />
      {isLinkedIn && <LogOutreachDialog open={outreachOpen} onClose={() => setOutreachOpen(false)} lead={lead} canChangeStage={canEdit} />}
      <AddFollowUpDialog open={fuOpen} onClose={() => setFuOpen(false)} leadId={lead.id} leadName={lead.business_name} defaultOwnerId={lead.owner_id} />
      <FollowUpActionDialog followUp={fuAction?.fu ?? null} action={fuAction?.action ?? null} onClose={() => setFuAction(null)} />
      {assignOpen && <AssignLeadDialog lead={lead} onClose={() => setAssignOpen(false)} claimOnly={!can('leads.assign')} />}
    </div>
  )
}

function AssignLeadDialog({ lead, onClose, claimOnly }: { lead: Lead; onClose: () => void; claimOnly: boolean }) {
  const { profile } = useAuth()
  const toast = useToast()
  const { data: directory } = useDirectory()
  const assign = useAssignLead()
  const [owner, setOwner] = useState(claimOnly ? profile!.id : lead.owner_id ?? '')
  const [note, setNote] = useState('')
  const [transfer, setTransfer] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    try {
      await assign.mutateAsync({ leadId: lead.id, ownerId: owner || null, note, transfer })
      toast.success(claimOnly ? 'Lead claimed' : 'Lead assigned')
      onClose()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Dialog open onClose={onClose} title={claimOnly ? 'Claim this lead' : 'Assign lead'} description="Every assignment is recorded in the lead’s history." size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={assign.isPending} onClick={() => void submit()}>{claimOnly ? 'Claim' : 'Save'}</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        {claimOnly ? (
          <p className="text-sm text-slate-700">This lead has no owner. Claiming makes you responsible for it.</p>
        ) : (
          <Field label="Owner">
            {(id) => (
              <Select id={id} value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="">Open to anyone (no owner)</option>
                {directory?.list.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Note (optional)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why is this changing?" />}</Field>
        {!claimOnly && lead.owner_id && <Checkbox label="Move the previous owner’s pending follow-ups to the new owner" checked={transfer} onChange={(e) => setTransfer(e.target.checked)} />}
      </div>
    </Dialog>
  )
}
