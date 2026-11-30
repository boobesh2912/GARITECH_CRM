import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { PageLoader } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/display'
import { ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { RequestAccessDialog } from '@/features/access/RequestAccessDialog'
import type { Permission } from '@/types/db'
import { useAuth } from './AuthProvider'

/** Signed-in AND active. Pending/paused users go to /pending. */
export function RequireActive() {
  const { session, profile, loading, profileError } = useAuth()
  const location = useLocation()
  if (loading) return <PageLoader />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (profileError) return <div className="p-6"><EmptyState title="Could not load your account" description={profileError} /></div>
  if (!profile || profile.status !== 'active') return <Navigate to="/pending" replace />
  return <Outlet />
}

export function RequirePermission({ permission, children }: { permission: Permission | Permission[]; children: ReactNode }) {
  const { can } = useAuth()
  const [ask, setAsk] = useState(false)
  const list = Array.isArray(permission) ? permission : [permission]
  if (!list.some(can)) {
    return (
      <>
        <EmptyState
          icon={<ShieldAlert className="size-6" />}
          title="This one’s locked for your role 🔒"
          description="Need it for your work? Ask the founder — they can unlock it for a day, a week, or longer."
          action={<Button variant="dark" onClick={() => setAsk(true)}>Ask for access</Button>}
        />
        <RequestAccessDialog open={ask} onClose={() => setAsk(false)} preselect={list.slice(0, 1)} />
      </>
    )
  }
  return <>{children}</>
}

export function PublicOnly() {
  const { session, profile, loading } = useAuth()
  if (loading) return <PageLoader />
  if (session && profile?.status === 'active') return <Navigate to="/" replace />
  return <Outlet />
}
