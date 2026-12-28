import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/useLoad'
import { fmtDay, fmtTime, manilaDay, manilaHour } from '../lib/dates'
import type { Slot } from '../lib/types'
import { Banner, Empty } from './ui'
import MonthGrid, { monthDays, thisMonth } from './MonthGrid'

/** A month calendar, then the open times of the chosen day. Taken times are never listed. */
export default function SlotPicker({ value, onChange, version = 0, teacher }: { value: string; onChange: (v: string) => void; version?: number; teacher?: string }) {
  const [month, setMonth] = useState(thisMonth())
  const [picked, setPicked] = useState('')
  const all = monthDays(month)
  const { data, error } = useLoad<Slot[]>(() => supabase.rpc('open_slots', { from_day: all[0], to_day: all[all.length - 1], ...(teacher && { for_teacher: teacher }) }), [month, version, teacher])
  const on = (d: string) => (data ?? []).filter((s) => manilaDay(s.starts_at) === d)
  const day = picked.startsWith(month) && on(picked).length ? picked : all.find((d) => on(d).length)
  const times = day ? on(day) : []
  const group = (title: string, list: Slot[]) => list.length > 0 && (
    <div key={title}>
      <h3>{title}</h3>
      <div className="slots">
        {list.map((s) => (
          <button type="button" key={s.starts_at} aria-pressed={value === s.starts_at}
            className={value === s.starts_at ? 'slot chosen' : 'slot'} onClick={() => onChange(value === s.starts_at ? '' : s.starts_at)}>
            {fmtTime(s.starts_at)}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div className="picker">
      <div className="picker-cols">
        <MonthGrid month={month} onMonth={(m) => { setMonth(m); onChange('') }} cell={(d) => (
          <button type="button" key={d} className={`date${d === day ? ' chosen' : ''}${d === manilaDay() ? ' today' : ''}`}
            disabled={!on(d).length} aria-pressed={d === day} aria-label={`${fmtDay(d)}, ${on(d).length} open times`}
            onClick={() => { setPicked(d); onChange('') }}>
            {Number(d.slice(8))}
          </button>
        )} />
        <div className="times">
          {day && <h2>{fmtDay(day)}</h2>}
          <Banner kind="error">{error}</Banner>
          {data && !data.length && <Empty>No open times this month. Try the next month.</Empty>}
          {group('Morning', times.filter((s) => manilaHour(s.starts_at) < 12))}
          {group('Afternoon', times.filter((s) => manilaHour(s.starts_at) >= 12))}
        </div>
      </div>
      <p className="hint">Meetings are 30 minutes, Philippine time. Names of other students are never shown.</p>
    </div>
  )
}
