import type { ReactNode } from 'react'
import { Wordmark } from '@/components/layout/Wordmark'
import { dayNumber, quoteOfTheDay } from '@/lib/quotes'
import { Scene } from '@/features/fuel/scenes'

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grain relative flex min-h-dvh flex-col bg-navy-950 lg:flex-row">
      <div className="flex flex-col justify-between px-6 pt-8 pb-6 lg:w-[44%] lg:p-12">
        <Wordmark inverted />
        <div className="mt-6 lg:mt-0">
          <p className="hidden text-3xl font-semibold leading-tight text-white lg:block">
            One place for every lead, call, follow-up and task.
          </p>
          <blockquote className="relative isolate flex min-h-40 max-w-md flex-col justify-end overflow-hidden rounded-2xl p-5 ring-1 ring-white/15 lg:mt-8 lg:min-h-56">
            <Scene variant={dayNumber()} className="absolute inset-0 -z-10 size-full" />
            <div className="absolute inset-0 -z-10 bg-linear-to-t from-navy-950/90 via-navy-950/40 to-transparent" aria-hidden />
            <p className="text-lg leading-snug font-semibold text-white lg:text-xl">“{quoteOfTheDay()}”</p>
            <p className="mt-2 text-xs text-white/75">Today’s reminder to go make money 💰</p>
          </blockquote>
        </div>
        <p className="hidden text-xs text-navy-300 lg:block">Gari Tech · Mylapore, Chennai</p>
      </div>
      <div className="flex flex-1 items-start justify-center rounded-t-3xl bg-canvas px-4 py-8 sm:items-center lg:rounded-none lg:rounded-l-3xl">
        <div className="w-full max-w-md">
          <h1 className="text-2xl font-semibold tracking-tight text-navy-950">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  )
}
