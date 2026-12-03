import { useQuery } from '@tanstack/react-query'
import { cn } from '@/lib/cn'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'

interface Row { industry_id: string | null; label: string; total: number; uncalled: number; called: number; interested: number }

/** Calling leads by category: how many, how many still untouched, how many warmed up. Tap one to filter the list. */
export function CategoryOverview({ selected, onSelect }: { selected: string; onSelect: (industryId: string) => void }) {
  const { data } = useQuery({
    queryKey: ['leads', 'category-overview'], staleTime: 30_000,
    queryFn: async () => unwrap(await supabase.rpc('lead_category_overview', { p_channel: 'call' })) as Row[],
  })
  if (!data?.length) return null
  const total = data.reduce((a, r) => a + r.total, 0)
  const uncalled = data.reduce((a, r) => a + r.uncalled, 0)
  return (
    <section aria-label="Leads by category" className="mb-4 rounded-2xl bg-white p-3 ring-1 ring-slate-200/70 sm:p-4">
      <p className="mb-2 text-sm text-slate-600"><strong className="text-navy-950">{total}</strong> calling leads · <strong className="text-navy-950">{uncalled}</strong> still to call · tap a category to filter</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((r) => {
          const id = r.industry_id ?? ''
          const active = Boolean(id) && selected === id
          return (
            <button key={r.label} type="button" disabled={!id} aria-pressed={active} onClick={() => onSelect(active ? '' : id)}
              className={cn('rounded-xl px-3 py-2 text-left ring-1 ring-inset transition-colors', active ? 'bg-navy-900 text-white ring-navy-900' : 'bg-slate-50 text-navy-950 ring-slate-200 hover:bg-slate-100')}>
              <span className="flex items-baseline justify-between gap-2"><span className="truncate text-sm font-medium">{r.label}</span><span className="text-sm font-semibold tabular-nums">{r.total}</span></span>
              <span className={cn('mt-1 block h-1.5 overflow-hidden rounded-full', active ? 'bg-white/25' : 'bg-slate-200')}>
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${r.total ? (r.called / r.total) * 100 : 0}%` }} />
              </span>
              <span className={cn('mt-1 block text-[11px]', active ? 'text-navy-100' : 'text-slate-500')}>{r.uncalled} to call · {r.called} called{r.interested ? ` · 🔥 ${r.interested} interested` : ''}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
