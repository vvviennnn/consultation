import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { fmtDateTime } from '../lib/dates'
import { Banner, Empty, Page, useAction } from '../components/ui'

type Note = { id: number; ticket_id: string; type: string; read_at: string | null; created_at: string; ticket: { topic: string } | null }
const TEXT: Record<string, string> = {
  new_ticket: 'New ticket', reply: 'New reply', accepted: 'Your request was accepted', declined: 'Your request was declined, with a reason', rescheduled: 'A new time was offered',
  resolved: 'Ticket resolved', reopened: 'Ticket reopened', time_requested: 'A time was requested', time_confirmed: 'A time was confirmed', time_cancelled: 'A time was cancelled',
}
export const useNotes = () => useLoad<Note[]>(() => supabase.from('notifications').select('*, ticket:tickets(topic)').order('id', { ascending: false }).limit(50))

export function NoteList({ notes }: { notes: Note[] }) {
  if (!notes.length) return <Empty>Nothing new.</Empty>
  return (
    <ul className="list notes">
      {notes.map((n) => (
        <li key={n.id} className={n.read_at ? '' : 'new'}>
          <Link className="row" to={`/tickets/${n.ticket_id}`}><i /><span className="grow"><strong>{TEXT[n.type] ?? n.type}</strong><small>{n.ticket?.topic}</small></span><small>{fmtDateTime(n.created_at)}</small></Link>
        </li>
      ))}
    </ul>
  )
}

export default function Account() {
  const { profile, refresh } = useAuth()
  const notes = useNotes()
  const { busy, error, run } = useAction()
  const [saved, setSaved] = useState('')
  const unread = notes.data?.filter((n) => !n.read_at).length ?? 0
  const markRead = async () => {
    if (await run(() => supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null))) notes.reload()
  }
  const saveName = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const full_name = String(new FormData(e.currentTarget).get('name')).trim()
    if (await run(() => supabase.from('profiles').update({ full_name }).eq('id', profile!.id))) { setSaved('Name saved.'); refresh() }
  }
  const savePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    if (await run(() => supabase.auth.updateUser({ password: String(new FormData(form).get('password')) }))) { setSaved('Password changed.'); form.reset() }
  }
  return (
    <Page soft="What’s new," bold="and your account" sub={unread ? `${unread} new ${unread === 1 ? 'notification' : 'notifications'}.` : 'You are up to date.'}
      action={<button className="btn white" disabled={busy || !unread} onClick={markRead}>Mark all as read</button>}
      side={<>
        <h2>My account</h2>
        <Banner kind="success">{saved}</Banner>
        <form onSubmit={saveName}>
          <label>Full name<input name="name" defaultValue={profile?.full_name} maxLength={80} required /></label>
          <label>School email<input value={profile?.email ?? ''} disabled /></label>
          <button className="btn wide" disabled={busy}>Save changes</button>
        </form>
        <form onSubmit={savePassword}>
          <label>New password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
          <button className="btn soft wide" disabled={busy}>Change password</button>
        </form>
        <button className="btn soft" onClick={() => supabase.auth.signOut()}>Log out</button>
      </>}>
      <Banner kind="error">{error || notes.error}</Banner>
      <h2>Notifications</h2>
      <NoteList notes={notes.data ?? []} />
    </Page>
  )
}
