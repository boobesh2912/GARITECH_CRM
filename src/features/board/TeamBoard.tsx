import { useState } from 'react'
import { ExternalLink, Link2, Megaphone, Pin, Plus, Trash2, Video } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { fromDateTimeLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useDirectory, useNameOf } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Announcement } from '@/types/db'
import { useAnnouncements, useArchiveAnnouncement, usePostAnnouncement } from './api'

const ICON = { meeting: Video, link: Link2, update: Megaphone } as const

/** Meeting links, shared docs and updates. Founder/managers post; everyone sees (or only the people picked). */
export function TeamBoard() {
  const { can, profile, isFounder } = useAuth()
  const toast = useToast()
  const nameOf = useNameOf()
  const q = useAnnouncements()
  const archive = useArchiveAnnouncement()
  const [open, setOpen] = useState(false)
  const posts = q.data ?? []
  if (!can('announcements.post') && !posts.length) return null
  return (
    <Card>
      <CardHeader title="Team board 📌" subtitle="Meeting links, docs and updates from the team"
        action={can('announcements.post') ? <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-4" /> Post</Button> : undefined} />
      {!posts.length ? <p className="px-4 py-6 text-center text-sm text-slate-500">Nothing posted. Share a meeting link or a doc with the team.</p> : (
        <ul className="divide-y divide-slate-100">
          {posts.map((a) => <PostRow key={a.id} a={a} author={nameOf(a.created_by)} canRemove={a.created_by === profile!.id || isFounder}
            onRemove={() => void archive.mutateAsync(a.id).then(() => toast.success('Removed')).catch((e) => toast.error(errorMessage(e)))} />)}
        </ul>
      )}
      {open && <PostDialog onClose={() => setOpen(false)} />}
    </Card>
  )
}

function PostRow({ a, author, canRemove, onRemove }: { a: Announcement; author: string; canRemove: boolean; onRemove: () => void }) {
  const Icon = ICON[a.kind]
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${a.kind === 'meeting' ? 'bg-emerald-50 text-emerald-700' : 'bg-navy-50 text-navy-700'}`}><Icon className="size-4" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-navy-950">
          {a.title} {a.pinned && <Pin className="size-3.5 text-brand-600" aria-label="Pinned" />}
          {a.audience && <Badge tone="neutral">Private</Badge>}
        </p>
        {a.body && <p className="mt-0.5 text-sm whitespace-pre-wrap text-slate-600">{a.body}</p>}
        <p className="mt-1 text-xs text-slate-500">{author} · {formatRelative(a.created_at)}{a.starts_at ? ` · starts ${formatDateTime(a.starts_at)}` : ''}</p>
        {a.url && (
          <a href={a.url} target="_blank" rel="noopener noreferrer"
            className={`mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${a.kind === 'meeting' ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50'}`}>
            {a.kind === 'meeting' ? 'Join meeting' : 'Open link'} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      {canRemove && <button type="button" onClick={onRemove} className="self-start rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label={`Remove ${a.title}`}><Trash2 className="size-4" /></button>}
    </li>
  )
}

function PostDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const post = usePostAnnouncement()
  const { data: directory } = useDirectory()
  const { profile } = useAuth()
  const [kind, setKind] = useState<Announcement['kind']>('meeting')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [body, setBody] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [pinned, setPinned] = useState(false)
  const [everyone, setEveryone] = useState(true)
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const people = directory?.list.filter((p) => p.status === 'active' && p.id !== profile!.id) ?? []

  async function submit() {
    if (!title.trim()) return setError('Add a title.')
    if (kind !== 'update' && !url.trim()) return setError('Paste the link.')
    if (url.trim() && !/^https?:\/\//i.test(url.trim())) return setError('The link must start with https://')
    if (!everyone && !picked.length) return setError('Pick who should see this, or choose Everyone.')
    try {
      await post.mutateAsync({ kind, title: title.trim(), body, url: url.trim(), startsAt: startsAt ? fromDateTimeLocal(startsAt) : null, audience: everyone ? null : [...picked, profile!.id], pinned })
      toast.success(everyone ? 'Posted — everyone got a notification' : 'Sent to the people you picked'); onClose()
    } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Dialog open onClose={onClose} title="Post to the team" description="Everyone you choose gets a notification."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={post.isPending} onClick={() => void submit()}>Post</Button></>}>
      <div className="space-y-4">
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            {(id) => (
              <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Announcement['kind'])}>
                <option value="meeting">Meeting link</option><option value="link">Shared link / doc</option><option value="update">Update (no link)</option>
              </Select>
            )}
          </Field>
          {kind === 'meeting' && <Field label="Starts at (optional, IST)">{(id) => <Input id={id} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />}</Field>}
        </div>
        <Field label="Title" required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'meeting' ? 'Daily standup 11 AM' : 'Content calendar for December'} />}</Field>
        {kind !== 'update' && (
          <Field label="Link" required hint={kind === 'meeting' ? <>Need one? <a className="font-medium text-navy-700 underline" href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer">Create a Google Meet</a> in a new tab, then paste it here.</> : undefined}>
            {(id, d) => <Input id={id} aria-describedby={d} type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}
          </Field>
        )}
        <Field label="Message (optional)">{(id) => <Textarea id={id} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
        <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <Checkbox label="Send to everyone" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          {!everyone && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {people.map((p) => <Checkbox key={p.id} label={p.full_name} checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />)}
            </div>
          )}
        </div>
        <Checkbox label="Pin to the top" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
      </div>
    </Dialog>
  )
}
