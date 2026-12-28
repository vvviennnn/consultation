import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { googleEnabled, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Banner, StatusLabel, UrgentHelp, useAction } from '../components/ui'
import { Logo, PublicFooter, PublicHeader } from '../components/Layout'
import Icon from '../components/Icon'

const siteUrl = () => window.location.origin + window.location.pathname
const field = (f: HTMLFormElement, name: string) => String(new FormData(f).get(name) ?? '')

/** Fades each marked block up the first time it scrolls into view. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = ref.current
    if (!page || !('IntersectionObserver' in window)) return
    page.classList.add('reveals')
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target) }
    }), { threshold: 0.15 })
    page.querySelectorAll('[data-reveal]').forEach((el) => seen.observe(el))
    return () => seen.disconnect()
  }, [])
  return ref
}

const HOW = [
  ['1', 'Join your class', 'Type the class code from your teacher and wait for the approval.'],
  ['2', 'Send it in your words', 'Ask a question or raise a concern. Add a photo if it helps.'],
  ['3', 'Talk it through', 'Pick a free time, then join the video call from the ticket.'],
]

export function Home() {
  const { profile } = useAuth()
  const page = useReveal()
  if (profile) return <Navigate to="/dashboard" replace />
  return (
    <div className="public home" ref={page}>
      <PublicHeader />
      <section className="hero">
        <div className="intro">
          <h1><span className="serif">A quiet place</span><br />to ask your<br />teacher</h1>
          <p>Send a question or a concern about class, then book a time to talk. Only you and your teacher can see it.</p>
          <div className="actions start">
            <Link className="btn large" to="/login">Send a ticket</Link>
            <Link className="btn soft large" to="/join">Join with a class code</Link>
          </div>
        </div>
        <div className="art" aria-hidden="true">
          <img src="mascot.png" alt="" className="buddy hero-buddy" />
          <div className="float one">
            <div className="between"><small>Class-related</small><StatusLabel status="accepted" /></div>
            <p className="serif">Quiz 3 score does<br />not match my paper</p>
            <div className="quote"><b>Your teacher</b><br />Please bring the paper and we will look at it.</div>
          </div>
          <div className="float two">
            <b>Pick a time</b><small>Wednesday</small>
            <div className="slots"><span className="slot">10:40 AM</span><span className="slot chosen">3:20 PM</span><span className="slot">3:40 PM</span><span className="slot">4:00 PM</span></div>
            <span className="btn dark wide">Ask for this time</span>
          </div>
        </div>
      </section>
      <section className="how">
        <h2 className="serif" data-reveal>Three steps, that’s it</h2>
        <ol>{HOW.map(([n, title, text]) => <li key={n} data-reveal><span>{n}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>
      <section className="feature" data-reveal>
        <div><h2 className="serif">Write it the way<br />you would say it</h2><p>Choose a category, describe what happened and add a photo of your work if it helps.</p></div>
        <div className="art yellow" aria-hidden="true">
          <div className="float"><b>What is it about?</b><div className="slots"><span className="slot chosen">Class-related</span><span className="slot">A concern</span></div><div className="quote">My paper says 17 but the record says 12.</div></div>
        </div>
      </section>
      <section className="feature flip" data-reveal>
        <div className="art mint" aria-hidden="true">
          <div className="stack">
            <div><span>Sent to your teacher</span><StatusLabel status="pending" /></div>
            <div><span>New time offered</span><StatusLabel status="rescheduled" /></div>
            <div><span>Time confirmed</span><StatusLabel status="accepted" /></div>
          </div>
        </div>
        <div><h2 className="serif">Know where<br />it stands</h2><p>Every answer and change stays on the ticket, so you never have to ask twice.</p></div>
      </section>
      <section className="hello" data-reveal>
        <img src="mascot-wave.png" alt="" className="buddy" />
        <div><h2 className="serif">Sir is listening</h2><p>Say what is on your mind. You get an answer, and a time to talk if you want one.</p></div>
        <Link className="btn large" to="/join">Join your class</Link>
      </section>
      <section className="band" data-reveal>
        <h2 className="serif">Private from<br />the first word</h2>
        <ul>
          <li><Icon name="lock" size={24} />Classmates never see your ticket.</li>
          <li><Icon name="bell" size={24} />Updates show up inside the site.</li>
          <li><Icon name="cal" size={24} />A time you pick is held for you.</li>
          <li><Icon name="clock" size={24} />Each ticket shows when to expect a reply.</li>
        </ul>
      </section>
      <UrgentHelp />
      <PublicFooter />
    </div>
  )
}

function Gate({ title, sub, soft, bold, art, children }: { title: string; sub: string; soft: string; bold: string; art: ReactNode; children: ReactNode }) {
  return (
    <div className="gate">
      <div className="gate-art"><Logo /><div className="float" aria-hidden="true"><img src="mascot.png" alt="" className="buddy peek" />{art}</div><p className="shout">{bold}<br /><span className="serif">{soft}</span></p></div>
      <main><div><h1>{title}</h1><p className="hint">{sub}</p>{children}</div></main>
    </div>
  )
}

function GoogleButton() {
  const [on, setOn] = useState(false)
  const { error, run } = useAction()
  useEffect(() => { googleEnabled().then(setOn) }, [])
  if (!on) return null
  const go = () => {
    sessionStorage.setItem('after-google', '1')
    run(() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: siteUrl() } }))
  }
  return (
    <>
      <button type="button" className="btn outline large wide" onClick={go}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.400 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.100C12.400 13.600 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.6 3-2.300 5.500-4.800 7.200l7.700 6c4.500-4.200 6.900-10.300 6.900-17.700z"/><path fill="#FBBC05" d="M10.500 28.700a14.500 14.500 0 0 1 0-9.400l-7.900-6.100a24 24 0 0 0 0 21.600z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.2 1.400-4.900 2.3-8.2 2.3-6.3 0-11.600-4.100-13.500-9.800l-7.9 6.1C6.500 42.600 14.600 48 24 48z"/></svg>
        Sign in with Google
      </button>
      <Banner kind="error">{error}</Banner>
      <p className="or">or use your email</p>
    </>
  )
}

export function Login() {
  const { profile } = useAuth()
  const { busy, error, run } = useAction()
  if (profile) return <Navigate to="/dashboard" replace />
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = e.currentTarget
    run(() => supabase.auth.signInWithPassword({ email: field(f, 'email'), password: field(f, 'password') }))
  }
  return (
    <Gate title="Log in to your class" sub="See your tickets and consultations." bold="Welcome back," soft="let’s pick this up"
      art={<><div className="between"><b>Your time is confirmed</b><StatusLabel status="accepted" /></div><p className="serif">Wednesday</p><small>3:20 PM to 3:40 PM, with your teacher</small></>}>
      <GoogleButton />
      <form onSubmit={submit}>
        <label>School email<input name="email" type="email" autoComplete="email" placeholder="name@school.edu.ph" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required /></label>
        <Link to="/reset">Forgot your password?</Link>
        <Banner kind="error">{error}</Banner>
        <button className="btn large wide" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <p>New to the class? <Link to="/join">Join with your class code</Link></p>
      </form>
    </Gate>
  )
}

export function Reset() {
  const { recovering, doneRecovering } = useAuth()
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [sent, setSent] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = e.currentTarget
    if (recovering) {
      if (await run(() => supabase.auth.updateUser({ password: field(f, 'password') }))) { doneRecovering(); navigate('/dashboard') }
    } else if (await run(() => supabase.auth.resetPasswordForEmail(field(f, 'email'), { redirectTo: siteUrl() }))) setSent(true)
  }
  return (
    <Gate title={recovering ? 'Choose a new password' : 'Reset your password'} sub={recovering ? 'Use at least 8 characters.' : 'We will email you a link to choose a new one.'}
      bold="It happens," soft="start fresh here" art={<><Icon name="lock" size={34} /><p className="serif">Check your email</p><small>Your reset link is on its way.</small></>}>
      <form onSubmit={submit}>
        {recovering
          ? <label>New password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
          : <label>School email<input name="email" type="email" placeholder="name@school.edu.ph" required /></label>}
        <Banner kind="error">{error}</Banner>
        <Banner kind="success">{sent && 'If that email has an account, a reset link is on its way. Open it in this same browser.'}</Banner>
        <button className="btn large wide" disabled={busy}>{recovering ? 'Save password' : 'Send the link'}</button>
        {!recovering && <><Banner>Check your spam folder too.</Banner><Link to="/login">Back to log in</Link></>}
      </form>
    </Gate>
  )
}

export function Join() {
  const { profile } = useAuth()
  const { busy, error, setError, run } = useAction()
  const [done, setDone] = useState(false)
  if (profile) return <Navigate to="/dashboard" replace />
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = e.currentTarget
    const code = field(f, 'code').trim()
    const check = await supabase.rpc('check_class_code', { code })
    if (check.error) return setError(check.error.message)
    if (!check.data) return setError('That class code is not right. Ask your teacher for the current one.')
    if (await run(() => supabase.auth.signUp({
      email: field(f, 'email'), password: field(f, 'password'),
      options: { data: { full_name: field(f, 'name'), class_code: code }, emailRedirectTo: siteUrl() },
    }))) setDone(true)
  }
  return (
    <Gate title="Join with your class code" sub="Your teacher shares the code and approves you." bold="One code," soft="then you’re in"
      art={<ol className="steps"><li className="done"><i><Icon name="check" size={15} /></i><span><b>Enter the class code</b>From your teacher</span></li><li className="now"><i><Icon name="clock" size={15} /></i><span><b>Your teacher approves you</b>Usually the same day</span></li><li><i><Icon name="clock" size={15} /></i><span><b>Send your first ticket</b>Only your teacher sees it</span></li></ol>}>
      {done ? <Banner kind="success">Check your email to confirm your address. Your teacher then approves your account.</Banner> : (
        <><GoogleButton />
        <form onSubmit={submit}>
          <label>Class code<input name="code" className="code-input" maxLength={8} autoComplete="off" required /></label>
          <label>Full name<input name="name" maxLength={80} autoComplete="name" placeholder="As it appears on your school ID" required /></label>
          <label>School email<input name="email" type="email" autoComplete="email" placeholder="name@school.edu.ph" required /></label>
          <label>Create a password<input name="password" type="password" minLength={8} autoComplete="new-password" placeholder="At least 8 characters" required /></label>
          <label className="check"><input type="checkbox" required /><span>I have read the <Link to="/privacy">privacy notice</Link></span></label>
          <Banner kind="error">{error}</Banner>
          <button className="btn large wide" disabled={busy}>{busy ? 'Sending…' : 'Ask to join'}</button>
        </form></>
      )}
    </Gate>
  )
}

const PRIVACY = [
  ['What we keep', 'Your name, school email, tickets, replies, files and consultation times, plus the photo and account details you choose to add. A ticket you cancel is hidden from you and your teacher but stays in the database.'],
  ['Who can see it', 'You and your teacher. Classmates never see your name or your tickets. Whoever manages the database could technically open it.'],
  ['What you should not send', 'Passwords, or private details about a classmate that your teacher does not need.'],
  ['How long we keep it', 'Until the end of the school year, then your tickets are deleted.'],
  ['Your rights', 'You can ask to see, correct or delete your data under the Data Privacy Act of 2012.'],
  ['Who to ask', 'Your teacher, or the school’s data protection officer.'],
]

export function Privacy() {
  return (
    <div className="public">
      <PublicHeader />
      <h1 className="title"><span className="serif">What we keep,</span> and who sees it</h1>
      <p className="hint">This page is a draft. The school should review it before the site opens.</p>
      <div className="cards">{PRIVACY.map(([t, d]) => <section key={t}><h2 className="serif">{t}</h2><p>{d}</p></section>)}</div>
      <UrgentHelp />
      <PublicFooter />
    </div>
  )
}
