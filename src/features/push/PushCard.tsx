import { BellRing, Download, Share, Smartphone } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/display'
import { useToast } from '@/components/ui/Toast'
import { isIos, isStandalone, pushSupported, useDisablePush, useEnablePush, useInstallPrompt, usePushPublicKey, useTestNotification, useThisDevice } from './push'

/** "Get the app" + "Turn on alerts" in one friendly card. */
export function PushCard({ compact = false }: { compact?: boolean }) {
  const toast = useToast()
  const { data: key } = usePushPublicKey()
  const { data: device } = useThisDevice()
  const { canPrompt, install } = useInstallPrompt()
  const enable = useEnablePush(key)
  const disable = useDisablePush()
  const test = useTestNotification()
  const standalone = isStandalone()
  const ios = isIos()
  const on = Boolean(device?.subscribed) && device?.permission === 'granted'

  // Everything is already set up: stay out of the way on busy screens.
  if (compact && on && standalone) return null

  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error(errorMessage(e)) } }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-300 text-navy-950"><Smartphone className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-navy-950">Get the app + instant alerts 🔔</h2>
            <p className="mt-0.5 text-sm text-slate-600">Install Gari Tech HQ on your phone and get a buzz the moment a task lands on you.</p>
          </div>

          {!standalone && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 ring-1 ring-slate-200">
              <p className="font-medium text-navy-900">1 · Install it</p>
              {canPrompt ? (
                <Button className="mt-2" variant="dark" onClick={() => void run(async () => { await install() }, 'Installing…')}><Download className="size-4" /> Install app</Button>
              ) : ios ? (
                <p className="mt-1">In <strong>Safari</strong>, tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>. Then open the app from your home screen (iPhones only allow alerts from the installed app).</p>
              ) : (
                <p className="mt-1">Open your browser menu (⋮) → <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
              )}
            </div>
          )}

          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 ring-1 ring-slate-200">
            <p className="font-medium text-navy-900">{standalone ? '' : '2 · '}Alerts on this device</p>
            {!pushSupported() ? (
              <p className="mt-1 text-slate-600">{ios && !standalone ? 'Install the app first (step 1), then come back here.' : 'This browser can’t show alerts. Try Chrome, Edge or Safari (iPhone 16.4+).'}</p>
            ) : !key ? (
              <p className="mt-1 text-slate-600">Alerts aren’t switched on for the team yet — ask the founder (Settings → Alerts).</p>
            ) : device?.permission === 'denied' ? (
              <p className="mt-1 text-slate-600">Alerts are blocked for this app. Allow notifications for Gari Tech HQ in your browser or phone settings, then reload.</p>
            ) : on ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-emerald-700">✅ On for this device</span>
                <Button variant="secondary" loading={test.isPending} onClick={() => void run(() => test.mutateAsync(), 'Test sent — it should pop up in a few seconds')}><BellRing className="size-4" /> Send me a test</Button>
                <Button variant="ghost" loading={disable.isPending} onClick={() => void run(() => disable.mutateAsync(), 'Alerts turned off on this device')}>Turn off</Button>
              </div>
            ) : (
              <Button className="mt-2" variant="dark" loading={enable.isPending} onClick={() => void run(() => enable.mutateAsync(), 'Alerts are on 🔔')}><BellRing className="size-4" /> Turn on alerts</Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
