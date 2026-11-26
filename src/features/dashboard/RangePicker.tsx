import { useState } from 'react'
import { computeRange, todayYmd, ymdToString, type DateRange, type RangeKey } from '@/lib/dates'
import { Input, Select } from '@/components/ui/form'

export function RangePicker({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const today = ymdToString(todayYmd())
  const [custom, setCustom] = useState({ from: today, to: today })
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Date range" className="w-auto min-w-40" value={value.key}
        onChange={(e) => onChange(computeRange(e.target.value as RangeKey, custom))}>
        <option value="today">Today</option>
        <option value="week">This week</option>
        <option value="month">This month</option>
        <option value="last7">Last 7 days</option>
        <option value="last30">Last 30 days</option>
        <option value="custom">Custom range</option>
      </Select>
      {value.key === 'custom' && (
        <>
          <Input type="date" aria-label="From" className="w-auto" value={custom.from} max={custom.to}
            onChange={(e) => { const c = { ...custom, from: e.target.value }; setCustom(c); onChange(computeRange('custom', c)) }} />
          <Input type="date" aria-label="To" className="w-auto" value={custom.to} min={custom.from}
            onChange={(e) => { const c = { ...custom, to: e.target.value }; setCustom(c); onChange(computeRange('custom', c)) }} />
        </>
      )}
    </div>
  )
}
