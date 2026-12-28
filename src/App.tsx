import { useState, type FormEvent, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { configured, supabase } from './lib/supabase'
import { AppLayout } from './components/Layout'
import { Banner, Page } from './components/ui'
import { Home, Join, Login, Privacy, Reset } from './pages/Public'
import { BookTime, NewTicket, StudentDashboard } from './pages/Student'
import { TicketDetail, Tickets } from './pages/TicketPages'
import { Calendar, Students, TeacherDashboard } from './pages/Teacher'
import Account from './pages/Account'

function ClassCode({ removed }: { removed?: boolean }) {
  const { refresh } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const r = await supabase.rpc('join_class', { code })
    if (r.error) setError(r.error.message); else refresh()
  }
  return (
    <Page soft="One more step," bold="enter your class code">
      {removed && <p>You are not in that class. If it was the wrong one, enter the code your teacher gave you.</p>}
      <form className="narrow" onSubmit={submit}>
        <label>Class code<input className="code-input" value={code} onChange={(e) => setCode(e.target.value)} maxLength={8} required /></label>
        <Banner kind="error">{error}</Banner>
        <button className="btn">Ask to join</button>
        <button type="button" className="btn soft" onClick={() => supabase.auth.signOut()}>Log out</button>
      </form>
    </Page>
  )
}

// These guards only tidy the screens. The database rules are what protect the data.
function Only({ role, children }: { role?: 'student' | 'teacher'; children: ReactNode }) {
  const { profile, enrolment, refresh } = useAuth()
  if (profile?.role === 'student' && !enrolment) return <ClassCode />
  if (profile?.role === 'student' && enrolment?.status === 'removed') return <ClassCode removed />
  if (profile?.role === 'student' && enrolment?.status !== 'approved') {
    return (
      <Page soft="Almost there," bold="waiting for approval">
        <p>Your teacher needs to approve your account first.</p>
        <div className="actions start"><button className="btn" onClick={refresh}>Check again</button><button className="btn soft" onClick={() => supabase.auth.signOut()}>Log out</button></div>
      </Page>
    )
  }
  if (role && profile?.role !== role) return <Navigate to="/dashboard" replace />
  return children
}

function SignedIn() {
  return useAuth().profile ? <AppLayout /> : <Navigate to="/login" replace />
}

function Screens() {
  const { loading, recovering, profile } = useAuth()
  const { pathname } = useLocation()
  if (!configured) return <div className="public"><h1>Setup needed</h1><p>Add the Supabase Project URL and publishable key, then rebuild. The steps are in the README.</p></div>
  if (profile && sessionStorage.getItem('after-google')) {
    sessionStorage.removeItem('after-google')
    return <Navigate to="/dashboard" replace />
  }
  if (loading) return <div className="public"><p>Loading…</p></div>
  if (recovering && pathname !== '/reset') return <Navigate to="/reset" replace />
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset" element={<Reset />} />
      <Route path="/join" element={<Join />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route element={<SignedIn />}>
        <Route path="/dashboard" element={<Only>{profile?.role === 'teacher' ? <TeacherDashboard /> : <StudentDashboard />}</Only>} />
        <Route path="/tickets" element={<Only><Tickets /></Only>} />
        <Route path="/tickets/new" element={<Only role="student"><NewTicket /></Only>} />
        <Route path="/tickets/:id" element={<Only><TicketDetail /></Only>} />
        <Route path="/book" element={<Only role="student"><BookTime /></Only>} />
        <Route path="/calendar" element={<Only role="teacher"><Calendar /></Only>} />
        <Route path="/students" element={<Only role="teacher"><Students /></Only>} />
        <Route path="/notifications" element={<Account />} />
        <Route path="/account" element={<Account />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return <AuthProvider><HashRouter><Screens /></HashRouter></AuthProvider>
}
