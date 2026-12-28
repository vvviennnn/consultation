import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { fmtDateTime, fmtDay, fmtTime, liveSlot, manilaDay } from '../lib/dates'
import { STATUSES, categoryLabel, label, type Details, type Status, type Ticket } from '../lib/types'
import { Avatar, Banner, Dialog, Empty, Page, StatusLabel, TicketList, UrgentHelp, useAction } from '../components/ui'
import SlotPicker from '../components/SlotPicker'
import Icon from '../components/Icon'
import { statusPose } from '../components/Sir'
import { ACCEPT, TICKET_SELECT, fileProblem, upload, useTickets } from './Student'
import { StatusCounts } from './Teacher'

export function Tickets() {
  const teacher = useAuth().profile?.role === 'teacher'
  const { data, error } = useTickets()
  const [q, setQ] = useState(useSearchParams()[0].get('q') ?? '')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [day, setDay] = useState('')
  const all = data ?? []
  const shown = all.filter((t) =>
    (!status || t.status === status) && (!category || t.category === category) && (!day || manilaDay(t.created_at) === day) &&
    `${t.topic} ${t.description} ${teacher ? t.student?.full_name : ''}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Page soft={teacher ? 'Every ticket,' : 'My tickets,'} bold={teacher ? 'one list' : 'all in one place'} sub={`${all.length} ${all.length === 1 ? 'ticket' : 'tickets'} so far.`} sir="holding-paper"
      action={teacher ? <StatusCounts tickets={all} /> : <Link className="btn dark" to="/tickets/new">Send a ticket</Link>}>
      <div className="filters">
        <input type="search" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={teacher ? 'Search by name or topic' : 'Search your tickets'} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option><option value="class">Class question</option><option value="concern">Concern</option></select>
        <input type="date" aria-label="Date sent" value={day} onChange={(e) => setDay(e.target.value)} />
        <button type="button" className="btn soft small" onClick={() => { setQ(''); setCategory(''); setDay(''); setStatus('') }}>Clear filters</button>
      </div>
      <div className="tabs" role="group" aria-label="Status">
        {['', ...STATUSES].map((s) => <button key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>{s ? label(s) : `All, ${all.length}`}</button>)}
      </div>
      <Banner kind="error">{error}</Banner>
      <TicketList tickets={shown} showStudent={teacher} />
    </Page>
  )
}

type Message = { id: string; author_id: string; body: string; is_private: boolean; created_at: string; author: { full_name: string; avatar_path: string | null } | null }
type History = { id: number; new_status: Status; reason: string | null; created_at: string }
type Attachment = { id: string; path: string; file_name: string }

export function TicketDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile, classes } = useAuth()
  const manyClasses = classes.length > 1
  const teacher = profile?.role === 'teacher'
  const notice = (useLocation().state as { notice?: string } | null)?.notice
  const ticket = useLoad<Ticket>(() => supabase.from('tickets').select(TICKET_SELECT).eq('id', id!).maybeSingle(), [id])
  const messages = useLoad<Message[]>(() => supabase.from('messages').select('*, author:profiles(full_name,avatar_path)').eq('ticket_id', id!).order('created_at'), [id])
  const history = useLoad<History[]>(() => supabase.from('status_history').select('*').eq('ticket_id', id!).order('id'), [id])
  const files = useLoad<Attachment[]>(() => supabase.from('attachments').select('*').eq('ticket_id', id!).order('created_at'), [id])
  const { busy, error, setError, run } = useAction()
  const [dialog, setDialog] = useState<'' | 'decline' | 'offer' | 'cancel' | 'resolve' | 'book' | 'remove'>('')
  const [reason, setReason] = useState('')
  const [slot, setSlot] = useState('')
  const [file, setFile] = useState<File | null>(null)

  const t = ticket.data
  if (!t) return <Page soft="Ticket"><Banner kind="error">{ticket.error}</Banner><Empty>Loading, or this ticket is not yours.</Empty></Page>
  const booked = liveSlot(t.consultations)
  const open = t.status !== 'declined' && t.status !== 'resolved'
  const student = t.student?.full_name ?? 'Student'
  const first = student.split(' ')[0]
  const reload = () => { ticket.reload(); messages.reload(); history.reload() }
  const close = () => { setDialog(''); setReason(''); setSlot(''); setError('') }
  const act = async (fn: string, args: Record<string, unknown> = {}) => {
    if (await run(() => supabase.rpc(fn, { t: t.id, ...args }))) { close(); reload() }
  }
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    if (fileProblem(file)) return setError(fileProblem(file))
    if (await run(() => supabase.rpc('reply', { t: t.id, p_body: f.get('body'), p_private: f.get('private') === 'on' }))) {
      form.reset()
      if (file) { const r = await upload(t.id, file); if (r.error) setError('Your reply was sent, but the file did not upload.'); setFile(null); files.reload() }
      messages.reload()
    }
  }
  const openFile = async (a: Attachment) => {
    const r = await supabase.storage.from('attachments').createSignedUrl(a.path, 60, { download: a.file_name })
    if (r.error) setError(r.error.message); else window.location.assign(r.data.signedUrl)
  }
  // The room name comes from the booking's random id, which only this student and teacher can read.
  const join = booked?.state === 'confirmed' && Date.parse(booked.ends_at) > Date.now() &&
    <a className="btn" href={`https://meet.jit.si/isumbong-${booked.id.replace(/-/g, '')}`} target="_blank" rel="noreferrer">Join video call</a>
  const bubble = (key: string, name: string, photo: string | null | undefined, when: string, body: string, mine: boolean) => (
    <article key={key} className={mine ? 'message mine' : 'message'}>
      <Avatar name={name} path={photo} /><div><b>{name}</b> <small>{fmtDateTime(when)}</small><p>{body}</p></div>
    </article>
  )

  return (
    <Page soft={t.topic} sub={t.by_teacher ? `Consultation set by ${teacher ? 'you' : 'your teacher'} on ${fmtDateTime(t.created_at)}.` : `${categoryLabel[t.category]}. Sent ${fmtDateTime(t.created_at)}.`} sir={statusPose[t.status]}
      side={<>
        {teacher && <><h2>Student</h2><div className="person"><Avatar name={student} path={t.student?.avatar_path} /><b>{student}</b></div><StudentDetails id={t.student_id} /></>}
        {!teacher && <>
          <h2>Your consultation</h2>
          {booked ? <div className="consult"><span>{fmtDateTime(booked.starts_at)}</span>
            <span className="serif">{booked.state === 'confirmed' ? 'Confirmed' : booked.state === 'offered' ? 'Please confirm' : 'Waiting for a yes'}</span>
            <small>{fmtTime(booked.starts_at)} to {fmtTime(booked.ends_at)}</small></div> : <Empty>Nothing booked.</Empty>}
          {join && <>{join}<p className="hint">Opens in a new tab. Your teacher starts the call.</p></>}
          <div className="actions start">
            {booked?.state === 'offered' && <button className="btn" disabled={busy} onClick={() => act('confirm_time')}>Confirm this time</button>}
            {open && <button className="btn soft" onClick={() => setDialog('book')}>{booked ? 'Change time' : 'Book a time'}</button>}
            {open && booked && <button className="btn soft" onClick={() => setDialog('cancel')}>Cancel it</button>}
          </div>
        </>}
        <div className="between"><h2>Status history</h2><StatusLabel status={t.status} /></div>
        <ol className="steps">
          {history.data?.map((h) => <li key={h.id} className="done"><i><Icon name="check" size={15} /></i><span><b>{label(h.new_status)}</b>{fmtDateTime(h.created_at)}{h.reason ? `. ${h.reason}` : ''}</span></li>)}
          {t.status === 'pending' && <li className="now"><i><Icon name="clock" size={15} /></i><span><b>{teacher ? 'Waiting for your answer' : 'Your teacher is reading it'}</b>Reply due {fmtDay(t.reply_due)}</span></li>}
        </ol>
        {teacher && open && <button className="btn dark wide" onClick={() => setDialog('resolve')}>Mark as resolved</button>}
        {t.status === 'resolved' && <button className="btn soft wide" disabled={busy} onClick={() => act('reopen_ticket')}>Reopen ticket</button>}
        {!teacher && <button className="link danger-link" onClick={() => setDialog('remove')}>Cancel this ticket</button>}
        {!teacher && t.category === 'concern' && <UrgentHelp />}
      </>}>
      <Banner kind="success">{notice}</Banner>
      <Banner kind="error">{!dialog && error}</Banner>
      {teacher && open && (
        <div className="decide">
          <div>{booked ? <><small>{booked.state === 'confirmed' ? `${first} meets you` : booked.state === 'offered' ? `Waiting for ${first} to confirm` : `${first} asks to meet`}</small><b>{fmtDateTime(booked.starts_at)}</b></> : <><small>No meeting requested</small><b>Reply, accept or decline</b></>}</div>
          {join}
          {t.status !== 'accepted' && booked?.state !== 'offered' && <button className="btn" disabled={busy} onClick={() => act('accept_ticket')}>Accept</button>}
          <button className="btn white" onClick={() => setDialog('offer')}>{booked ? 'Offer a new time' : 'Book a time'}</button>
          {booked && <button className="btn white" onClick={() => setDialog('cancel')}>Cancel time</button>}
          <button className="btn white" onClick={() => setDialog('decline')}>Decline</button>
        </div>
      )}
      <div className="thread">
        {t.by_teacher
          ? bubble('first', t.teacher?.full_name ?? 'Teacher', t.teacher?.avatar_path, t.created_at, t.description, teacher)
          : bubble('first', student, t.student?.avatar_path, t.created_at, t.description, !teacher)}
        {messages.data?.map((m) => m.is_private
          ? <div key={m.id} className="private"><Icon name="note" /><div><b>Private note, only you can see this</b><p>{m.body}</p></div></div>
          : bubble(m.id, m.author?.full_name ?? 'Teacher', m.author?.avatar_path, m.created_at, m.body, m.author_id === profile?.id))}
        <div className="files">{files.data?.map((a) => <button key={a.id} className="file" onClick={() => openFile(a)}><Icon name="clip" size={18} />{a.file_name}</button>)}</div>
      </div>
      <form className="reply" onSubmit={send}>
        <textarea name="body" rows={3} maxLength={4000} required aria-label="Your reply" placeholder={teacher ? `Write a reply to ${first}` : 'Write a reply to your teacher'} />
        <div className="between">
          <label className="attach"><Icon name="clip" />{file?.name}<input type="file" accept={ACCEPT} aria-label="Attach a file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          {teacher && <label className="check"><input type="checkbox" name="private" /><span>Private note</span></label>}
          <button className="btn small" disabled={busy}>Send reply</button>
        </div>
      </form>

      {dialog === 'decline' && (
        <Dialog title="Decline this request?" cancel="Keep the request" confirm="Decline request" danger busy={busy} error={error} onClose={close} onSubmit={() => act('decline_ticket', { p_reason: reason })}>
          <p className="hint">{first} will see your reason, so they know what to do next.</p>
          <label>Reason<textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder={`Tell ${first} why, and what else might help`} required /></label>
        </Dialog>
      )}
      {dialog === 'offer' && (
        <Dialog title="Offer a new time" confirm="Send new time" busy={busy} error={error} onClose={close}
          onSubmit={() => slot ? act('offer_time', { p_slot: slot }) : setError('Choose a time first.')}>
          <p className="hint">{first} will be asked to confirm. The time is held until then.</p>
          <SlotPicker value={slot} onChange={setSlot} teacher={manyClasses ? t.teacher_id : undefined} />
        </Dialog>
      )}
      {dialog === 'cancel' && <Dialog title="Cancel this consultation?" cancel="Keep it" confirm="Cancel consultation" danger busy={busy} error={error} onClose={close} onSubmit={() => act('cancel_time')}><p className="hint">The time opens for a classmate. The ticket stays open.</p></Dialog>}
      {dialog === 'book' && (
        <Dialog title="Pick a time" confirm="Ask for this time" busy={busy} error={error} onClose={close}
          onSubmit={() => slot ? act('book_time', { p_slot: slot }) : setError('Choose a time first.')}>
          <p className="hint">Your teacher confirms it. Until then we hold the time for you.</p>
          <SlotPicker value={slot} onChange={setSlot} teacher={manyClasses ? t.teacher_id : undefined} />
        </Dialog>
      )}
      {dialog === 'remove' && (
        <Dialog title="Cancel this ticket?" cancel="Keep it" confirm="Cancel ticket" danger busy={busy} error={error} onClose={close}
          onSubmit={async () => { if (await run(() => supabase.rpc('cancel_ticket', { t: t.id }))) navigate('/tickets') }}>
          <p className="hint">The ticket and its conversation will disappear for you and your teacher. Any booked time is released. You cannot undo this.</p>
        </Dialog>
      )}
      {dialog === 'resolve' && <Dialog title="Mark this ticket resolved?" confirm="Mark resolved" busy={busy} error={error} onClose={close} onSubmit={() => act('resolve_ticket')} />}
    </Page>
  )
}

function StudentDetails({ id }: { id: string }) {
  const { data } = useLoad<Details>(() => supabase.from('profile_details').select('*').eq('user_id', id).maybeSingle(), [id])
  const rows: [string, string | null | undefined][] = [['Section', data?.section], ['LRN', data?.student_number], ['Mobile', data?.mobile],
    ['Guardian', data?.guardian_name], ['Guardian mobile', data?.guardian_mobile]]
  const filled = rows.filter(([, v]) => v)
  return filled.length ? <dl className="details">{filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null
}
