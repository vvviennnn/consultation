import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/useLoad'
import { Dialog, useAction } from './ui'
import SlotPicker from './SlotPicker'

type Row = { student_id: string; profile: { full_name: string } }

/** The teacher sets a consultation. Without `student`, the teacher picks one. */
export default function BookStudent({ student, label = 'Book consultation', small }: { student?: { id: string; name: string }; label?: string; small?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={small ? 'btn small' : 'btn dark'} onClick={() => setOpen(true)}>{label}</button>
      {open && <BookDialog student={student} onClose={() => setOpen(false)} />}
    </>
  )
}

function BookDialog({ student, onClose }: { student?: { id: string; name: string }; onClose: () => void }) {
  const navigate = useNavigate()
  const { busy, error, setError, run } = useAction()
  const list = useLoad<Row[]>(() => supabase.from('enrolments').select('student_id, profile:profiles!enrolments_student_id_fkey(full_name)').eq('status', 'approved'))
  const [who, setWho] = useState(student?.id ?? '')
  const [topic, setTopic] = useState('')
  const [note, setNote] = useState('')
  const [slot, setSlot] = useState('')
  const submit = async () => {
    if (!who) return setError('Choose a student.')
    if (!topic.trim()) return setError('Write what it is about.')
    if (!slot) return setError('Choose a time.')
    let id = ''
    if (await run(async () => {
      const r = await supabase.rpc('teacher_book', { student: who, p_topic: topic, p_note: note, p_slot: slot })
      id = r.data as string
      return r
    })) navigate(`/tickets/${id}`, { state: { notice: 'Sent. The student will be asked to confirm.' } })
  }
  return (
    <Dialog title={student ? `Meet with ${student.name}` : 'Set a consultation'} confirm="Send to student" busy={busy} error={error} onClose={onClose} onSubmit={submit}>
      {!student && <label>Student
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Choose a student</option>
          {list.data?.map((s) => <option key={s.student_id} value={s.student_id}>{s.profile.full_name}</option>)}
        </select>
      </label>}
      <label>What is it about?<input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} /></label>
      <label>Note to the student (optional)<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={4000} /></label>
      <p className="hint">Only times you opened in Calendar are listed.</p>
      <SlotPicker value={slot} onChange={setSlot} />
    </Dialog>
  )
}
