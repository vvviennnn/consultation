// The class is in the Philippines, so every time is shown in Manila time.
const tz = 'Asia/Manila'
export const fmtDateTime = (v: string) =>
  new Intl.DateTimeFormat('en-PH', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(v))
export const fmtTime = (v: string) => new Intl.DateTimeFormat('en-PH', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(v))
export const fmtDay = (day: string) =>
  new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(day + 'T00:00:00Z'))
export const manilaDay = (d: Date | string = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(d))
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export const liveSlot = <T extends { state: string }>(list?: T[]) => list?.find((c) => ['requested', 'offered', 'confirmed'].includes(c.state))
export const manilaHour = (v: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(v)))
export const greeting = () => { const h = manilaHour(new Date().toISOString()); return h < 12 ? 'Good morning,' : h < 18 ? 'Good afternoon,' : 'Good evening,' }
export const today = () => new Intl.DateTimeFormat('en-PH', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
export function ago(v: string) {
  const min = Math.floor((Date.now() - Date.parse(v)) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 1440) return `${Math.floor(min / 60)} ${min < 120 ? 'hour' : 'hours'} ago`
  if (min < 10080) return `${Math.floor(min / 1440)} ${min < 2880 ? 'day' : 'days'} ago`
  return fmtDay(manilaDay(v))
}
