import { useEffect, useState } from 'react'
import { LogIn, LogOut, Timer } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { formatTime } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { formatDuration, useCheckIn, useCheckOut, useMySession } from './api'

const FORGOT_AFTER_SECONDS = 16 * 3600

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t) }, [intervalMs])
  return now
}

/** One-tap check-in / check-out. Lives in the database, so closing the tab does NOT check you out. */
export function CheckInCard() {
  const { profile } = useAuth()
  const toast = useToast()
  const q = useMySession(profile!.id)
  const checkIn = useCheckIn()
  const checkOut = useCheckOut()
  const now = useNow()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const s = q.data
  const elapsed = s ? Math.max(0, Math.round((now - new Date(s.checked_in_at).getTime()) / 1000)) : 0
  const forgot = elapsed > FORGOT_AFTER_SECONDS

  async function doCheckIn() {
    try { await checkIn.mutateAsync(); toast.success('Checked in. Let’s get it 🚀') } catch (e) { toast.error(errorMessage(e)) }
  }
  async function doCheckOut() {
    try { await checkOut.mutateAsync(note); toast.success(`Checked out · ${formatDuration(elapsed)} today. Rest well 😴`); setOpen(false); setNote('') }
    catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Card className={s ? 'bg-gradient-to-br from-emerald-50 to-white ring-emerald-200' : undefined}>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${s ? 'bg-emerald-600 text-white' : 'bg-navy-50 text-navy-700'}`}><Timer className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          {q.isLoading ? <p className="text-sm text-slate-500">Checking…</p> : s ? (
            <>
              <p className="text-sm font-semibold text-navy-950">You’re checked in 🟢 <span className="font-normal text-slate-600">since {formatTime(s.checked_in_at)} · {formatDuration(elapsed)}</span></p>
              <p className="text-xs text-slate-500">{forgot ? 'This looks like an old session — check out now and tell the founder the real time.' : 'Stays on even if you close this tab. Check out when you’re done for the day.'}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-navy-950">Not checked in</p>
              <p className="text-xs text-slate-500">Tap when you start working. It stays on until you check out.</p>
            </>
          )}
        </div>
        {s ? (
          <Button variant="dark" onClick={() => { setError(null); setOpen(true) }}><LogOut className="size-4" /> Check out</Button>
        ) : (
          <Button loading={checkIn.isPending} disabled={q.isLoading} onClick={() => void doCheckIn()}><LogIn className="size-4" /> Check in</Button>
        )}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} size="sm" title="Check out" description={`Worked ${formatDuration(elapsed)} since ${s ? formatTime(s.checked_in_at) : ''}`}
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Not yet</Button><Button variant="dark" loading={checkOut.isPending} onClick={() => void doCheckOut()}>Check out</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          <Field label="What did you get done? (optional)" hint="A quick line helps the founder see your day.">
            {(id, d) => <Textarea id={id} aria-describedby={d} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Called 25 leads, 3 interested, sent 2 reels for review" />}
          </Field>
        </div>
      </Dialog>
    </Card>
  )
}
