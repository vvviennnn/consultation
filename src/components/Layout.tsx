import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { supabase } from '../lib/supabase'
import Icon, { type IconName } from './Icon'
import { Avatar } from './ui'

export function Logo() {
  const { classroom } = useAuth()
  return (
    <Link to="/" className="logo">
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><rect width="30" height="30" rx="9" fill="#0F6B5C" /><path d="M8 20V10h6v10M16 20v-6h6v6" stroke="#FFF2A8" strokeWidth="3" fill="none" /></svg>
      {classroom?.name ?? 'Our class'}
    </Link>
  )
}

/** Signed-in pages: the side navigation from the design. */
export function AppLayout() {
  const { profile, enrolment, classroom } = useAuth()
  const { pathname } = useLocation()
  const teacher = profile?.role === 'teacher'
  const ready = teacher || enrolment?.status === 'approved'
  const unread = useLoad<{ id: number }[]>(() => supabase.from('notifications').select('id').is('read_at', null), [pathname])
  const pending = useLoad<{ id: string }[]>(() => supabase.from('tickets').select('id').eq('status', 'pending'), [pathname])
  const waiting = useLoad<{ student_id: string }[]>(() => supabase.from('enrolments').select('student_id').eq('status', 'waiting'), [pathname])
  const links: [string, IconName, string, number?][] = !ready ? [] : teacher
    ? [['/dashboard', 'home', 'Dashboard'], ['/tickets', 'inbox', 'Tickets', pending.data?.length], ['/calendar', 'cal', 'Calendar'], ['/students', 'users', 'Students', waiting.data?.length], ['/notifications', 'bell', 'Notifications', unread.data?.length]]
    : [['/dashboard', 'home', 'Dashboard'], ['/tickets', 'inbox', 'My tickets'], ['/book', 'cal', 'Book a time'], ['/notifications', 'bell', 'Notifications', unread.data?.length]]
  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <Logo />
        {links.map(([to, icon, text, count]) => (
          <NavLink key={to} to={to}><Icon name={icon} /><span className="grow">{text}</span>{count ? <b>{count}</b> : null}</NavLink>
        ))}
        <NavLink to="/account"><Icon name="user" /><span className="grow">My account</span></NavLink>
        <div className="me">
          <Avatar name={profile?.full_name ?? ''} />
          <span><b>{profile?.full_name}</b><br />{classroom?.subject || (teacher ? 'Teacher' : 'Student')}</span>
        </div>
      </nav>
      <Outlet />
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
