import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatRelative } from '@/lib/format'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { PushCard } from '@/features/push/PushCard'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import type { AppNotification } from '@/types/db'

export function NotificationsPage() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: async () => unwrap(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)) as AppNotification[],
  })
  const markRead = useMutation({
    mutationFn: async (ids: string[] | 'all') => {
      let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null).eq('recipient_id', profile!.id)
      if (ids !== 'all') q = q.in('id', ids)
      return unwrap(await q)
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
  const unread = data?.filter((n) => !n.read_at).length ?? 0
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle={unread ? `${unread} unread` : 'All caught up'}
        actions={unread ? <Button variant="secondary" loading={markRead.isPending} onClick={() => markRead.mutate('all')}>Mark all read</Button> : undefined} />
      <div className="mb-4"><PushCard compact /></div>
      <Card>
        {isLoading ? <PageLoader /> : error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : !data?.length ? (
          <EmptyState icon={<Bell className="size-6" />} title="Nothing to see here 🫥" description="Task assignments, approvals and meeting links will pop up here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.map((n) => {
              const body = (
                <div className={cn('flex gap-3 px-4 py-3', !n.read_at && 'bg-brand-50/60')}>
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-brand-500')} aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-navy-950">{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</p>
                    {n.body && <p className="text-sm text-slate-600">{n.body}</p>}
                    <p className="mt-0.5 text-xs text-slate-500">{formatRelative(n.created_at)}</p>
                  </div>
                </div>
              )
              return (
                <li key={n.id}>
                  {n.link && n.link.startsWith('/')
                    ? <Link to={n.link} onClick={() => !n.read_at && markRead.mutate([n.id])} className="block hover:bg-slate-50">{body}</Link>
                    : body}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
