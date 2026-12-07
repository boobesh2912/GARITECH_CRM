import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3, Bell, CalendarClock, CheckSquare, LayoutDashboard, LogOut, Menu, Settings, Users, Contact, X, UserCircle,
  WifiOff, Timer, Wallet, Network, Radar, Receipt, Flame, PhoneCall, Inbox, Activity,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { cn } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import type { Permission } from '@/types/db'
import { Avatar } from '@/components/ui/display'
import { Wordmark } from './Wordmark'
import { DbVersionBanner } from './DbVersionBanner'

interface NavItem { to: string; label: string; icon: typeof LayoutDashboard; perm?: Permission[]; mobile?: boolean; end?: boolean; gold?: boolean }

const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, mobile: true, end: true },
  { to: '/radar', label: 'Founder Radar', icon: Radar, perm: ['radar.view'], gold: true },
  { to: '/leads', label: 'Sales CRM', icon: Contact, perm: ['leads.view'], mobile: true },
  { to: '/linkedin', label: 'LinkedIn', icon: Network, perm: ['leads.view'] },
  { to: '/queue', label: 'Call queue', icon: PhoneCall, perm: ['calls.log'], mobile: true },
  { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, perm: ['leads.view'] },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, mobile: true },
  { to: '/fuel', label: 'Motivation', icon: Flame },
  { to: '/attendance', label: 'Check-ins', icon: Timer },
  { to: '/invoices', label: 'Invoices', icon: Receipt, perm: ['invoices.manage'] },
  { to: '/money', label: 'Money', icon: Wallet, perm: ['finance.view'] },
  { to: '/people', label: 'People', icon: Users, perm: ['employees.view', 'employees.manage', 'invitations.manage'] },
  { to: '/inbox', label: 'Intern requests', icon: Inbox, perm: ['leads.edit_all'] },
  { to: '/team-activity', label: 'Team activity', icon: Activity, perm: ['reports.view'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, perm: ['reports.view'] },
  { to: '/settings', label: 'Settings', icon: Settings, perm: ['settings.manage', 'audit.view'] },
]

function useUnreadCount(userId: string | undefined) {
  return useQuery({
    queryKey: ['notifications', 'unread'],
    enabled: Boolean(userId),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

export function AppShell() {
  const { profile, can, signOut } = useAuth()
  const location = useLocation()
  const [drawer, setDrawer] = useState(false)
  const { data: unread = 0 } = useUnreadCount(profile?.id)
  const online = useOnline()
  const items = NAV.filter((n) => !n.perm || n.perm.some(can))
  const mobileItems = items.filter((n) => n.mobile)

  // Close drawer on navigation (state reset keyed to pathname).
  const [lastPath, setLastPath] = useState(location.pathname)
  if (lastPath !== location.pathname) { setLastPath(location.pathname); setDrawer(false) }

  const navList = (
    <nav aria-label="Main" className="space-y-1">
      {items.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end}
          className={({ isActive }) => cn(
            'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
            isActive ? 'bg-brand-400 text-navy-950' : n.gold ? 'text-brand-200 hover:bg-brand-400/15 hover:text-brand-100' : 'text-navy-100 hover:bg-white/10 hover:text-white',
          )}>
          <n.icon className="size-[18px]" aria-hidden /> {n.label}{n.gold && <span className="ml-auto rounded bg-brand-400/20 px-1.5 text-[10px] font-semibold tracking-wide text-brand-200 uppercase">Boss</span>}
        </NavLink>
      ))}
    </nav>
  )

  const userBlock = (
    <div className="border-t border-white/10 pt-4">
      <NavLink to="/me" className="flex items-center gap-3 rounded-lg p-2 hover:bg-white/10">
        <Avatar name={profile?.full_name} url={profile?.avatar_url} size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{profile?.full_name}</span>
          <span className="block truncate text-xs text-navy-300">{profile?.role?.name}</span>
        </span>
      </NavLink>
      <button type="button" onClick={() => void signOut()} className="mt-1 flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-navy-200 hover:bg-white/10 hover:text-white">
        <LogOut className="size-[18px]" aria-hidden /> Sign out
      </button>
    </div>
  )

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>

      {/* Desktop sidebar */}
      <aside className="grain fixed inset-y-0 left-0 z-30 hidden w-64 flex-col justify-between bg-navy-950 p-4 lg:flex">
        <div className="space-y-6">
          <div className="px-2 pt-1"><Wordmark inverted /></div>
          {navList}
        </div>
        {userBlock}
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-navy-950/60" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col justify-between bg-navy-950 p-4">
            <div className="space-y-6">
              <div className="flex items-center justify-between px-2 pt-1">
                <Wordmark inverted />
                <button type="button" onClick={() => setDrawer(false)} className="rounded-lg p-2 text-navy-200 hover:bg-white/10" aria-label="Close menu"><X className="size-5" /></button>
              </div>
              {navList}
            </div>
            {userBlock}
          </div>
        </div>
      )}

      <DbVersionBanner />
      {/* Top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:h-16 lg:px-8">
        <div className="flex items-center gap-2 lg:hidden">
          <button type="button" onClick={() => setDrawer(true)} className="-ml-2 rounded-lg p-2 text-navy-900 hover:bg-slate-100" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <Wordmark />
        </div>
        <div className="hidden text-sm text-slate-500 lg:block">
          {new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date())}
        </div>
        <div className="flex items-center gap-1">
          {!online && (
            <span className="mr-2 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200" role="status">
              <WifiOff className="size-3.5" /> Offline — changes can’t be saved
            </span>
          )}
          <NavLink to="/notifications" className="relative rounded-lg p-2 text-navy-900 hover:bg-slate-100" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute top-1 right-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 font-bold text-white">{unread > 9 ? '9+' : unread}</span>
            )}
          </NavLink>
          <NavLink to="/me" className="rounded-lg p-1.5 hover:bg-slate-100 lg:hidden" aria-label="My profile">
            <UserCircle className="size-6 text-navy-900" />
          </NavLink>
        </div>
      </header>

      <main id="main" key={location.pathname} className="page-enter mx-auto max-w-7xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
        <Outlet />
      </main>

      {/* Mobile bottom navigation */}
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white safe-bottom lg:hidden">
        <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${mobileItems.length + 1}, minmax(0, 1fr))` }}>
          {mobileItems.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-navy-950' : 'text-slate-500')}>
              {({ isActive }) => (
                <>
                  <span className={cn('rounded-full px-3 py-1', isActive && 'bg-brand-300')}><n.icon className="size-5" aria-hidden /></span>
                  {n.label === 'Sales CRM' ? 'Leads' : n.label}
                </>
              )}
            </NavLink>
          ))}
          <button type="button" onClick={() => setDrawer(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500">
            <span className="px-3 py-1"><Menu className="size-5" aria-hidden /></span> More
          </button>
        </div>
      </nav>
    </div>
  )
}
