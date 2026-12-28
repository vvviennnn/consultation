import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { addDays, fmtDateTime, fmtDay, fmtTime, greeting, manilaDay, today } from '../lib/dates'
import { STATUSES, label, type Enrolment, type Ticket } from '../lib/types'
import { Avatar, Banner, Dialog, Empty, Page, TicketList, useAction } from '../components/ui'
import BookStudent from '../components/BookStudent'
import MonthGrid, { monthDays, thisMonth } from '../components/MonthGrid'
import Icon from '../components/Icon'
import { nextConsultations, useTickets } from './Student'

export const StatusCounts = ({ tickets }: { tickets: Ticket[] }) => (
  <div className="counts">{STATUSES.map((s) => <div key={s}><span className="serif">{tickets.filter((t) => t.status === s).length}</span><b>{label(s)}</b></div>)}</div>
)

export function TeacherDashboard() {
  const { profile } = useAuth()
  const { data, error, reload } = useTickets()
  const action = useAction()
  const all = data ?? []
  const pending = all.filter((t) => t.status === 'pending').sort((a, b) => a.reply_due.localeCompare(b.reply_due))
  const booked = nextConsultations(all)
  const asking = booked.find((b) => b.c.state === 'requested')
  const waiting = new Set(pending.map((t) => t.student_id)).size
  return (
    <Page soft={waiting ? `${waiting} ${waiting === 1 ? 'student' : 'students'}` : 'All caught'} bold={waiting ? `${waiting === 1 ? 'is' : 'are'} waiting` : 'up'}
      sub={`${greeting()} ${profile?.full_name}. Today is ${today()}.`} sir={waiting ? 'waving' : 'celebrating'} action={<StatusCounts tickets={all} />}
      side={<>
        {asking && (
          <div className="decide stacked">
            <div><small>{asking.t.student?.full_name} asks to meet</small><b>{fmtDateTime(asking.c.starts_at)}</b></div>
            <div className="actions start">
              <button className="btn small" disabled={action.busy} onClick={async () => { if (await action.run(() => supabase.rpc('accept_ticket', { t: asking.t.id }))) reload() }}>Accept</button>
              <Link className="btn white small" to={`/tickets/${asking.t.id}`}>New time or decline</Link>
            </div>
          </div>
        )}
        <h2>Coming up</h2>
        {!booked.length && <Empty>Nothing booked.</Empty>}
        {booked.slice(0, 4).map(({ t, c }) => (
          <Link key={c.id} to={`/tickets/${t.id}`} className="consult">
            <span>{fmtDateTime(c.starts_at)}</span><span className="serif">{t.student?.full_name}</span><small>{c.state === 'confirmed' ? `Until ${fmtTime(c.ends_at)}` : 'Waiting for a yes'}</small>
          </Link>
        ))}
      </>}>
      <Banner kind="error">{error || action.error}</Banner>
      <div className="between"><h2>Tickets to answer</h2><Link to="/tickets">See all tickets</Link></div>
      <TicketList showStudent tickets={pending} empty="Nothing is waiting for you." />
    </Page>
  )
}

type Hours = { id: string; day: string; start_time: string; end_time: string }
const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`
}

export function Calendar() {
  const tickets = useTickets()
  const hours = useLoad<Hours[]>(() => supabase.from('open_days').select('*').gte('day', manilaDay()).order('day').order('start_time'))
  const { busy, error, run } = useAction()
  const [month, setMonth] = useState(thisMonth())
  const [picked, setPicked] = useState<string[]>([])
  const booked = nextConsultations(tickets.data ?? [])
  const today = manilaDay()
  const toggle = (d: string) => setPicked((p) => p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort())
  const everyWeekday = (weekday: number) => {
    const days = monthDays(month).filter((d) => d >= today && new Date(d + 'T00:00:00Z').getUTCDay() === weekday)
    setPicked((p) => days.every((d) => p.includes(d)) ? p.filter((d) => !days.includes(d)) : [...new Set([...p, ...days])].sort())
  }
  const addHours = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const rows = picked.map((day) => ({ day, start_time: f.get('start'), end_time: f.get('end') }))
    if (await run(() => supabase.from('open_days').upsert(rows, { onConflict: 'teacher_id,day,start_time' }))) { setPicked([]); hours.reload() }
  }
  const remove = async (ids: string[]) => { if (await run(() => supabase.from('open_days').delete().in('id', ids))) hours.reload() }
  const chosen = (hours.data ?? []).filter((h) => picked.includes(h.day))
  return (
    <Page soft="Your calendar," bold="and when you’re free" sub="Click the dates you are free, then add the time once for all of them." sir="calendar"
      action={<BookStudent />}
      side={<>
        <h2>{picked.length ? `${picked.length} ${picked.length === 1 ? 'date' : 'dates'} selected` : 'Pick your dates'}</h2>
        {picked.length ? <p className="hint">{picked.map(fmtDay).join(' · ')}</p> : <p className="hint">Click one or many dates. Click a day name, such as Mon, to select every Monday of the month.</p>}
        <form onSubmit={addHours}>
          <div className="pair"><label>From<input type="time" name="start" step={1800} defaultValue="13:00" required /></label><label>To<input type="time" name="end" step={1800} defaultValue="16:00" required /></label></div>
          <p className="hint">Each consultation is 30 minutes. For a break, add two time blocks.</p>
          <button className="btn wide" disabled={busy || !picked.length}>Add hours</button>
        </form>
        {picked.length > 0 && <button className="link" onClick={() => setPicked([])}>Clear selection</button>}
        {chosen.length > 0 && <>
          <div className="between"><h3>Open on these dates</h3><button className="link" onClick={() => remove(chosen.map((h) => h.id))}>Remove all</button></div>
          <ul className="list">{chosen.map((h) => <li key={h.id} className="row"><b className="grow">{fmtDay(h.day)}</b><span>{clock(h.start_time)} to {clock(h.end_time)}</span><button className="link" onClick={() => remove([h.id])}>Remove</button></li>)}</ul>
        </>}
      </>}>
      <Banner kind="error">{error || hours.error}</Banner>
      <MonthGrid month={month} onMonth={setMonth} onWeekday={everyWeekday} cell={(day) => (
        <div key={day} className={`cell${picked.includes(day) ? ' chosen' : ''}${day === today ? ' today' : ''}${day < today ? ' past' : ''}`}
          onClick={() => { if (day >= today) toggle(day) }}>
          <button type="button" aria-pressed={picked.includes(day)} aria-label={fmtDay(day)} disabled={day < today}>{Number(day.slice(8))}</button>
          {hours.data?.filter((h) => h.day === day).map((h) => <small key={h.id} className="open">{clock(h.start_time)}–{clock(h.end_time)}</small>)}
          {booked.filter((b) => manilaDay(b.c.starts_at) === day).map(({ t, c }) => (
            <Link key={c.id} to={`/tickets/${t.id}`} onClick={(e) => e.stopPropagation()} className={`event ${c.state === 'confirmed' ? 'accepted' : c.state === 'offered' ? 'rescheduled' : 'pending'}`}><b>{t.student?.full_name}</b>{fmtTime(c.starts_at)}</Link>
          ))}
        </div>
      )} />
    </Page>
  )
}

type Student = Enrolment & { profile: { full_name: string; email: string; avatar_path: string | null } }

export function Students() {
  const { profile, classroom, refresh } = useAuth()
  const students = useLoad<Student[]>(() => supabase.from('enrolments').select('*, profile:profiles!enrolments_student_id_fkey(full_name,email,avatar_path)').order('created_at'))
  const code = useLoad<{ join_code: string }>(() => supabase.from('class_secret').select('join_code').single())
  const tickets = useTickets()
  const { busy, error, run } = useAction()
  const [removing, setRemoving] = useState<Student | null>(null)
  const [saved, setSaved] = useState(false)
  const [q, setQ] = useState('')
  const set = async (id: string, p_status: string) => { if (await run(() => supabase.rpc('set_enrolment', { student: id, p_status }))) { setRemoving(null); students.reload() } }
  const saveClass = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    if (await run(() => supabase.from('classroom').update(f).eq('teacher_id', profile!.id))) { setSaved(true); refresh() }
  }
  const of = (status: Enrolment['status']) => students.data?.filter((s) => s.status === status) ?? []
  const count = (id: string) => tickets.data?.filter((t) => t.student_id === id).length ?? 0
  const row = (s: Student) => (
    <li key={s.student_id} className="row">
      <Avatar name={s.profile.full_name} path={s.profile.avatar_path} />
      <span className="grow"><strong>{s.profile.full_name}</strong><small>{s.profile.email}</small></span>
      {s.status === 'approved' && <Link to={`/tickets?q=${encodeURIComponent(s.profile.full_name)}`}>{count(s.student_id)} {count(s.student_id) === 1 ? 'ticket' : 'tickets'}</Link>}
      {s.status === 'approved' && <BookStudent small label="Book" student={{ id: s.student_id, name: s.profile.full_name }} />}
      {s.status !== 'approved' && <button className="btn small" disabled={busy} onClick={() => set(s.student_id, 'approved')}>Approve</button>}
      {s.status !== 'removed' && <button className="btn soft small" disabled={busy} onClick={() => setRemoving(s)}>{s.status === 'waiting' ? 'Decline' : 'Remove'}</button>}
    </li>
  )
  const joined = of('approved'), waiting = of('waiting'), removed = of('removed')
  return (
    <Page soft="Your class," bold={classroom?.name} sub={`${joined.length} joined. ${waiting.length} waiting for you.`} sir="pointing"
      action={<>
        <span className="code-chip">Class code <b>{code.data?.join_code}</b></span>
        <button className="btn dark" disabled={busy} onClick={async () => { if (await run(() => supabase.rpc('new_class_code'))) code.reload() }}>Make a new code</button>
      </>}
      side={classroom && <>
        <h2>Class details</h2>
        <form onSubmit={saveClass}>
          <label>Class name<input name="name" defaultValue={classroom.name} required /></label>
          <label>Subject<input name="subject" defaultValue={classroom.subject} /></label>
          <label>School name<input name="school_name" defaultValue={classroom.school_name} /></label>
          <label>School emergency contact<input name="emergency_contact" defaultValue={classroom.emergency_contact} /></label>
          <Banner kind="success">{saved && 'Saved.'}</Banner>
          <button className="btn wide" disabled={busy}>Save</button>
        </form>
      </>}>
      <Banner kind="error">{error || students.error}</Banner>
      <h2>Waiting for approval</h2>
      {waiting.length ? <ul className="list">{waiting.map(row)}</ul> : <Empty>No one is waiting.</Empty>}
      <div className="between"><h2>In the class</h2><input type="search" aria-label="Search by name" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {joined.length ? <ul className="list">{joined.filter((s) => s.profile.full_name.toLowerCase().includes(q.toLowerCase())).map(row)}</ul> : <Empty>No students yet. Share the class code with them.</Empty>}
      {removed.length > 0 && <><h2>Removed</h2><ul className="list">{removed.map(row)}</ul></>}
      {removing && <Dialog title={`${removing.status === 'waiting' ? 'Decline' : 'Remove'} ${removing.profile.full_name}?`} confirm="Yes" danger busy={busy} error={error} onClose={() => setRemoving(null)} onSubmit={() => set(removing.student_id, 'removed')}><p className="hint">They lose access and their future bookings are cancelled. Their tickets are kept.</p></Dialog>}
    </Page>
  )
}
