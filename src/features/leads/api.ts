import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { CallActivity, DuplicateMatch, FollowUp, Lead, LeadAssignment, LeadStageChange, LinkedInMetrics, OutreachActivity, OutreachKind, Task } from '@/types/db'

export const LEADS_PAGE_SIZE = 25

export interface LeadFilters {
  search: string
  stage: string
  owner: string // '' | 'me' | 'unassigned' | uuid
  source: string
  industry: string
  followUp: '' | 'overdue' | 'today' | 'none'
  priority: '' | '1' | '2' | '3'
  channel: '' | 'call' | 'linkedin'
  calledBy: string
  lastOutcome: string // '' | outcome key | '__ask' (any request/interest)
  called: '' | 'never' | 'yes'
  sort: 'new' | 'priority'
  archived: boolean
}

export const emptyLeadFilters: LeadFilters = { search: '', stage: '', owner: '', source: '', industry: '', followUp: '', priority: '', channel: '', calledBy: '', lastOutcome: '', called: '', sort: 'new', archived: false }

export type LeadListRow = Pick<Lead,
  'id' | 'business_name' | 'contact_person' | 'phone' | 'city' | 'stage_key' | 'interest_level' | 'owner_id' |
  'source_id' | 'industry_id' | 'last_contacted_at' | 'last_call_at' | 'last_call_outcome' | 'last_caller_id' | 'next_follow_up_at' | 'do_not_contact' | 'archived_at' | 'created_at' |
  'call_priority' | 'call_order' | 'rating' | 'review_count' | 'service_area' | 'channel' | 'headline' | 'company'>

const LIST_COLUMNS = 'id, business_name, contact_person, phone, city, stage_key, interest_level, owner_id, source_id, industry_id, last_contacted_at, last_call_at, last_call_outcome, last_caller_id, next_follow_up_at, do_not_contact, archived_at, created_at, call_priority, call_order, rating, review_count, service_area, channel, headline, company'

/** Escape user input for PostgREST `or=(…ilike…)` filters. */
function ilikeTerm(s: string) {
  return s.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()"]/g, ' ').trim()
}

export function buildLeadQuery(f: LeadFilters, userId: string, dayBounds: { start: string; end: string }, columns = LIST_COLUMNS) {
  let q = supabase.from('leads').select(columns, { count: 'exact' })
  q = f.archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null)
  if (f.stage) q = q.eq('stage_key', f.stage)
  if (f.owner === 'me') q = q.eq('owner_id', userId)
  else if (f.owner === 'unassigned') q = q.is('owner_id', null)
  else if (f.owner) q = q.eq('owner_id', f.owner)
  if (f.source) q = q.eq('source_id', f.source)
  if (f.industry) q = q.eq('industry_id', f.industry)
  if (f.followUp === 'overdue') q = q.lt('next_follow_up_at', new Date().toISOString())
  if (f.followUp === 'today') q = q.gte('next_follow_up_at', dayBounds.start).lt('next_follow_up_at', dayBounds.end)
  if (f.followUp === 'none') q = q.is('next_follow_up_at', null)
  if (f.priority) q = q.eq('call_priority', Number(f.priority))
  if (f.channel) q = q.eq('channel', f.channel)
  if (f.calledBy) q = q.eq('last_caller_id', f.calledBy)
  if (f.lastOutcome === '__ask') q = q.in('last_call_outcome', ['requested_pricing', 'requested_portfolio', 'meeting_booked', 'interested', 'call_back', 'follow_up_required'])
  else if (f.lastOutcome) q = q.eq('last_call_outcome', f.lastOutcome)
  if (f.called === 'never') q = q.is('last_call_at', null)
  if (f.called === 'yes') q = q.not('last_call_at', 'is', null)
  const term = ilikeTerm(f.search)
  if (term) {
    const digits = term.replace(/\D/g, '')
    const parts = [`business_name.ilike.*${term}*`, `contact_person.ilike.*${term}*`, `city.ilike.*${term}*`, `email.ilike.*${term}*`]
    if (digits.length >= 4) parts.push(`phone_normalized.ilike.*${digits.slice(-10)}*`)
    q = q.or(parts.join(','))
  }
  return q
}

export function useLeads(f: LeadFilters, page: number, userId: string, dayBounds: { start: string; end: string }) {
  return useQuery({
    queryKey: ['leads', f, page, dayBounds.start],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const from = page * LEADS_PAGE_SIZE
      const base = buildLeadQuery(f, userId, dayBounds)
      const ordered = f.sort === 'priority'
        ? base.order('call_priority', { ascending: true, nullsFirst: false }).order('call_order', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })
        : base.order('created_at', { ascending: false })
      const res = await ordered.range(from, from + LEADS_PAGE_SIZE - 1)
      if (res.error) throw res.error
      return { rows: (res.data ?? []) as unknown as LeadListRow[], total: res.count ?? 0 }
    },
  })
}

export const BOARD_LIMIT = 600

/** Every matching active lead (up to BOARD_LIMIT) for the board view, hottest first. */
export function useLeadBoard(f: LeadFilters, userId: string, dayBounds: { start: string; end: string }, enabled: boolean) {
  return useQuery({
    queryKey: ['leads', 'board', f, dayBounds.start],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await buildLeadQuery({ ...f, archived: false }, userId, dayBounds)
        .order('call_priority', { ascending: true, nullsFirst: false })
        .order('call_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(0, BOARD_LIMIT - 1)
      if (res.error) throw res.error
      return { rows: (res.data ?? []) as unknown as LeadListRow[], total: res.count ?? 0 }
    },
  })
}

export function useMoveLeadStage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; stage: string }) => {
      const res = await supabase.from('leads').update({ stage_key: a.stage }).eq('id', a.id).select('id')
      if (res.error) throw res.error
      if (!res.data?.length) throw new Error('You can only move leads that are yours (or that you added). Ask the owner or the founder.')
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['leads'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }) },
  })
}

export function useLead(id: string | undefined) {
  return useQuery({
    queryKey: ['lead', id],
    enabled: Boolean(id),
    queryFn: async () => unwrap(await supabase.from('leads').select('*').eq('id', id!).maybeSingle()) as Lead | null,
  })
}

export function useLeadTimeline(id: string | undefined) {
  return useQuery({
    queryKey: ['lead', id, 'timeline'],
    enabled: Boolean(id),
    queryFn: async () => {
      const [calls, followUps, assignments, stages, tasks, outreach] = await Promise.all([
        supabase.from('call_activities').select('*').eq('lead_id', id!).order('called_at', { ascending: false }).limit(200),
        supabase.from('follow_ups').select('*').eq('lead_id', id!).order('due_at', { ascending: false }).limit(200),
        supabase.from('lead_assignments').select('*').eq('lead_id', id!).order('created_at', { ascending: false }),
        supabase.from('lead_stage_history').select('*').eq('lead_id', id!).order('created_at', { ascending: false }),
        supabase.from('tasks').select('id, title, status, due_at, assignee_id').eq('related_lead_id', id!).order('created_at', { ascending: false }),
        supabase.from('outreach_activities').select('*').eq('lead_id', id!).order('occurred_at', { ascending: false }).limit(200),
      ])
      return {
        calls: unwrap(calls) as CallActivity[],
        followUps: unwrap(followUps) as FollowUp[],
        assignments: unwrap(assignments) as LeadAssignment[],
        stages: unwrap(stages) as LeadStageChange[],
        tasks: unwrap(tasks) as Array<Pick<Task, 'id' | 'title' | 'status' | 'due_at' | 'assignee_id'>>,
        outreach: unwrap(outreach) as OutreachActivity[],
      }
    },
  })
}

export interface DuplicateInput {
  linkedin?: string | null
  business_name?: string | null
  city?: string | null
  phone?: string | null
  email?: string | null
  website?: string | null
}

export async function findDuplicates(input: DuplicateInput, excludeId?: string) {
  const res = await supabase.rpc('find_lead_duplicates', {
    p_business_name: input.business_name || null,
    p_city: input.city || null,
    p_phone: input.phone || null,
    p_email: input.email || null,
    p_website: input.website || null,
    p_exclude_id: excludeId ?? null,
    p_linkedin: input.linkedin || null,
  })
  return unwrap(res) as DuplicateMatch[]
}

export type LeadInput = Omit<Lead,
  'id' | 'created_at' | 'updated_at' | 'created_by' | 'archived_at' | 'last_contacted_at' | 'next_follow_up_at' |
  'call_order' | 'rating' | 'review_count' | 'maps_url' | 'place_id' | 'external_id'>

export function useSaveLead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { id?: string; values: Partial<LeadInput>; createdBy: string; duplicates: DuplicateMatch[] }) => {
      if (args.id) {
        const { owner_id: _ignored, ...rest } = args.values
        const res = await supabase.from('leads').update(rest).eq('id', args.id).select('id').single()
        return (unwrap(res) as { id: string }).id
      }
      const res = await supabase.from('leads').insert({ ...args.values, created_by: args.createdBy }).select('id').single()
      const id = (unwrap(res) as { id: string }).id
      if (args.duplicates.length) {
        // Record that the user saw the warning and chose to continue.
        await supabase.from('lead_duplicate_decisions').insert({
          lead_id: id,
          matched_lead_ids: args.duplicates.map((d) => d.id),
          match_reasons: [...new Set(args.duplicates.flatMap((d) => d.match_reasons))],
          decided_by: args.createdBy,
        })
      }
      return id
    },
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: ['leads'] })
      void qc.invalidateQueries({ queryKey: ['lead', id] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useAssignLead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { leadId: string; ownerId: string | null; note?: string; transfer: boolean }) =>
      unwrap(await supabase.rpc('assign_lead', {
        p_lead_id: a.leadId, p_owner_id: a.ownerId, p_note: a.note || null, p_transfer_follow_ups: a.transfer,
      })),
    onSuccess: (_d, a) => {
      void qc.invalidateQueries({ queryKey: ['lead', a.leadId] })
      void qc.invalidateQueries({ queryKey: ['leads'] })
      void qc.invalidateQueries({ queryKey: ['follow_ups'] })
    },
  })
}

export function useArchiveLead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; archive: boolean }) =>
      unwrap(await supabase.from('leads').update({ archived_at: a.archive ? new Date().toISOString() : null }).eq('id', a.id).select('id').single()),
    onSuccess: (_d, a) => {
      void qc.invalidateQueries({ queryKey: ['lead', a.id] })
      void qc.invalidateQueries({ queryKey: ['leads'] })
    },
  })
}

export function useLinkedInMetrics(from: Date, to: Date, userId: string | null) {
  return useQuery({
    queryKey: ['linkedin', 'metrics', from.toISOString(), to.toISOString(), userId],
    placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await supabase.rpc('linkedin_metrics', { p_from: from.toISOString(), p_to: to.toISOString(), p_user: userId })) as LinkedInMetrics,
  })
}

export function useLogOutreach() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { leadId: string; kind: OutreachKind; notes?: string; newStage?: string | null; followUpAt?: string | null; occurredAt?: string | null; clientRef: string }) =>
      unwrap(await supabase.rpc('log_outreach', {
        p_lead_id: a.leadId, p_kind: a.kind, p_occurred_at: a.occurredAt ?? null, p_notes: a.notes || null,
        p_new_stage: a.newStage || null, p_follow_up_at: a.followUpAt || null, p_client_ref: a.clientRef,
      })) as string,
    onSuccess: (_d, a) => {
      void qc.invalidateQueries({ queryKey: ['lead', a.leadId] })
      void qc.invalidateQueries({ queryKey: ['leads'] })
      void qc.invalidateQueries({ queryKey: ['follow_ups'] })
      void qc.invalidateQueries({ queryKey: ['linkedin'] })
    },
  })
}
