import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/useLoad'
import { bump } from '../lib/live'
import { ago } from '../lib/dates'
import { Avatar, Banner, Empty, useAction } from './ui'
import Icon from './Icon'

export type Note = {
  id: number; ticket_id: string | null; type: string; read_at: string | null; created_at: string
  ticket: { topic: string } | null; actor: { full_name: string; avatar_path: string | null } | null
}
const TEXT: Record<string, [string, string]> = {
  new_ticket: ['sent a new ticket', 'Ticket'], reply: ['replied on', 'Message'], accepted: ['accepted your request', 'Ticket'],
  declined: ['declined your request, with a reason', 'Ticket'], rescheduled: ['offered a new time for', 'Consultation'],
  resolved: ['marked resolved', 'Ticket'], reopened: ['reopened', 'Ticket'], time_requested: ['asked for a time about', 'Consultation'],
  time_confirmed: ['confirmed the time for', 'Consultation'], time_cancelled: ['cancelled the time for', 'Consultation'],
  consultation_set: ['wants to meet with you about', 'Consultation'],
  ticket_cancelled: ['cancelled a ticket', 'Ticket'],
}
const useNotes = () => useLoad<Note[]>(() => supabase.from('notifications')
  .select('*, ticket:tickets(topic), actor:profiles!notifications_actor_id_fkey(full_name,avatar_path)').order('id', { ascending: false }).limit(50))

const setRead = async (id: number | null, read: boolean) => {
  const q = supabase.from('notifications').update({ read_at: read ? new Date().toISOString() : null })
  const r = await (id === null ? q.is('read_at', null) : q.eq('id', id))
  if (!r.error) bump()
  return r
}

// A short "ting". Browsers only allow sound after the person has clicked somewhere on the page.
let audio: AudioContext | undefined
const unlock = () => { audio ??= new AudioContext(); if (audio.state === 'suspended') audio.resume() }
function ting() {
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime
  for (const [freq, loud] of [[1568, 0.18], [3136, 0.05]]) {
    const osc = audio.createOscillator(), gain = audio.createGain()
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(loud, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
    osc.connect(gain).connect(audio.destination)
    osc.start(t); osc.stop(t + 1)
  }
}

function NoteList({ notes, onOpen }: { notes: Note[]; onOpen: () => void }) {
  const navigate = useNavigate()
  const { error, run } = useAction()
  const [menu, setMenu] = useState<number | null>(null)
  if (!notes.length) return <div className="all-clear"><img src="mascot-wave.png" alt="" className="buddy" /><Empty>Nothing new.</Empty></div>
  const open = (n: Note) => {
    if (!n.read_at) run(() => setRead(n.id, true))
    onOpen()
    if (n.ticket_id) navigate(`/tickets/${n.ticket_id}`)
  }
  return (
    <>
      <Banner kind="error">{error}</Banner>
      <ul className="notes">
        {notes.map((n) => {
          const [text, kind] = TEXT[n.type] ?? [n.type, 'Update']
          const name = n.actor?.full_name ?? 'Someone'
          return (
            <li key={n.id} className={n.read_at ? '' : 'new'}>
              <button type="button" className="note" onClick={() => open(n)}>
                <span className="face"><Avatar name={name} path={n.actor?.avatar_path} />{!n.read_at && <i aria-label="Unread" />}</span>
                <span className="grow">
                  <span><b>{name}</b> {text} {n.type !== 'ticket_cancelled' && <b>{n.ticket?.topic}</b>}</span>
                  <small>{kind} • {ago(n.created_at)}</small>
                </span>
              </button>
              <div className="more" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null) }}>
                <button type="button" className="dots" aria-label="More" aria-expanded={menu === n.id}
                  onClick={(e) => { e.currentTarget.focus(); setMenu(menu === n.id ? null : n.id) }}>⋮</button>
                {menu === n.id && (
                  <div className="more-menu">
                    <button type="button" onClick={() => { setMenu(null); run(() => setRead(n.id, !n.read_at)) }}>{n.read_at ? 'Mark as unread' : 'Mark as read'}</button>
                    <button type="button" onClick={async () => { setMenu(null); if (await run(() => supabase.from('notifications').delete().eq('id', n.id))) bump() }}>Remove</button>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** The bell at the top right, with its drop-down panel. */
export default function Bell() {
  const { data, error } = useNotes()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const newest = useRef<number | null>(null)
  const unread = data?.filter((n) => !n.read_at).length ?? 0

  useEffect(() => {
    document.addEventListener('pointerdown', unlock)
    return () => document.removeEventListener('pointerdown', unlock)
  }, [])
  useEffect(() => {
    if (!data) return
    const top = data[0]?.id ?? 0
    if (newest.current !== null && top > newest.current && !data[0].read_at) ting()
    newest.current = Math.max(top, newest.current ?? 0)
  }, [data])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  return (
    <div className="bell" ref={ref}>
      <button type="button" className="bell-button" aria-expanded={open} aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(!open)}>
        <Icon name="bell" size={24} />{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
      </button>
      {open && (
        <div className="panel" role="dialog" aria-label="Notifications">
          <header><h2>Notifications</h2>{unread > 0 && <button type="button" className="link" onClick={() => setRead(null, true)}>Mark all as read</button>}</header>
          <Banner kind="error">{error}</Banner>
          <div className="panel-list"><NoteList notes={data ?? []} onOpen={() => setOpen(false)} /></div>
        </div>
      )}
    </div>
  )
}
