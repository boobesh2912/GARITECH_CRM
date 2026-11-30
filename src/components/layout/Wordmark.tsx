import { cn } from '@/lib/cn'
import { LogoMark } from '@/components/brand/LogoMark'

/** Gari Tech logo mark + name. On dark backgrounds the mark gets a thin light ring so the navy disc stays visible. */
export function Wordmark({ inverted, className }: { inverted?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight', className)}>
      <LogoMark className={cn('size-8 shrink-0 rounded-full', inverted && 'ring-2 ring-white/70')} />
      <span className="inline-flex items-baseline gap-1.5">
        <span className={inverted ? 'text-white' : 'text-navy-950'}>Gari Tech</span>
        <span className="rounded bg-brand-400 px-1.5 py-0.5 text-xs font-bold text-navy-950">HQ</span>
      </span>
    </span>
  )
}
