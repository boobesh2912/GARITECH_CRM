import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { DashboardMetrics } from '@/types/db'

export function useDashboardMetrics(from: Date, to: Date, userId: string | null) {
  return useQuery({
    queryKey: ['dashboard', from.toISOString(), to.toISOString(), userId],
    placeholderData: keepPreviousData,
    refetchInterval: 120_000,
    queryFn: async () => unwrap(await supabase.rpc('dashboard_metrics', {
      p_from: from.toISOString(), p_to: to.toISOString(), p_user: userId, p_tz: 'Asia/Kolkata',
    })) as DashboardMetrics,
  })
}
