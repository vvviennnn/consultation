import { type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { configured, supabase } from './lib/supabase'
import { AppLayout } from './components/Layout'
import { Page } from './components/ui'
import { Home, Join, Login, Privacy, Reset } from './pages/Public'
import { NewTicket, StudentDashboard } from './pages/Student'
import { TicketDetail, Tickets } from './pages/TicketPages'
import { Calendar, Students, TeacherDashboard } from './pages/Teacher'
import Account from './pages/Account'
import ClassCode from './pages/ClassCode'
import Classes from './pages/Classes'

// These guards only tidy the screens. The database rules are what protect the data.
function Only({ role, children }: { role?: 'student' | 'teacher'; children: ReactNode }) {
  const { profile, enrolment, refresh } = useAuth()
  if (profile?.role === 'student' && enrolment?.status !== 'approved') {
    return (
      <Page soft="Almost there," bold="waiting for approval">
        <img src="mascot-wave.png" alt="" className="buddy waiting" />
        <p>Your teacher needs to approve your account first. You can also join another class in My classes.</p>
        <div className="actions start"><button className="btn" onClick={refresh}>Check again</button><button className="btn soft" onClick={() => supabase.auth.signOut()}>Log out</button></div>
      </Page>
    )
  }
  if (role && profile?.role !== role) return <Navigate to="/dashboard" replace />
  return children
}

function SignedIn() {
  const { profile, enrolment } = useAuth()
  if (!profile) return <Navigate to="/login" replace />
  // No class yet: the whole screen asks for the code, without the menu.
  if (profile.role === 'student' && (!enrolment || enrolment.status === 'removed')) return <ClassCode removed={!!enrolment} />
  return <AppLayout />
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
        <Route path="/calendar" element={<Only role="teacher"><Calendar /></Only>} />
        <Route path="/students" element={<Only role="teacher"><Students /></Only>} />
        <Route path="/classes" element={profile?.role === 'student' ? <Classes /> : <Navigate to="/dashboard" replace />} />
        <Route path="/account" element={<Account key={profile?.id} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return <AuthProvider><HashRouter><Screens /></HashRouter></AuthProvider>
}
