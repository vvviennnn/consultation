import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { Avatar, Banner, Empty, Page } from '../components/ui'
import CodeForm from '../components/CodeForm'

const STANDING = { approved: 'Joined', waiting: 'Waiting for approval', removed: 'Not in this class' }

/** A student's classes, and joining another one. */
export default function Classes() {
  const { classes } = useAuth()
  const [sent, setSent] = useState(false)
  return (
    <Page soft="Your classes," bold="and their teachers" sub="Each class has its own teacher, tickets and schedule." sir="pointing"
      side={<>
        <h2>Join another class</h2>
        <p className="hint">Type the code that teacher gave you. They approve you first.</p>
        <Banner kind="success">{sent && 'Asked. Wait for the teacher to approve you.'}</Banner>
        <CodeForm onJoined={() => setSent(true)} />
      </>}>
      {!classes.length && <Empty>You are not in a class yet.</Empty>}
      <ul className="list">
        {classes.map((c) => (
          <li key={c.teacher_id} className="row">
            <Avatar name={c.teacher?.full_name ?? 'Teacher'} path={c.teacher?.avatar_path} />
            <span className="grow"><strong>{c.room?.name ?? 'Class'}</strong><small>{c.teacher?.full_name}{c.room?.subject ? `, ${c.room.subject}` : ''}</small></span>
            <span className={`status ${c.status === 'approved' ? 'accepted' : c.status === 'waiting' ? 'pending' : 'declined'}`}>{STANDING[c.status]}</span>
          </li>
        ))}
      </ul>
    </Page>
  )
}
