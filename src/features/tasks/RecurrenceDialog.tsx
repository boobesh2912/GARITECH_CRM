import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { todayYmd, ymdToString } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useDirectory } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { TaskPriority, TaskRecurrence } from '@/types/db'
import { useSaveRecurrence } from './api'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function RecurrenceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const { data: directory } = useDirectory()
  const save = useSaveRecurrence()
  const [f, setF] = useState({
    title: '', description: '', expected_output: '', assignee_id: profile!.id, priority: 'medium' as TaskPriority,
    frequency: 'daily' as TaskRecurrence['frequency'], interval_count: 1, weekdays: [1, 2, 3, 4, 5], day_of_month: 1,
    due_time: '18:00', start_date: ymdToString(todayYmd()), end_date: '', requires_review: false,
  })
  const [error, setError] = useState<string | null>(null)
  const people = (directory?.list ?? []).filter((p) => p.status === 'active' && (can('tasks.assign') || p.id === profile!.id))

  async function submit() {
    if (!f.title.trim()) return setError('Give the recurring task a title.')
    if (f.frequency === 'weekly' && !f.weekdays.length) return setError('Pick at least one weekday.')
    try {
      await save.mutateAsync({
        title: f.title.trim(), description: f.description || null, expected_output: f.expected_output || null,
        assignee_id: f.assignee_id, created_by: profile!.id, priority: f.priority, frequency: f.frequency,
        interval_count: f.interval_count, weekdays: f.frequency === 'weekly' ? f.weekdays : null,
        day_of_month: f.frequency === 'monthly' ? f.day_of_month : null, due_time: f.due_time,
        start_date: f.start_date, end_date: f.end_date || null, requires_review: f.requires_review,
      })
      toast.success('Recurring task saved')
      onClose()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Dialog open={open} onClose={onClose} title="New recurring task" description="Tasks are generated automatically, at most once per day per schedule."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={save.isPending} onClick={() => void submit()}>Save</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <Field label="Title" required>{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Daily calling block" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assign to">
            {(id) => (
              <Select id={id} value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}>
                {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Repeats">
            {(id) => (
              <Select id={id} value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value as TaskRecurrence['frequency'] })}>
                <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
              </Select>
            )}
          </Field>
          <Field label={`Every N ${f.frequency === 'daily' ? 'days' : f.frequency === 'weekly' ? 'weeks' : 'months'}`}>
            {(id) => <Input id={id} type="number" min={1} max={52} value={f.interval_count} onChange={(e) => setF({ ...f, interval_count: Math.max(1, Number(e.target.value) || 1) })} />}
          </Field>
          <Field label="Due time (IST)">{(id) => <Input id={id} type="time" value={f.due_time} onChange={(e) => setF({ ...f, due_time: e.target.value })} />}</Field>
          {f.frequency === 'monthly' && (
            <Field label="Day of month" hint="Short months use their last day.">
              {(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={31} value={f.day_of_month} onChange={(e) => setF({ ...f, day_of_month: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />}
            </Field>
          )}
          <Field label="Starts">{(id) => <Input id={id} type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} />}</Field>
          <Field label="Ends (optional)">{(id) => <Input id={id} type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} />}</Field>
        </div>
        {f.frequency === 'weekly' && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-navy-900">On</legend>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => {
                const n = i + 1
                const on = f.weekdays.includes(n)
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, weekdays: on ? f.weekdays.filter((x) => x !== n) : [...f.weekdays, n].sort() })}
                    className={`h-9 w-12 rounded-lg text-sm ring-1 ring-inset ${on ? 'bg-navy-900 text-white ring-navy-900' : 'bg-white ring-slate-300'}`}>{d}</button>
                )
              })}
            </div>
          </fieldset>
        )}
        <Field label="Instructions">{(id) => <Textarea id={id} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <Checkbox label="Each occurrence requires review" checked={f.requires_review} onChange={(e) => setF({ ...f, requires_review: e.target.checked })} />
      </div>
    </Dialog>
  )
}
