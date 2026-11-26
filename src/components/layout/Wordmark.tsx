import { cn } from '@/lib/cn'

/**
 * Text wordmark only. The official Gari Tech logo has not been supplied yet;
 * replace this with the real asset (public/brand/) once provided — do not
 * draw a substitute logo. See docs/DEVELOPMENT_PROGRESS.md.
 */
export function Wordmark({ inverted, className }: { inverted?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-1.5 text-lg font-semibold tracking-tight', className)}>
      <span className={inverted ? 'text-white' : 'text-navy-950'}>Gari Tech</span>
      <span className="rounded bg-brand-400 px-1.5 py-0.5 text-xs font-bold text-navy-950">HQ</span>
    </span>
  )
}
