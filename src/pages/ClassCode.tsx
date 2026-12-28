import { supabase } from '../lib/supabase'
import { Logo } from '../components/Layout'
import { Banner } from '../components/ui'
import { Sir } from '../components/Sir'
import CodeForm from '../components/CodeForm'

const STEPS = [
  ['Enter the class code', 'Ask your teacher for it'],
  ['Your teacher approves you', 'Usually the same day'],
  ['Send your first ticket', 'Only your teacher sees it'],
]

/** For a signed-in student who is not in any class yet, such as after Google sign-in. */
export default function ClassCode({ removed }: { removed?: boolean }) {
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
        <Sir pose="keeping-a-secret" className="corner" />
      </section>
      <main>
        <div className="join-box">
          {removed && <Banner>You are not in that class. If it was the wrong one, enter the code your teacher gave you.</Banner>}
          <CodeForm>
            <p>Wrong account? <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Log out</button></p>
          </CodeForm>
        </div>
      </main>
    </div>
  )
}
