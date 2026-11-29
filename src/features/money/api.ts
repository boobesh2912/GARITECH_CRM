import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { FinanceEntry, FinanceOverview } from '@/types/db'

export const KIND_LABEL: Record<FinanceEntry['kind'], string> = {
  investment: 'Invested', return: 'Returns (money we got)', expense: 'Expense',
}

export function useFinanceOverview(enabled: boolean) {
  return useQuery({
    queryKey: ['finance', 'overview'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('finance_overview')) as FinanceOverview,
  })
}

export function useFinanceEntries(enabled: boolean) {
  return useQuery({
    queryKey: ['finance', 'entries'],
    enabled,
    queryFn: async () => unwrap(await supabase.from('finance_entries').select('*').is('archived_at', null)
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(300)) as FinanceEntry[],
  })
}

export function useAddFinanceEntry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { kind: FinanceEntry['kind']; amountPaise: number; date: string; category?: string; note?: string; periodStart?: string }) =>
      unwrap(await supabase.rpc('add_finance_entry', {
        p_kind: a.kind, p_amount_paise: a.amountPaise, p_entry_date: a.date, p_category: a.category || null,
        p_note: a.note || null, p_period_start: a.periodStart || null,
      })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  })
}

export function useArchiveFinanceEntry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; reason?: string }) => unwrap(await supabase.rpc('archive_finance_entry', { p_id: a.id, p_reason: a.reason || null })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  })
}
