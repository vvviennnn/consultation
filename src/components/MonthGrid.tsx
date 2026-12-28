import type { ReactNode } from 'react'
import { addDays, manilaDay } from '../lib/dates'
import Icon from './Icon'

export const thisMonth = () => manilaDay().slice(0, 7)
const shift = (month: string, n: number) => {
  const d = new Date(month + '-01T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 7)
}
export const monthName = (month: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(month + '-01T00:00:00Z'))
export const monthDays = (month: string) => {
  const days: string[] = []
  for (let d = month + '-01'; d.startsWith(month); d = addDays(d, 1)) days.push(d)
  return days
}
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A whole month, Sunday first. `cell` draws one day. */
export default function MonthGrid({ month, onMonth, cell, onWeekday }: {
  month: string; onMonth: (m: string) => void; cell: (day: string) => ReactNode; onWeekday?: (weekday: number) => void
}) {
  const blanks = new Date(month + '-01T00:00:00Z').getUTCDay()
  return (
    <div className="month">
      <div className="week-nav">
        <strong>{monthName(month)}</strong>
        <button type="button" className="icon-btn" aria-label="Previous month" disabled={month <= thisMonth()} onClick={() => onMonth(shift(month, -1))}><Icon name="left" /></button>
        <button type="button" className="icon-btn" aria-label="Next month" disabled={month >= shift(thisMonth(), 6)} onClick={() => onMonth(shift(month, 1))}><Icon name="right" /></button>
      </div>
      <div className="month-grid">
        {WEEKDAYS.map((w, i) => onWeekday
          ? <button type="button" key={w} className="weekday" title={`Select every ${w}`} onClick={() => onWeekday(i)}>{w}</button>
          : <span key={w} className="weekday">{w}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={'b' + i} />)}
        {monthDays(month).map(cell)}
      </div>
    </div>
  )
}
