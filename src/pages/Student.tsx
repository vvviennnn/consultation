import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { fmtDateTime, fmtTime, greeting, liveSlot, today } from '../lib/dates'
import type { Category, Ticket } from '../lib/types'
import { Banner, Empty, Page, TicketList, UrgentHelp, useAction } from '../components/ui'
import SlotPicker from '../components/SlotPicker'
import Icon from '../components/Icon'
import { useNotes, NoteList } from './Account'

export const TICKET_SELECT = '*, student:profiles!tickets_student_id_fkey(full_name), consultations(*)'
export const useTickets = () => useLoad<Ticket[]>(() => supabase.from('tickets').select(TICKET_SELECT).order('updated_at', { ascending: false }))

export function nextConsultations(tickets: Ticket[]) {
  return tickets.flatMap((t) => { const c = liveSlot(t.consultations); return c && Date.parse(c.ends_at) > Date.now() ? [{ t, c }] : [] })
    .sort((a, b) => a.c.starts_at.localeCompare(b.c.starts_at))
}

export function StudentDashboard() {
  const { profile } = useAuth()
  const { data, error } = useTickets()
  const notes = useNotes()
  const next = nextConsultations(data ?? []).slice(0, 3)
  return (
    <Page soft={greeting()} bold={profile?.full_name.split(' ')[0]} sub={`${today()}.`}
      action={<Link className="btn dark" to="/tickets/new">Send a ticket</Link>}
      side={<>
        <h2>Coming up</h2>
        {!next.length && <Empty>Nothing booked.</Empty>}
        {next.map(({ t, c }) => (
          <Link key={c.id} to={`/tickets/${t.id}`} className="consult">
            <span>{fmtDateTime(c.starts_at)}</span><span className="serif">{t.topic}</span>
            <small>{c.state === 'confirmed' ? `Until ${fmtTime(c.ends_at)}` : c.state === 'offered' ? 'Please confirm this new time' : 'Waiting for your teacher'}</small>
          </Link>
        ))}
        <h2>New for you</h2>
        <NoteList notes={(notes.data ?? []).filter((n) => !n.read_at).slice(0, 4)} />
        <UrgentHelp />
      </>}>
      <Banner kind="error">{error}</Banner>
      <div className="between"><h2>Your tickets</h2><Link to="/tickets">See all</Link></div>
      <TicketList tickets={(data ?? []).slice(0, 5)} empty="No tickets yet. When you send one, you can follow it here." />
      <div className="between"><h2>Need to talk instead?</h2><Link className="btn" to="/book">Book a time</Link></div>
    </Page>
  )
}

const FILE_TYPES = ['image/png', 'image/jpeg', 'application/pdf']
export const fileProblem = (f?: File | null) => f && f.size && (f.size > 5 * 1024 * 1024 || !FILE_TYPES.includes(f.type)) ? 'Attach a PNG, JPG or PDF up to 5 MB.' : ''
export async function upload(ticketId: string, file: File) {
  const path = `${ticketId}/${crypto.randomUUID()}`
  const up = await supabase.storage.from('attachments').upload(path, file)
  if (up.error) return up
  return supabase.from('attachments').insert({ ticket_id: ticketId, path, file_name: file.name, mime_type: file.type, size_bytes: file.size })
}
export const ACCEPT = FILE_TYPES.join(',')

export function NewTicket() {
  const navigate = useNavigate()
  const { busy, error, setError, run } = useAction()
  const [slot, setSlot] = useState('')
  const [version, setVersion] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (fileProblem(file)) return setError(fileProblem(file))
    let id = ''
    const ok = await run(async () => {
      const r = await supabase.rpc('create_ticket', {
        p_category: f.get('category') as Category, p_topic: f.get('topic'), p_description: f.get('description'), p_slot: slot || null,
      })
      id = r.data as string
      return r
    })
    if (!ok) { setSlot(''); setVersion((v) => v + 1); return }
    const failed = file ? (await upload(id, file)).error : null
    navigate(`/tickets/${id}`, { state: { notice: failed ? 'Your ticket was sent, but the file did not upload.' : 'Your ticket was sent.' } })
  }
  return (
    <form className="contents" onSubmit={submit}>
      <Page soft="Tell your teacher" bold="what happened" sub="Only the class teachers can read this."
        side={<>
          <h2>Ask for a time to talk</h2>
          <p className="hint">You can skip this and just get a reply.</p>
          <SlotPicker value={slot} onChange={setSlot} version={version} />
          {slot && <Banner kind="warning">We hold {fmtTime(slot)} for you until your teacher answers.</Banner>}
          <UrgentHelp />
        </>}>
        <fieldset className="choices">
          <legend>What is it about?</legend>
          <label><input type="radio" name="category" value="class" defaultChecked /><span><b>Class-related</b>Scores, lessons, projects or homework</span></label>
          <label><input type="radio" name="category" value="concern" /><span><b>A concern</b>Something that worries you in class</span></label>
        </fieldset>
        <label>Title<input name="topic" maxLength={120} required /></label>
        <label>What happened?<textarea name="description" rows={6} maxLength={4000} required /></label>
        <label className="upload"><Icon name="up" size={22} /><span><b>{file ? file.name : 'Add a photo or file'}</b>JPG, PNG or PDF, up to 5 MB</span>
          <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <Banner>Every class teacher can read your ticket. If your concern is about a teacher, you can go to the school’s own contact instead.</Banner>
        <Banner kind="error">{error}</Banner>
        <div className="actions"><Link className="btn soft" to="/dashboard">Cancel</Link><button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send ticket'}</button></div>
      </Page>
    </form>
  )
}

export function BookTime() {
  const navigate = useNavigate()
  const { data } = useTickets()
  const { busy, error, run } = useAction()
  const [ticket, setTicket] = useState('')
  const [slot, setSlot] = useState('')
  const [note, setNote] = useState('')
  const [version, setVersion] = useState(0)
  const open = (data ?? []).filter((t) => t.status !== 'resolved' && t.status !== 'declined')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await run(() => supabase.rpc('book_time', { t: ticket, p_slot: slot }))) {
      if (note.trim()) await supabase.rpc('reply', { t: ticket, p_body: note, p_private: false })
      navigate(`/tickets/${ticket}`, { state: { notice: 'Your time was requested.' } })
    } else { setSlot(''); setVersion((v) => v + 1) }
  }
  return (
    <form className="contents" onSubmit={submit}>
      <Page soft="Pick a time" bold="that suits you" sub="Each consultation is 20 minutes with your teacher."
        side={<>
          <h2>Your request</h2>
          {slot ? <div className="consult"><span>{fmtDateTime(slot)}</span><span className="serif">{fmtTime(slot)}</span></div> : <Empty>Choose a day and a time.</Empty>}
          {data && !open.length ? <p>A meeting is always about a ticket. <Link to="/tickets/new">Write one first</Link>.</p> : <>
            <label>About which ticket?
              <select value={ticket} onChange={(e) => setTicket(e.target.value)} required>
                <option value="">Choose a ticket</option>
                {open.map((t) => <option key={t.id} value={t.id}>{t.topic}{liveSlot(t.consultations) ? ' (replaces its time)' : ''}</option>)}
              </select>
            </label>
            <label>Anything to prepare?<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="Optional" /></label>
            <Banner kind="error">{error}</Banner>
            <button className="btn large wide" disabled={busy || !slot || !ticket}>Ask for this time</button>
            <p className="hint">Your teacher confirms it. Until then we hold the time for you.</p>
          </>}
        </>}>
        <SlotPicker value={slot} onChange={setSlot} version={version} />
      </Page>
    </form>
  )
}
