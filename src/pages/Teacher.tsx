import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { addDays, fmtDateTime, fmtDay, fmtTime, greeting, manilaDay, today } from '../lib/dates'
import { STATUSES, label, type Enrolment, type Ticket } from '../lib/types'
import { Avatar, Banner, Dialog, Empty, Page, TicketList, useAction } from '../components/ui'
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
      sub={`${greeting()} ${profile?.full_name}. Today is ${today()}.`} action={<StatusCounts tickets={all} />}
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

type Hours = { id: string; weekday: number; start_time: string; end_time: string }
type Blocked = { day: string; reason: string }
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function Calendar() {
  const tickets = useTickets()
  const hours = useLoad<Hours[]>(() => supabase.from('weekly_hours').select('*').order('weekday').order('start_time'))
  const blocked = useLoad<Blocked[]>(() => supabase.from('blocked_dates').select('*').gte('day', manilaDay()).order('day'))
  const { busy, error, run } = useAction()
  const [week, setWeek] = useState(0)
  const from = addDays(manilaDay(), week * 7)
  const booked = nextConsultations(tickets.data ?? [])
  const save = async (reload: () => void, fn: () => PromiseLike<{ error: { message: string } | null }>) => { if (await run(fn)) reload() }
  const addHours = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    save(hours.reload, () => supabase.from('weekly_hours').insert({ weekday: Number(f.get('weekday')), start_time: f.get('start'), end_time: f.get('end') }))
  }
  const addBlock = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    save(blocked.reload, () => supabase.from('blocked_dates').upsert({ day: f.get('day'), reason: f.get('reason') }, { onConflict: 'teacher_id,day' }))
  }
  return (
    <Page soft="Your week," bold="and when you’re free" sub="Students can book inside your weekly hours."
      action={<div className="week-nav">
        <button className="icon-btn" aria-label="Earlier week" disabled={week === 0} onClick={() => setWeek(week - 1)}><Icon name="left" /></button>
        <strong>{fmtDay(from)} to {fmtDay(addDays(from, 6))}</strong>
        <button className="icon-btn" aria-label="Later week" onClick={() => setWeek(week + 1)}><Icon name="right" /></button>
      </div>}
      side={<>
        <h2>My weekly hours</h2>
        <ul className="list">{hours.data?.map((h) => <li key={h.id} className="row"><b className="grow">{WEEKDAYS[h.weekday]}</b><span>{h.start_time.slice(0, 5)} to {h.end_time.slice(0, 5)}</span><button className="link" onClick={() => save(hours.reload, () => supabase.from('weekly_hours').delete().eq('id', h.id))}>Remove</button></li>)}</ul>
        {hours.data && !hours.data.length && <Empty>No hours yet, so students cannot book.</Empty>}
        <form onSubmit={addHours}>
          <label>Day<select name="weekday" defaultValue="1">{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
          <div className="pair"><label>From<input type="time" name="start" required /></label><label>To<input type="time" name="end" required /></label></div>
          <p className="hint">For a break, add two blocks on the same day. Each consultation is 20 minutes.</p>
          <button className="btn wide" disabled={busy}>Add hours</button>
        </form>
        <h2>Days off</h2>
        <ul className="list">{blocked.data?.map((b) => <li key={b.day} className="row"><span className="grow">{fmtDay(b.day)} {b.reason}</span><button className="link" onClick={() => save(blocked.reload, () => supabase.from('blocked_dates').delete().eq('day', b.day))}>Remove</button></li>)}</ul>
        <form onSubmit={addBlock}>
          <label>Date<input type="date" name="day" min={manilaDay()} required /></label>
          <label>Reason (only you)<input name="reason" /></label>
          <button className="btn soft wide" disabled={busy}>Block a day off</button>
        </form>
      </>}>
      <Banner kind="error">{error}</Banner>
      <div className="week">
        {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
          const off = blocked.data?.find((b) => b.day === day)
          const open = !off && hours.data?.filter((h) => h.weekday === new Date(day + 'T00:00:00Z').getUTCDay())
          return (
            <div key={day}>
              <header><small>{fmtDay(day).slice(0, 3)}</small><span className="serif">{Number(day.slice(8))}</span></header>
              {off && <small>Day off</small>}
              {open && open.map((h) => <small key={h.id} className="open">{h.start_time.slice(0, 5)} to {h.end_time.slice(0, 5)}</small>)}
              {booked.filter((b) => manilaDay(b.c.starts_at) === day).map(({ t, c }) => (
                <Link key={c.id} to={`/tickets/${t.id}`} className={`event ${c.state === 'confirmed' ? 'accepted' : c.state === 'offered' ? 'rescheduled' : 'pending'}`}><b>{t.student?.full_name}</b>{fmtTime(c.starts_at)}</Link>
              ))}
            </div>
          )
        })}
      </div>
    </Page>
  )
}

type Student = Enrolment & { profile: { full_name: string; email: string } }

export function Students() {
  const { profile, classroom, refresh } = useAuth()
  const students = useLoad<Student[]>(() => supabase.from('enrolments').select('*, profile:profiles!enrolments_student_id_fkey(full_name,email)').order('created_at'))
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
      <Avatar name={s.profile.full_name} />
      <span className="grow"><strong>{s.profile.full_name}</strong><small>{s.profile.email}</small></span>
      {s.status === 'approved' && <Link to={`/tickets?q=${encodeURIComponent(s.profile.full_name)}`}>{count(s.student_id)} {count(s.student_id) === 1 ? 'ticket' : 'tickets'}</Link>}
      {s.status !== 'approved' && <button className="btn small" disabled={busy} onClick={() => set(s.student_id, 'approved')}>Approve</button>}
      {s.status !== 'removed' && <button className="btn soft small" disabled={busy} onClick={() => setRemoving(s)}>{s.status === 'waiting' ? 'Decline' : 'Remove'}</button>}
    </li>
  )
  const joined = of('approved'), waiting = of('waiting'), removed = of('removed')
  return (
    <Page soft="Your class," bold={classroom?.name} sub={`${joined.length} joined. ${waiting.length} waiting for you.`}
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
