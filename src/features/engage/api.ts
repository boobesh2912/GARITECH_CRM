import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import type { DailyProgress, Win } from '@/types/db'

export function useDailyProgress() {
  return useQuery({
    queryKey: ['engage', 'progress'],
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await supabase.rpc('my_daily_progress')) as DailyProgress,
  })
}

export function useTeamWins() {
  return useQuery({
    queryKey: ['engage', 'wins'],
    refetchInterval: 120_000,
    queryFn: async () => unwrap(await supabase.rpc('team_wins', { p_limit: 10 })) as Win[],
  })
}
