import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { supabase } from '../lib/supabase'
import Icon, { type IconName } from './Icon'
import { Avatar } from './ui'
import Bell from './Bell'

export const SITE = 'Isumbong mo kay Sir'

/** A teacher beside a blackboard. */
const Mark = () => (
  <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
    <rect width="36" height="36" rx="10" fill="#0F6B5C" />
    <rect x="5" y="7" width="18" height="14" rx="2" fill="none" stroke="#FFF2A8" strokeWidth="2" />
    <path d="M9 12h8M9 16h5" stroke="#FFF2A8" strokeWidth="2" strokeLinecap="round" />
    <circle cx="27" cy="17" r="4" fill="#fff" />
    <path d="M20 31c.5-5.5 3.2-8 7-8s6.5 2.500 7 8z" fill="#fff" />
    <path d="M24 26l-6-8" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

/** The landing page is the introduction; once signed in, the logo leads to the dashboard. */
export function Logo() {
  const { profile } = useAuth()
  return (
    <Link to={profile ? '/dashboard' : '/'} className="logo">
      <Mark />
      <span>{SITE}</span>
    </Link>
  )
}

function UserMenu({ role }: { role: string }) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  return (
    <div className="me" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      {open && <button type="button" className="logout" onClick={() => supabase.auth.signOut()}>Log out</button>}
      <button type="button" className="me-button" aria-expanded={open} onClick={(e) => { e.currentTarget.focus(); setOpen(!open) }}>
        <Avatar name={profile?.full_name ?? ''} path={profile?.avatar_path} />
        <span><b>{profile?.full_name}</b><br />{role}</span>
      </button>
    </div>
  )
}

/** Signed-in pages: the side navigation from the design. */
export function AppLayout() {
  const { profile, enrolment, classroom, classes } = useAuth()
  const { pathname } = useLocation()
  const teacher = profile?.role === 'teacher'
  const ready = teacher || enrolment?.status === 'approved'
  const pending = useLoad<{ id: string }[]>(() => supabase.from('tickets').select('id').eq('status', 'pending'), [pathname])
  const waiting = useLoad<{ student_id: string }[]>(() => supabase.from('enrolments').select('student_id').eq('status', 'waiting'), [pathname])
  const links: [string, IconName, string, number?][] = !ready ? [] : teacher
    ? [['/dashboard', 'home', 'Dashboard'], ['/tickets', 'inbox', 'Tickets', pending.data?.length], ['/calendar', 'cal', 'Calendar'], ['/students', 'users', 'Students', waiting.data?.length]]
    : [['/dashboard', 'home', 'Dashboard'], ['/tickets', 'inbox', 'My tickets']]
  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <Logo />
        {links.map(([to, icon, text, count]) => (
          <NavLink key={to} to={to}><Icon name={icon} /><span className="grow">{text}</span>{count ? <b>{count}</b> : null}</NavLink>
        ))}
        {!teacher && <NavLink to="/classes"><Icon name="users" /><span className="grow">My classes</span></NavLink>}
        <NavLink to="/account"><Icon name="user" /><span className="grow">My account</span></NavLink>
        <UserMenu role={(classes.length < 2 && classroom?.subject) || (teacher ? 'Teacher' : 'Student')} />
      </nav>
      <Outlet />
      <Bell />
    </div>
  )
}

export function PublicHeader() {
  const { profile } = useAuth()
  return (
    <header className="public-head">
      <Logo />
      <nav>
        <Link to="/privacy">Privacy</Link>
        <Link className="btn dark" to={profile ? '/dashboard' : '/login'}>{profile ? 'My dashboard' : 'Log in'}</Link>
      </nav>
    </header>
  )
}

export function PublicFooter() {
  const { classroom } = useAuth()
  return <footer className="public-foot"><Logo /><div><Link to="/privacy">Privacy notice</Link>{classroom?.school_name && <span>{classroom.school_name}</span>}</div></footer>
}
