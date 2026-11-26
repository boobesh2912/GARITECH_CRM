import { Navigate } from 'react-router-dom'
import { Clock, PauseCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/display'
import { PageLoader } from '@/components/ui/Spinner'
import { Wordmark } from '@/components/layout/Wordmark'
import { ProfileEditor } from '@/features/employees/ProfileEditor'
import { useAuth } from './AuthProvider'

const copy: Record<string, { title: string; body: string }> = {
  pending_approval: { title: 'Waiting for approval', body: 'Your account has been created. The founder will review and activate it — you’ll be able to sign in to the workspace once that’s done.' },
  paused: { title: 'Access paused', body: 'Your access to Gari Tech HQ is currently paused. Contact the founder if you think this is a mistake.' },
  completed: { title: 'Engagement completed', body: 'Your engagement has ended and workspace access is closed. Thank you for your work with Gari Tech.' },
  exited: { title: 'Access closed', body: 'Your workspace access has been closed.' },
}

export function PendingPage() {
  const { session, profile, loading, signOut, refresh } = useAuth()
  if (loading) return <PageLoader />
  if (!session) return <Navigate to="/login" replace />
  if (profile?.status === 'active') return <Navigate to="/" replace />
  const c = copy[profile?.status ?? 'pending_approval'] ?? copy.pending_approval!

  return (
    <div className="min-h-dvh bg-canvas px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <Wordmark />
        <Card className="p-5">
          <div className="flex items-start gap-3">
            {profile?.status === 'pending_approval' ? <Clock className="size-6 shrink-0 text-brand-600" /> : <PauseCircle className="size-6 shrink-0 text-slate-500" />}
            <div>
              <h1 className="text-lg font-semibold text-navy-950">{c.title}</h1>
              <p className="mt-1 text-sm text-slate-600">{c.body}</p>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => void refresh()}>Check again</Button>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </Card>
        {profile && profile.status === 'pending_approval' && (
          <Card className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-navy-950">Complete your profile</h2>
            <ProfileEditor profile={profile} onSaved={refresh} />
          </Card>
        )}
      </div>
    </div>
  )
}
