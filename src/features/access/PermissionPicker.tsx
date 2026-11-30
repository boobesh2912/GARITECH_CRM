import { Checkbox } from '@/components/ui/form'
import type { Permission, PermissionRow } from '@/types/db'

const TITLES: Record<string, string> = { Sales: 'Leads & calls', Tasks: 'Tasks', People: 'People', Dashboard: 'Dashboard', Reports: 'Reports', Settings: 'Settings', Money: 'Money board', Team: 'Team' }

/** Plain-language checklist of permissions, grouped by area. */
export function PermissionPicker({ options, selected, onChange }: { options: PermissionRow[]; selected: Permission[]; onChange: (next: Permission[]) => void }) {
  const cats = [...new Set(options.map((o) => o.category))]
  if (!options.length) return <p className="text-sm text-slate-500">Nothing more to give — they already have everything available.</p>
  return (
    <div className="space-y-4">
      {cats.map((c) => (
        <fieldset key={c}>
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">{TITLES[c] ?? c}</legend>
          <div className="space-y-2">
            {options.filter((o) => o.category === c).map((o) => (
              <Checkbox key={o.key} label={o.description} checked={selected.includes(o.key)}
                onChange={(e) => onChange(e.target.checked ? [...selected, o.key] : selected.filter((k) => k !== o.key))} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
