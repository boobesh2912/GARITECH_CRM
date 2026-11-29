import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type {
  Task, TaskAssignmentRequest, TaskAttachment, TaskComment, TaskPriority, TaskRecurrence, TaskReview, TaskStatus, TaskStatusChange,
} from '@/types/db'

export const OPEN_STATUSES: TaskStatus[] = ['not_started', 'in_progress', 'revision_required', 'blocked']
export const STATUS_LABEL: Record<TaskStatus, string> = {
  awaiting_approval: 'Awaiting founder approval', assignment_rejected: 'Assignment rejected', not_started: 'Not started',
  in_progress: 'In progress', submitted: 'Submitted for review', revision_required: 'Revision required', approved: 'Approved',
  completed: 'Completed', blocked: 'Blocked', cancelled: 'Cancelled',
}
export const PRIORITY_LABEL: Record<TaskPriority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' }

export type TaskView = 'mine' | 'created' | 'review' | 'all' | 'done'
const TASK_COLUMNS = '*, related_lead:leads(id, business_name)'

export function useTasks(view: TaskView, userId: string, assignee: string) {
  return useQuery({
    queryKey: ['tasks', view, assignee],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('tasks').select(TASK_COLUMNS)
      if (view === 'mine') q = q.eq('assignee_id', userId).in('status', [...OPEN_STATUSES, 'submitted', 'approved'])
      if (view === 'created') q = q.eq('created_by', userId).not('status', 'in', '(completed,cancelled,approved)')
      if (view === 'review') q = q.eq('status', 'submitted')
      if (view === 'all') q = q.not('status', 'in', '(completed,cancelled,assignment_rejected)')
      if (view === 'done') q = q.in('status', ['approved', 'completed', 'cancelled', 'assignment_rejected'])
      if (assignee && view !== 'mine') q = q.eq('assignee_id', assignee)
      q = view === 'done' ? q.order('updated_at', { ascending: false }) : q.order('priority', { ascending: false }).order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })
      return unwrap(await q.limit(200)) as Task[]
    },
  })
}

export function usePendingAssignmentRequests(enabled: boolean) {
  return useQuery({
    queryKey: ['tasks', 'requests'],
    enabled,
    queryFn: async () => unwrap(await supabase.from('task_assignment_requests')
      .select('*, task:tasks(id, title, description, due_at, priority)').eq('status', 'pending').order('created_at')) as TaskAssignmentRequest[],
  })
}

export function useTask(id: string | undefined) {
  return useQuery({
    queryKey: ['task', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const [task, reviews, comments, history, attachments, requests] = await Promise.all([
        supabase.from('tasks').select(TASK_COLUMNS).eq('id', id!).maybeSingle(),
        supabase.from('task_reviews').select('*').eq('task_id', id!).order('created_at'),
        supabase.from('task_comments').select('*').eq('task_id', id!).order('created_at'),
        supabase.from('task_status_history').select('*').eq('task_id', id!).order('created_at'),
        supabase.from('task_attachments').select('*').eq('task_id', id!).order('created_at'),
        supabase.from('task_assignment_requests').select('*').eq('task_id', id!).order('created_at'),
      ])
      return {
        task: unwrap(task) as Task | null,
        reviews: unwrap(reviews) as TaskReview[],
        comments: unwrap(comments) as TaskComment[],
        history: unwrap(history) as TaskStatusChange[],
        attachments: unwrap(attachments) as TaskAttachment[],
        requests: unwrap(requests) as TaskAssignmentRequest[],
      }
    },
  })
}

function useInvalidateTasks() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['tasks'] })
    if (id) void qc.invalidateQueries({ queryKey: ['task', id] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    void qc.invalidateQueries({ queryKey: ['notifications'] })
  }
}

export interface NewTaskInput {
  title: string
  assigneeId: string
  description?: string
  expectedOutput?: string
  priority: TaskPriority
  dueAt?: string | null
  startDate?: string | null
  requiresReview: boolean
  reviewerId?: string | null
  relatedLeadId?: string | null
}

export function useCreateTask() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (i: NewTaskInput) => unwrap(await supabase.rpc('create_task', {
      p_title: i.title, p_assignee_id: i.assigneeId, p_description: i.description || null,
      p_expected_output: i.expectedOutput || null, p_priority: i.priority, p_due_at: i.dueAt || null,
      p_start_date: i.startDate || null, p_requires_review: i.requiresReview, p_reviewer_id: i.reviewerId || null,
      p_related_lead_id: i.relatedLeadId || null,
    })) as string,
    onSuccess: () => invalidate(),
  })
}

export type TaskAction =
  | { kind: 'progress'; status: 'not_started' | 'in_progress' | 'blocked'; note?: string }
  | { kind: 'submit'; note?: string; url?: string }
  | { kind: 'review'; approve: boolean; notes?: string }
  | { kind: 'complete' }
  | { kind: 'cancel'; reason?: string }

export async function runTaskAction(taskId: string, a: TaskAction) {
  switch (a.kind) {
    case 'progress': return unwrap(await supabase.rpc('update_task_progress', { p_task_id: taskId, p_status: a.status, p_note: a.note || null }))
    case 'submit': return unwrap(await supabase.rpc('submit_task', { p_task_id: taskId, p_note: a.note || null, p_url: a.url || null }))
    case 'review': return unwrap(await supabase.rpc('review_task', { p_task_id: taskId, p_approve: a.approve, p_notes: a.notes || null }))
    case 'complete': return unwrap(await supabase.rpc('complete_task', { p_task_id: taskId }))
    case 'cancel': return unwrap(await supabase.rpc('cancel_task', { p_task_id: taskId, p_reason: a.reason || null }))
  }
}

export function useTaskAction(taskId: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (a: TaskAction) => runTaskAction(taskId, a),
    onSuccess: () => invalidate(taskId),
  })
}

/** For the board: the task id is chosen per drop, not per hook call. */
export function useBoardTaskAction() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (a: { taskId: string; action: TaskAction }) => runTaskAction(a.taskId, a.action),
    onSuccess: (_d, a) => invalidate(a.taskId),
  })
}

export function useDecideAssignment() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (a: { requestId: string; approve: boolean; reason?: string; taskId: string }) =>
      unwrap(await supabase.rpc('decide_task_assignment', { p_request_id: a.requestId, p_approve: a.approve, p_reason: a.reason || null })),
    onSuccess: (_d, a) => invalidate(a.taskId),
  })
}

export function useAddComment(taskId: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (a: { body: string; authorId: string }) =>
      unwrap(await supabase.from('task_comments').insert({ task_id: taskId, author_id: a.authorId, body: a.body }).select('id').single()),
    onSuccess: () => invalidate(taskId),
  })
}

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

export function useUploadAttachment(taskId: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (a: { file: File; userId: string }) => {
      if (a.file.size > MAX_ATTACHMENT_BYTES) throw new Error('Files must be 25 MB or smaller.')
      const safe = a.file.name.replace(/[^\w.-]+/g, '_').slice(-120)
      const path = `${taskId}/${crypto.randomUUID()}-${safe}`
      const up = await supabase.storage.from('task-files').upload(path, a.file, { contentType: a.file.type || 'application/octet-stream' })
      if (up.error) throw up.error
      const res = await supabase.from('task_attachments').insert({
        task_id: taskId, storage_path: path, file_name: a.file.name.slice(0, 255), mime_type: a.file.type || null,
        size_bytes: a.file.size, uploaded_by: a.userId,
      }).select('id').single()
      if (res.error) {
        await supabase.storage.from('task-files').remove([path])
        throw res.error
      }
      return res.data
    },
    onSuccess: () => invalidate(taskId),
  })
}

export async function attachmentUrl(path: string) {
  const { data, error } = await supabase.storage.from('task-files').createSignedUrl(path, 300)
  if (error) throw error
  return data.signedUrl
}

export function useRecurrences() {
  return useQuery({
    queryKey: ['tasks', 'recurrences'],
    queryFn: async () => unwrap(await supabase.from('task_recurrences').select('*').order('created_at', { ascending: false })) as TaskRecurrence[],
  })
}

export function useSaveRecurrence() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (r: Partial<TaskRecurrence> & { id?: string }) => {
      if (r.id) {
        const { id, ...rest } = r
        return unwrap(await supabase.from('task_recurrences').update(rest).eq('id', id).select('id').single())
      }
      const res = unwrap(await supabase.from('task_recurrences').insert(r).select('id').single())
      await supabase.rpc('generate_recurring_tasks', {})
      return res
    },
    onSuccess: () => invalidate(),
  })
}

/** Idempotent; safe to call on every Tasks page load. */
export async function generateRecurringTasks() {
  await supabase.rpc('generate_recurring_tasks', {})
}
