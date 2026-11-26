import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/display'
import { formatDate } from '@/lib/format'
import { useNameOf } from '@/lib/queries'
import type { DuplicateMatch } from '@/types/db'
import { MATCH_LABELS } from './labels'
import { StageBadge } from './ui'

/** Shows likely duplicates. Never blocks saving — the user decides. */
export function DuplicateWarning({ matches }: { matches: DuplicateMatch[] }) {
  const nameOf = useNameOf()
  if (!matches.length) return null
  return (
    <div role="status" className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-900">
            {matches.length === 1 ? 'This may already be in the CRM' : `${matches.length} possible duplicates found`}
          </p>
          <p className="mt-0.5 text-xs text-amber-800">Open a record to compare. If this is genuinely a separate business, you can still save.</p>
          <ul className="mt-3 space-y-2">
            {matches.map((m) => (
              <li key={m.id} className="rounded-lg bg-white p-3 ring-1 ring-amber-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/leads/${m.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-navy-900 hover:underline">
                    {m.business_name} <ExternalLink className="size-3.5" aria-label="opens in a new tab" />
                  </Link>
                  <StageBadge stageKey={m.stage_key} />
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {[m.city, m.phone, m.email].filter(Boolean).join(' · ') || 'No contact details'} · Owner: {nameOf(m.owner_id)} · Added {formatDate(m.created_at)}
                  {m.archived_at && ' · Archived'}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.match_reasons.map((r) => <Badge key={r} tone="amber">{MATCH_LABELS[r] ?? r}</Badge>)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
