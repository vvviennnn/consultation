import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Logo } from '../components/Layout'
import { Banner } from '../components/ui'

const LENGTH = 8
const STEPS = [
  ['Enter the class code', 'Ask your teacher for it'],
  ['Your teacher approves you', 'Usually the same day'],
  ['Send your first ticket', 'Only your teacher sees it'],
]

/** For a signed-in student who is not in a class yet, such as after Google sign-in. */
export default function ClassCode({ removed }: { removed?: boolean }) {
  const { refresh } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await supabase.rpc('join_class', { code })
    if (r.error) setError(r.error.message); else await refresh()
    setBusy(false)
  }
  return (
    <div className="join-split">
      <section className="join-art">
        <Logo />
        <div>
          <h1><span className="serif">Almost in,</span><br />join your class</h1>
          <ol>
            {STEPS.map(([title, detail], i) => (
              <li key={title} aria-current={i === 0 ? 'step' : undefined}><span>{i + 1}</span><div><b>{title}</b><p>{detail}</p></div></li>
            ))}
          </ol>
        </div>
      </section>
      <main>
        <form onSubmit={submit}>
          {removed && <Banner>You are not in that class. If it was the wrong one, enter the code your teacher gave you.</Banner>}
          <label>Class code
            <span className="code-boxes">
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, '').toUpperCase().slice(0, LENGTH))}
                autoComplete="off" autoCapitalize="characters" spellCheck={false} minLength={LENGTH} required autoFocus />
              {Array.from({ length: LENGTH }, (_, i) => (
                <i key={i} aria-hidden="true" className={i === Math.min(code.length, LENGTH - 1) ? 'on' : undefined}>{code[i]}</i>
              ))}
            </span>
          </label>
          <Banner kind="error">{error}</Banner>
          <button className="btn large" disabled={busy}>{busy ? 'Checking…' : 'Ask to join'}</button>
          <p>Wrong account? <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Log out</button></p>
        </form>
      </main>
    </div>
  )
}
