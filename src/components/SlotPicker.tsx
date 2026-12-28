import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/useLoad'
import { addDays, fmtDay, fmtTime, manilaDay, manilaHour } from '../lib/dates'
import type { Slot } from '../lib/types'
import { Banner, Empty } from './ui'
import Icon from './Icon'

/** Week of days, then the open times of the chosen day. Taken times are never listed. */
export default function SlotPicker({ value, onChange, version = 0 }: { value: string; onChange: (v: string) => void; version?: number }) {
  const [week, setWeek] = useState(0)
  const [picked, setPicked] = useState('')
  const from = addDays(manilaDay(), week * 7)
  const { data, error } = useLoad<Slot[]>(() => supabase.rpc('open_slots', { from_day: from, to_day: addDays(from, 6) }), [from, version])
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const on = (d: string) => (data ?? []).filter((s) => manilaDay(s.starts_at) === d)
  const day = days.includes(picked) && on(picked).length ? picked : days.find((d) => on(d).length)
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
      <div className="week-nav">
        <strong>{fmtDay(from)} to {fmtDay(addDays(from, 6))}</strong>
        <button type="button" className="icon-btn" aria-label="Earlier week" disabled={week === 0} onClick={() => { setWeek(week - 1); onChange('') }}><Icon name="left" /></button>
        <button type="button" className="icon-btn" aria-label="Later week" disabled={week >= 7} onClick={() => { setWeek(week + 1); onChange('') }}><Icon name="right" /></button>
      </div>
      <div className="days">
        {days.map((d) => (
          <button type="button" key={d} className={d === day ? 'day chosen' : 'day'} disabled={!on(d).length} aria-pressed={d === day}
            onClick={() => { setPicked(d); onChange('') }}>
            <small>{fmtDay(d).slice(0, 3)}</small><b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
      <Banner kind="error">{error}</Banner>
      {data && !data.length && <Empty>No open times this week. Try a later week.</Empty>}
      {group('Morning', times.filter((s) => manilaHour(s.starts_at) < 12))}
      {group('Afternoon', times.filter((s) => manilaHour(s.starts_at) >= 12))}
      <p className="hint">Meetings are 20 minutes, Philippine time, at least one day ahead. Names of other students are never shown.</p>
    </div>
  )
}
