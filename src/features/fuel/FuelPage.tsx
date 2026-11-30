import { useRef, useState } from 'react'
import { ImagePlus, Shuffle, Trash2 } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { celebrate } from '@/lib/celebrate'
import { errorMessage } from '@/lib/errors'
import { dayNumber, QUOTES } from '@/lib/quotes'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, PageHeader } from '@/components/ui/display'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import { useRemoveWallImage, useUploadWallImage, useWallImages } from './api'
import { Scene, SCENE_COUNT } from './scenes'

/** Motivation wall: everyone sees it; leadership adds their own pictures. */
export function FuelPage() {
  const { can } = useAuth()
  const toast = useToast()
  const wall = useWallImages()
  const upload = useUploadWallImage()
  const remove = useRemoveWallImage()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<File | null>(null)
  const [caption, setCaption] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shuffle, setShuffle] = useState(0)
  const day = dayNumber() + shuffle
  const canManage = can('motivation.manage')

  async function submit() {
    if (!pending) return
    try { await upload.mutateAsync({ file: pending, caption: caption.trim() }); toast.success('Added to the wall 🎉'); celebrate(30); setPending(null); setCaption(''); setError(null) }
    catch (e) { setError(errorMessage(e)) }
  }

  return (
    <div>
      <PageHeader title="Motivation wall 🔥" subtitle="Fuel for the team. Come back when the grind gets heavy."
        actions={<>
          <Button variant="secondary" onClick={() => setShuffle((s) => s + 1)}><Shuffle className="size-4" /> Shuffle</Button>
          {canManage && <>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose a picture"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setError(null); setCaption(''); setPending(f) } }} />
            <Button onClick={() => fileRef.current?.click()}><ImagePlus className="size-4" /> Add picture</Button>
          </>}
        </>} />

      <figure className="relative isolate mb-6 flex min-h-64 flex-col justify-end overflow-hidden rounded-3xl bg-navy-950 p-6 text-white shadow-lg sm:min-h-80 sm:p-8">
        <Scene variant={day % SCENE_COUNT} className="absolute inset-0 -z-10 size-full" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-navy-950/85 via-navy-950/30 to-transparent" aria-hidden />
        <blockquote className="max-w-2xl text-2xl leading-tight font-semibold text-balance drop-shadow sm:text-3xl">“{QUOTES[((day % QUOTES.length) + QUOTES.length) % QUOTES.length]}”</blockquote>
      </figure>

      <Card className="mb-6">
        <CardHeader title="Our pictures" subtitle={canManage ? 'Added by you — everyone sees these on their dashboard, one per day.' : 'Added by the founders.'} />
        {wall.isLoading ? <div className="h-40 animate-pulse bg-slate-100" /> : !wall.data?.length ? (
          <EmptyState icon={<ImagePlus className="size-6" />} title="No pictures yet" description={canManage ? 'Add the images that pump you up — your own artwork or AI images you created. They’ll rotate on everyone’s dashboard.' : 'The founders haven’t added any yet. The built-in art below rotates daily.'}
            action={canManage ? <Button onClick={() => fileRef.current?.click()}><ImagePlus className="size-4" /> Add the first one</Button> : undefined} />
        ) : (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4">
            {wall.data.map((img) => (
              <figure key={img.id} className="lift group relative aspect-[4/5] overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
                <img src={img.url} alt={img.caption ?? 'Motivation'} loading="lazy" className="size-full object-cover" />
                {img.caption && <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent p-3 text-sm font-medium text-white">{img.caption}</figcaption>}
                {canManage && (
                  <button type="button" aria-label="Remove picture" onClick={() => { if (window.confirm('Remove this picture from the wall?')) void remove.mutateAsync(img).then(() => toast.success('Removed')).catch((e) => toast.error(errorMessage(e))) }}
                    className="absolute top-2 right-2 rounded-full bg-black/55 p-2 text-white opacity-100 hover:bg-red-600 sm:opacity-0 sm:group-hover:opacity-100"><Trash2 className="size-4" /></button>
                )}
              </figure>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Built-in posters" subtitle="Original artwork that ships with the app." />
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
          {Array.from({ length: SCENE_COUNT }, (_, i) => (
            <figure key={i} className="lift relative aspect-video overflow-hidden rounded-xl ring-1 ring-slate-200">
              <Scene variant={i} className="size-full" />
              <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-navy-950/85 to-transparent p-2.5 text-xs leading-snug font-medium text-white">{QUOTES[(i * 3) % QUOTES.length]}</figcaption>
            </figure>
          ))}
        </div>
      </Card>

      <Dialog open={Boolean(pending)} onClose={() => setPending(null)} size="sm" title="Add to the wall" description={pending?.name}
        footer={<><Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button><Button variant="dark" loading={upload.isPending} onClick={() => void submit()}>Add picture</Button></>}>
        <div className="space-y-4">
          <FormError message={error} />
          {pending && <img src={URL.createObjectURL(pending)} alt="Preview" className="max-h-64 w-full rounded-xl object-contain ring-1 ring-slate-200" onLoad={(e) => URL.revokeObjectURL((e.target as HTMLImageElement).src)} />}
          <Field label="Caption (optional)" hint="Shows on the picture and as the daily line on dashboards.">{(id, d) => <Input id={id} aria-describedby={d} maxLength={140} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Your next client is waiting. Dial." />}</Field>
          <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">Only add pictures you made or have the right to use (for example art you generated yourself). Images from Pinterest or elsewhere belong to their creators.</p>
        </div>
      </Dialog>
    </div>
  )
}
