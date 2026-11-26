import { Wordmark } from '@/components/layout/Wordmark'

/** Shown when the build has no Supabase configuration. Never fakes a working backend. */
export function SetupRequired() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <Wordmark />
        <h1 className="mt-4 text-lg font-semibold text-navy-950">Backend not configured</h1>
        <p className="mt-2 text-sm text-slate-600">
          This build has no Supabase connection. Set <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_ANON_KEY</code> (in <code>.env.local</code> or the Vercel project settings) and rebuild.
          See <code>docs/DEPLOYMENT.md</code>.
        </p>
      </div>
    </div>
  )
}
