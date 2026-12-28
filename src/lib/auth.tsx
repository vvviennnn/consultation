import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useLive, useLiveTick } from './live'
import type { Classroom, Enrolment, Profile } from './types'

type State = {
  loading: boolean; recovering: boolean; profile: Profile | null; enrolment: Enrolment | null
  classroom: Classroom | null; classes: Class[]; refresh: () => Promise<void>; doneRecovering: () => void
}
/** One class a student belongs to, or asked to join. */
export type Class = Enrolment & { room: Classroom | null; teacher: { full_name: string; avatar_path: string | null } | null }
const Ctx = createContext<State>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null)
  const [classroom, setClassroom] = useState<Classroom | null>(null)
  const [classes, setClasses] = useState<Class[]>([])

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    const uid = data.session?.user.id
    if (uid) {
      const [p, e, rooms] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase.from('enrolments').select('*, teacher:profiles!enrolments_teacher_id_fkey(full_name,avatar_path)').eq('student_id', uid).order('created_at'),
        // A student reads their teachers' classes, a teacher reads their own.
        supabase.from('classroom').select('*'),
      ])
      const mine = ((e.data ?? []) as Omit<Class, 'room'>[]).map((x) => ({ ...x, room: (rooms.data as Classroom[] | null)?.find((r) => r.teacher_id === x.teacher_id) ?? null }))
      // The best standing decides what the student can open: approved, then waiting, then removed.
      const best = mine.find((x) => x.status === 'approved') ?? mine.find((x) => x.status === 'waiting') ?? mine[0] ?? null
      setProfile(p.data); setClasses(mine); setEnrolment(best)
      setClassroom((p.data?.role === 'teacher' ? (rooms.data as Classroom[] | null)?.[0] : best?.room) ?? null)
    } else { setProfile(null); setClasses([]); setEnrolment(null); setClassroom(null) }
    setLoading(false)
  }, [])

  // Approval, class details and the photo can change while the page is open.
  const live = useLiveTick()
  useEffect(() => { if (live) refresh() }, [live, refresh])
  useLive(profile?.id)

  useEffect(() => {
    refresh()
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      // Deferred: calling Supabase inside this callback can deadlock.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(refresh, 0)
    })
    return () => data.subscription.unsubscribe()
  }, [refresh])

  return <Ctx.Provider value={{ loading, recovering, profile, enrolment, classroom, classes, refresh, doneRecovering: () => setRecovering(false) }}>{children}</Ctx.Provider>
}
