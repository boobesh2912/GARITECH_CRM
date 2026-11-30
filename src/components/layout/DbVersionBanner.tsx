import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { EXPECTED_SCHEMA_VERSION } from '@/lib/schema'
import { supabase } from '@/lib/supabase'

/** Warns when the app is newer than the database, so nobody gets a mystery blank page. */
export function DbVersionBanner() {
  const { isFounder } = useAuth()
  const q = useQuery({
    queryKey: ['schema_version'],
    staleTime: 10 * 60_000,
    retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('schema_version')
      return error ? 0 : (data as number)
    },
  })
  if (q.isLoading || (q.data ?? 0) >= EXPECTED_SCHEMA_VERSION) return null
  return (
    <div role="alert" className="flex items-start gap-2 bg-amber-100 px-4 py-2.5 text-sm text-amber-950 ring-1 ring-amber-300">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {isFounder
          ? <>The database is behind this version of the app (it has v{q.data ?? 0}, the app needs v{EXPECTED_SCHEMA_VERSION}). Open <strong>supabase/setup_latest.sql</strong> on GitHub, paste it into Supabase → SQL Editor and click Run. Some screens may not work until then.</>
          : <>The app is being updated — some screens may not work for a few minutes. If this stays, tell the founder.</>}
      </p>
    </div>
  )
}
