import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface KanbanColumn { key: string; label: string; accent?: string }

interface KanbanProps<T> {
  columns: KanbanColumn[]
  items: T[]
  getId: (item: T) => string
  getColumn: (item: T) => string
  renderCard: (item: T) => ReactNode
  /** Persist a move. Reject to snap the card back. */
  onMove: (item: T, toColumn: string) => Promise<void> | void
  /** Return false to forbid dropping this item on that column (card won't highlight the column). */
  canMove?: (item: T, toColumn: string) => boolean
  maxPerColumn?: number
  emptyText?: string
}

/**
 * Trello-style board. Desktop: drag & drop (HTML5). Touch / no mouse: every card gets a
 * "Move to…" dropdown. The move is shown immediately and rolls back if the server refuses it.
 */
export function Kanban<T>({ columns, items, getId, getColumn, renderCard, onMove, canMove, maxPerColumn = 60, emptyText = 'Drop here' }: KanbanProps<T>) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [pending, setPending] = useState<Record<string, string>>({})
  const dragged = dragId ? items.find((i) => getId(i) === dragId) : undefined
  const colOf = (i: T) => pending[getId(i)] ?? getColumn(i)
  const allowed = (item: T | undefined, to: string) => Boolean(item) && colOf(item!) !== to && (canMove ? canMove(item!, to) : true)

  async function move(item: T, to: string) {
    if (colOf(item) === to) return
    const id = getId(item)
    setPending((p) => ({ ...p, [id]: to }))
    try {
      await onMove(item, to)
    } catch {
      /* the caller reports the error; we just roll back */
    } finally {
      setPending((p) => { const n = { ...p }; delete n[id]; return n })
    }
  }

  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0" role="list" aria-label="Board">
      {columns.map((col) => {
        const colItems = items.filter((i) => colOf(i) === col.key)
        const highlight = over === col.key && allowed(dragged, col.key)
        return (
          <section
            key={col.key}
            role="listitem"
            aria-label={`${col.label}, ${colItems.length} cards`}
            onDragOver={(e) => { if (allowed(dragged, col.key)) { e.preventDefault(); setOver(col.key) } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === col.key ? null : o)) }}
            onDrop={(e) => { e.preventDefault(); setOver(null); const it = dragged; setDragId(null); if (it && allowed(it, col.key)) void move(it, col.key) }}
            className={cn(
              'flex max-h-[calc(100dvh-15rem)] min-h-40 w-[82vw] shrink-0 snap-start flex-col rounded-2xl bg-slate-100/80 ring-1 ring-slate-200/70 transition-colors sm:w-72',
              highlight && 'bg-brand-50 ring-2 ring-brand-400',
            )}
          >
            <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                <span className={cn('size-2.5 rounded-full', col.accent ?? 'bg-navy-500')} aria-hidden />
                {col.label}
              </h3>
              <span className="rounded-md bg-white px-1.5 text-xs font-medium text-slate-600 tabular-nums ring-1 ring-slate-200">{colItems.length}</span>
            </header>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {colItems.slice(0, maxPerColumn).map((item) => {
                const id = getId(item)
                const targets = columns.filter((c) => c.key !== colOf(item) && (canMove ? canMove(item, c.key) : true))
                return (
                  <article
                    key={id}
                    draggable
                    onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) }}
                    onDragEnd={() => { setDragId(null); setOver(null) }}
                    className={cn(
                      'cursor-grab rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200/80 transition active:cursor-grabbing',
                      dragId === id && 'rotate-1 opacity-50', pending[id] && 'opacity-70',
                    )}
                  >
                    {renderCard(item)}
                    {targets.length > 0 && (
                      <select
                        aria-label="Move to"
                        value=""
                        onChange={(e) => { if (e.target.value) void move(item, e.target.value) }}
                        className="mt-2 h-8 w-full rounded-lg border-0 bg-slate-50 px-2 text-xs text-slate-600 ring-1 ring-slate-200 pointer-fine:hidden"
                      >
                        <option value="">Move to…</option>
                        {targets.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                      </select>
                    )}
                  </article>
                )
              })}
              {colItems.length > maxPerColumn && <p className="px-1 py-2 text-center text-xs text-slate-500">+{colItems.length - maxPerColumn} more — use the list view or filters</p>}
              {colItems.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">{emptyText}</p>}
            </div>
          </section>
        )
      })}
    </div>
  )
}
