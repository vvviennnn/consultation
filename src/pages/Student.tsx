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

export const TICKET_SELECT = '*, student:profiles!tickets_student_id_fkey(full_name,avatar_path), teacher:profiles!tickets_teacher_id_fkey(full_name,avatar_path), consultations(*)'
export const useTickets = () => useLoad<Ticket[]>(() => supabase.from('tickets').select(TICKET_SELECT).order('updated_at', { ascending: false }))

export function nextConsultations(tickets: Ticket[]) {
  return tickets.flatMap((t) => { const c = liveSlot(t.consultations); return c && Date.parse(c.ends_at) > Date.now() ? [{ t, c }] : [] })
    .sort((a, b) => a.c.starts_at.localeCompare(b.c.starts_at))
}

export function StudentDashboard() {
  const { profile } = useAuth()
  const { data, error } = useTickets()
  const next = nextConsultations(data ?? []).slice(0, 3)
  return (
    <Page soft={greeting()} bold={profile?.full_name.split(' ')[0]} sub={`${today()}.`} sir="waving"
      action={<Link className="btn dark" to="/tickets/new">Send a ticket</Link>}
      side={<>
        <h2>Coming up</h2>
        {!next.length && <Empty>Nothing booked.</Empty>}
        {next.map(({ t, c }) => (
          <Link key={c.id} to={`/tickets/${t.id}`} className="consult">
            <span>{fmtDateTime(c.starts_at)}</span><span className="serif">{t.topic}</span>
            <small>{c.state === 'confirmed' ? `Until ${fmtTime(c.ends_at)}` : c.state === 'offered' ? 'Please confirm this time' : 'Waiting for your teacher'}</small>
          </Link>
        ))}
        <UrgentHelp />
      </>}>
      <Banner kind="error">{error}</Banner>
      <div className="between"><h2>Your tickets</h2><Link to="/tickets">See all</Link></div>
      <TicketList tickets={(data ?? []).slice(0, 5)} empty="No tickets yet. When you send one, you can follow it here." />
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
  const { classes } = useAuth()
  const joined = classes.filter((c) => c.status === 'approved')
  const [chosen, setChosen] = useState('')
  const teacher = joined.length === 1 ? joined[0].teacher_id : chosen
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
        p_category: f.get('category') as Category, p_topic: f.get('topic'), p_description: f.get('description'), p_slot: slot || null, ...(joined.length > 1 && { p_teacher: teacher }),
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
      <Page soft="Tell your teacher" bold="what happened" sub="Only your teacher can read this." sir="listening"
        side={<>
          <h2>Ask for a time to talk</h2>
          <p className="hint">You can skip this and just get a reply.</p>
          {!teacher ? <Empty>Choose a class first to see its free times.</Empty> : <SlotPicker value={slot} onChange={setSlot} version={version} teacher={joined.length > 1 ? teacher : undefined} />}
          {slot && <Banner kind="warning">We hold {fmtTime(slot)} for you until your teacher answers.</Banner>}
          <UrgentHelp />
        </>}>
        {joined.length > 1 && <label>Which class is this for?
          <select value={chosen} onChange={(e) => { setChosen(e.target.value); setSlot('') }} required>
            <option value="">Choose a class</option>
            {joined.map((c) => <option key={c.teacher_id} value={c.teacher_id}>{c.room?.name}, {c.teacher?.full_name}</option>)}
          </select>
        </label>}
        <fieldset className="choices">
          <legend>What is it about?</legend>
          <label><input type="radio" name="category" value="class" defaultChecked /><span><b>Class-related</b>Scores, lessons, projects or homework</span></label>
          <label><input type="radio" name="category" value="concern" /><span><b>A concern</b>Something that worries you in class</span></label>
        </fieldset>
        <label>Title<input name="topic" maxLength={120} required /></label>
        <label>What happened?<textarea name="description" rows={6} maxLength={4000} required /></label>
        <label className="upload"><Icon name="up" size={22} /><span><b>{file ? file.name : 'Add a photo or file'}</b>JPG, PNG or PDF, up to 5 MB</span>
          <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <Banner>Your teacher reads every ticket. If your concern is about your teacher, you can go to the school’s own contact instead.</Banner>
        <Banner kind="error">{error}</Banner>
        <div className="actions"><Link className="btn soft" to="/dashboard">Cancel</Link><button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send ticket'}</button></div>
      </Page>
    </form>
  )
}
