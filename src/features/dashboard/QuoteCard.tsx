import { Sparkles } from 'lucide-react'
import { quoteOfTheDay } from '@/lib/quotes'

export function QuoteCard() {
  return (
    <figure className="grain relative overflow-hidden rounded-2xl bg-navy-950 p-5 text-white shadow-sm">
      <div className="pointer-events-none absolute -top-10 -right-10 size-40 rounded-full bg-brand-400/20 blur-2xl" aria-hidden />
      <Sparkles className="size-5 text-brand-300" aria-hidden />
      <blockquote className="mt-2 text-lg leading-snug font-medium text-balance">“{quoteOfTheDay()}”</blockquote>
      <figcaption className="mt-2 text-xs text-navy-300">Today’s reminder to go make money 💰</figcaption>
    </figure>
  )
}
