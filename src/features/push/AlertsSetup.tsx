import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy } from 'lucide-react'
import { env } from '@/lib/env'
import { errorMessage } from '@/lib/errors'
import { unwrap } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/display'
import { FormError } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { PushCard } from './PushCard'
import { generateVapidKeys } from './vapid'

interface Status { configured: boolean; enabled: boolean; people: number; devices: number; net_available: boolean }
const FUNCTION_URL = 'https://github.com/boobesh2912/garitech_crm/blob/main/supabase/functions/send-push/index.ts'

/** Founder-only: one-time setup for phone/desktop alerts, plus the founder's own device switch. */
export function AlertsSetup() {
  const qc = useQueryClient()
  const toast = useToast()
  const [keys, setKeys] = useState<{ publicKey: string; privateKey: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const status = useQuery({ queryKey: ['push', 'status'], queryFn: async () => unwrap(await supabase.rpc('push_status')) as Status })
  const setup = useMutation({
    mutationFn: async () => {
      const k = await generateVapidKeys()
      unwrap(await supabase.rpc('set_push_config', {
        p_public_key: k.publicKey, p_functions_url: `${env.supabaseUrl}/functions/v1/send-push`,
        p_anon_key: env.supabaseAnonKey, p_site_url: window.location.origin,
      }))
      return k
    },
    onSuccess: (k) => { setKeys(k); setError(null); void qc.invalidateQueries({ queryKey: ['push'] }) },
    onError: (e) => setError(errorMessage(e)),
  })
  const copy = async (v: string) => { try { await navigator.clipboard.writeText(v); toast.success('Copied') } catch { toast.error('Could not copy — select and copy it by hand.') } }
  const s = status.data

  return (
    <div className="space-y-4">
      <PushCard />
      <Card>
        <CardHeader title="Phone & desktop alerts — one-time setup 🔔" subtitle="Free. Everyone then gets a buzz when a task is assigned, access is decided, a meeting link is shared…" />
        <div className="space-y-4 p-4 text-sm text-slate-700 sm:p-5">
          <p>
            Status: {s?.configured && s.enabled ? <strong className="text-emerald-700">on</strong> : <strong className="text-amber-700">not set up yet</strong>}
            {s && <> · {s.people} {s.people === 1 ? 'person has' : 'people have'} turned alerts on ({s.devices} {s.devices === 1 ? 'device' : 'devices'})</>}
            {s && !s.net_available && <span className="block text-amber-700">Your database doesn’t have the “pg_net” extension enabled. In Supabase: Database → Extensions → search “pg_net” → enable.</span>}
          </p>
          <FormError message={error} />
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              <strong>Create the keys.</strong> Click the button; the app makes a public + private key. The public one is saved for you. <em>The private one is shown only once</em> — copy it for step 3.
              <div className="mt-2"><Button variant="dark" loading={setup.isPending} onClick={() => { if (!s?.configured || window.confirm('This replaces the old keys and switches alerts off on every device (people turn them on again). Continue?')) setup.mutate() }}>{s?.configured ? 'Make new keys' : 'Create keys'}</Button></div>
              {keys && (
                <div className="mt-3 space-y-2 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
                  <p className="font-medium text-amber-900">Private key — copy it now, it won’t be shown again:</p>
                  <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1.5 text-xs ring-1 ring-amber-200">{keys.privateKey}</code><Button size="sm" variant="secondary" onClick={() => void copy(keys.privateKey)}><Copy className="size-4" /> Copy</Button></div>
                </div>
              )}
            </li>
            <li>
              <strong>Create the sender function.</strong> Supabase → <strong>Edge Functions</strong> → <strong>Deploy a new function → Via Editor</strong> → name it exactly <code>send-push</code> → delete the sample code → paste the code from <a className="text-navy-800 underline" href={FUNCTION_URL} target="_blank" rel="noreferrer">this page</a> (open it, click <strong>Raw</strong>, select all, copy) → <strong>Deploy</strong>.
              Then open the function’s <strong>Details/Settings</strong> and turn <strong>Verify JWT off</strong>.
            </li>
            <li>
              <strong>Add the secret.</strong> Supabase → <strong>Edge Functions → Secrets</strong> → add name <code>VAPID_PRIVATE_KEY</code>, value = the private key from step 1 → <strong>Save</strong>.
            </li>
            <li>Come back here, click <strong>Turn on alerts</strong> above on your own device, then <strong>Send me a test</strong>. Share the app link with the team — each person turns alerts on once on their phone.</li>
          </ol>
          {s?.configured && s.enabled && (
            <Button variant="ghost" onClick={() => { if (window.confirm('Switch alerts off for everyone?')) void supabase.rpc('disable_push').then(() => qc.invalidateQueries({ queryKey: ['push'] })) }}>Switch alerts off for everyone</Button>
          )}
        </div>
      </Card>
    </div>
  )
}
