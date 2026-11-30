import { Link } from 'react-router-dom'
import { ArrowRight, Radar } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { buildBrief, useFounderRadar } from './radarData'

/** One-glance version of the Radar on the dashboard (leadership only). */
export function RadarTeaser() {
  const { can } = useAuth()
  const allowed = can('radar.view')
  const q = useFounderRadar(allowed)
  if (!allowed) return null
  const brief = q.data ? buildBrief(q.data) : null
  return (
    <Link to="/radar" className="lift grain relative mb-5 flex items-center gap-4 rounded-2xl bg-linear-to-r from-navy-950 to-navy-800 p-4 text-white shadow-sm">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-400/20 text-brand-300"><Radar className="size-6" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold tracking-wide text-brand-300 uppercase">Founder Radar · leadership only</span>
        <span className="block truncate text-base font-medium">{brief ? brief.headline : 'Scanning…'}</span>
        {brief && brief.lines[0] && <span className="block truncate text-sm text-navy-200">{brief.lines.slice(0, 3).join(' · ')}</span>}
      </span>
      <ArrowRight className="size-5 shrink-0 text-brand-300" aria-hidden />
    </Link>
  )
}
