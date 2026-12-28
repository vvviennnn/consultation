import { useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Banner } from './ui'

const LENGTH = 8

/** Eight boxes for a class code, then asks to join that class. */
export default function CodeForm({ children, onJoined }: { children?: ReactNode; onJoined?: () => void }) {
  const { refresh } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await supabase.rpc('join_class', { code })
    if (r.error) setError(r.error.message); else { setCode(''); await refresh(); onJoined?.() }
    setBusy(false)
  }
  return (
    <form className="code-form" onSubmit={submit}>
      <label>Class code
        <span className="code-boxes">
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, '').toUpperCase().slice(0, LENGTH))}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} minLength={LENGTH} required />
          {Array.from({ length: LENGTH }, (_, i) => (
            <i key={i} aria-hidden="true" className={i === Math.min(code.length, LENGTH - 1) ? 'on' : undefined}>{code[i]}</i>
          ))}
        </span>
      </label>
      <Banner kind="error">{error}</Banner>
      <button className="btn large" disabled={busy}>{busy ? 'Checking…' : 'Ask to join'}</button>
      {children}
    </form>
  )
}
