import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'
import { b64url, urlBase64ToUint8Array } from './vapid'

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallEvent | null = null
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent })
  window.addEventListener('appinstalled', () => { deferred = null })
}

export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true)
export const isIos = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** True once the browser has offered to install the app (Android / desktop Chrome & Edge). */
export function useInstallPrompt() {
  const [canPrompt, setCanPrompt] = useState(deferred !== null)
  useEffect(() => {
    const on = () => setCanPrompt(deferred !== null)
    window.addEventListener('beforeinstallprompt', on)
    window.addEventListener('appinstalled', on)
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', on) }
  }, [])
  return {
    canPrompt,
    install: async () => { if (!deferred) return false; await deferred.prompt(); const r = await deferred.userChoice; deferred = null; setCanPrompt(false); return r.outcome === 'accepted' },
  }
}

export function usePushPublicKey() {
  return useQuery({ queryKey: ['push', 'key'], staleTime: 5 * 60_000, queryFn: async () => unwrap(await supabase.rpc('get_push_public_key')) as string | null })
}

async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

export function useThisDevice() {
  return useQuery({ queryKey: ['push', 'device'], queryFn: async () => ({ subscribed: Boolean(await currentSubscription()), permission: pushSupported() ? Notification.permission : 'denied' as NotificationPermission }) })
}

export function useEnablePush(publicKey: string | null | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!publicKey) throw new Error('Notifications have not been switched on by the founder yet.')
      if (!pushSupported()) throw new Error('This browser cannot receive notifications.')
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser or phone settings, then try again.')
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))
      await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) })
      const j = sub.toJSON()
      const p256dh = j.keys?.p256dh ?? b64url(new Uint8Array(sub.getKey('p256dh')!))
      const auth = j.keys?.auth ?? b64url(new Uint8Array(sub.getKey('auth')!))
      unwrap(await supabase.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth, p_user_agent: navigator.userAgent }))
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['push'] }),
  })
}

export function useDisablePush() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const sub = await currentSubscription()
      if (!sub) return
      unwrap(await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint }))
      await sub.unsubscribe()
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['push'] }),
  })
}

export function useTestNotification() {
  return useMutation({ mutationFn: async () => unwrap(await supabase.rpc('send_test_notification')) })
}
