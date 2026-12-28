import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { fmtDateTime, liveSlot } from '../lib/dates'
import { useAuth } from '../lib/auth'
import { categoryLabel, label, type Status, type Ticket } from '../lib/types'
import Icon, { type IconName } from './Icon'

/** Two-tone headline: a serif opening followed by a bold ending. */
export const Headline = ({ soft, bold }: { soft: string; bold?: string }) => (
  <h1><span className="serif">{soft}</span>{bold ? <> {bold}</> : null}</h1>
)

/** Heading row plus the white sheet, with an optional side column. */
export function Page({ soft, bold, sub, action, side, children }: {
  soft: string; bold?: string; sub?: ReactNode; action?: ReactNode; side?: ReactNode; children: ReactNode
}) {
  return (
    <main className="page">
      <div className="page-head"><div><Headline soft={soft} bold={bold} />{sub && <p>{sub}</p>}</div><div className="actions">{action}</div></div>
      <div className="sheet"><div className="col">{children}</div>{side && <aside className="col side">{side}</aside>}</div>
    </main>
  )
}

export function Banner({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success' | 'warning'; children: ReactNode }) {
  if (!children) return null
  const icon: IconName = kind === 'error' || kind === 'warning' ? 'alert' : kind === 'success' ? 'check' : 'info'
  return <div className={`banner ${kind}`} role={kind === 'error' ? 'alert' : 'status'}><Icon name={icon} size={22} /><div>{children}</div></div>
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>
export const StatusLabel = ({ status }: { status: Status }) => <span className={`status ${status}`}>{label(status)}</span>
export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" aria-hidden="true">{name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
)

export function UrgentHelp() {
  const { classroom } = useAuth()
  return (
    <Banner kind="warning">
      If someone is in danger, do not wait for a reply. Call 911{classroom?.emergency_contact ? ` or ${classroom.emergency_contact}` : ' or tell a trusted adult'} right away.
    </Banner>
  )
}

export function TicketList({ tickets, showStudent, empty = 'No tickets here yet.' }: { tickets: Ticket[]; showStudent?: boolean; empty?: string }) {
  if (!tickets.length) return <Empty>{empty}</Empty>
  return (
    <ul className="list">
      {tickets.map((t) => {
        const slot = liveSlot(t.consultations)
        const overdue = t.status === 'pending' && Date.parse(t.reply_due + 'T23:59:59+08:00') < Date.now()
        return (
          <li key={t.id}>
            <Link to={`/tickets/${t.id}`} className="row">
              <span className="grow"><strong>{t.topic}</strong><small>
                {showStudent && t.student ? `${t.student.full_name}, ` : ''}{categoryLabel[t.category].toLowerCase()}
                {slot ? `, ${slot.state === 'confirmed' ? 'meets' : 'asks for'} ${fmtDateTime(slot.starts_at)}` : ''}
              </small></span>
              <small className={overdue ? 'due' : ''}>{overdue ? 'Reply overdue' : fmtDateTime(t.created_at)}</small>
              <span className="status-cell"><StatusLabel status={t.status} /></span>
              <Icon name="right" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** A button that runs an action once, showing progress and any error. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(fn: () => PromiseLike<{ error: { message: string } | null } | void>) {
    setBusy(true); setError('')
    const r = await fn()
    setBusy(false)
    if (r?.error) { setError(r.error.message); return false }
    return true
  }
  return { busy, error, setError, run }
}

export function Dialog({ title, confirm, cancel = 'Go back', danger, busy, error, onClose, onSubmit, children }: {
  title: string; confirm: string; cancel?: string; danger?: boolean; busy?: boolean; error?: string
  onClose: () => void; onSubmit: () => void; children?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit() }
  return (
    <dialog ref={ref} onClose={onClose}>
      <form onSubmit={submit}>
        <h2 className="serif big">{title}</h2>
        {children}
        <Banner kind="error">{error}</Banner>
        <div className="actions">
          <button type="button" className="btn soft" onClick={onClose}>{cancel}</button>
          <button className={danger ? 'btn danger' : 'btn'} disabled={busy}>{busy ? 'Sending…' : confirm}</button>
        </div>
      </form>
    </dialog>
  )
}
