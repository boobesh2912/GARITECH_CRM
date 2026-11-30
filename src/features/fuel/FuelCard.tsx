import { Link } from 'react-router-dom'
import { ArrowRight, Sparkles } from 'lucide-react'
import { dayNumber, quoteOfTheDay } from '@/lib/quotes'
import { Scene, SCENE_COUNT } from './scenes'
import { useWallImages } from './api'

/** Dashboard hero: today's picture (an uploaded one if there are any, otherwise built-in art) + today's line. */
export function FuelCard() {
  const wall = useWallImages()
  const day = dayNumber()
  const uploaded = wall.data ?? []
  const pick = uploaded.length ? uploaded[day % uploaded.length] : null
  const quote = pick?.caption || quoteOfTheDay()
  return (
    <figure className="group relative isolate flex min-h-52 flex-col justify-end overflow-hidden rounded-2xl bg-navy-950 p-5 text-white shadow-sm">
      {pick ? <img src={pick.url} alt="" className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-700 group-hover:scale-105" />
        : <Scene variant={day % SCENE_COUNT} className="absolute inset-0 -z-10 size-full transition-transform duration-700 group-hover:scale-105" />}
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-navy-950/90 via-navy-950/40 to-transparent" aria-hidden />
      <Sparkles className="size-5 text-brand-300" aria-hidden />
      <blockquote className="mt-2 max-w-xl text-xl leading-snug font-semibold text-balance drop-shadow">“{quote}”</blockquote>
      <figcaption className="mt-3 flex items-center justify-between gap-3 text-xs text-white/80">
        <span>Today’s fuel 🔥 go make some money 💰</span>
        <Link to="/fuel" className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-medium text-white backdrop-blur hover:bg-white/25">More fuel <ArrowRight className="size-3.5" aria-hidden /></Link>
      </figcaption>
    </figure>
  )
}

