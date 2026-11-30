import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Permission, Profile } from '@/types/db'

interface AuthState {
  session: Session | null
  profile: Profile | null
  permissions: ReadonlySet<Permission>
  isFounder: boolean
  loading: boolean
  profileError: string | null
  can: (p: Permission) => boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

async function loadProfile(userId: string) {
  const [{ data: profile, error }, { data: perms, error: permError }] = await Promise.all([
    supabase.from('profiles').select('*, role:roles(id, key, name, is_founder)').eq('id', userId).maybeSingle(),
    supabase.rpc('my_permissions'),
  ])
  if (error) throw error
  if (permError) throw permError
  return { profile: profile as Profile | null, permissions: new Set((perms ?? []) as Permission[]) }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [permissions, setPermissions] = useState<ReadonlySet<Permission>>(new Set())
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  const hydrate = useCallback(async (s: Session | null) => {
    setSession(s)
    if (!s) {
      setProfile(null)
      setPermissions(new Set())
      setLoading(false)
      return
    }
    try {
      const res = await loadProfile(s.user.id)
      setProfile(res.profile)
      setPermissions(res.permissions)
      setProfileError(null)
    } catch (e) {
      setProfileError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => { if (active) void hydrate(data.session) })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'TOKEN_REFRESHED') { setSession(s); return }
      if (event === 'SIGNED_OUT') qc.clear()
      // Defer to avoid calling Supabase inside the auth callback (supabase-js guidance).
      setTimeout(() => { if (active) void hydrate(s) }, 0)
    })
    const onVisible = () => { if (document.visibilityState === 'visible') supabase.auth.getSession().then(({ data }) => { if (active && data.session) void hydrate(data.session) }) }
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(onVisible, 5 * 60_000)
    return () => { active = false; sub.subscription.unsubscribe(); document.removeEventListener('visibilitychange', onVisible); clearInterval(timer) }
  }, [hydrate, qc])

  const value = useMemo<AuthState>(() => ({
    session,
    profile,
    permissions,
    isFounder: Boolean(profile?.role?.is_founder && profile.status === 'active'),
    loading,
    profileError,
    can: (p) => permissions.has(p),
    refresh: async () => {
      const { data } = await supabase.auth.getSession()
      await hydrate(data.session)
    },
    signOut: async () => {
      await supabase.auth.signOut()
      qc.clear()
    },
  }), [session, profile, permissions, loading, profileError, hydrate, qc])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
