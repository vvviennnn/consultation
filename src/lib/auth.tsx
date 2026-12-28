import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useLive, useLiveTick } from './live'
import type { Classroom, Enrolment, Profile } from './types'

type State = {
  loading: boolean; recovering: boolean; profile: Profile | null; enrolment: Enrolment | null
  classroom: Classroom | null; refresh: () => Promise<void>; doneRecovering: () => void
}
const Ctx = createContext<State>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null)
  const [classroom, setClassroom] = useState<Classroom | null>(null)

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    const uid = data.session?.user.id
    if (uid) {
      const [p, e] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase.from('enrolments').select('*').eq('student_id', uid).maybeSingle(),
      ])
      // A student reads their teacher's class, a teacher reads their own.
      const room = await supabase.from('classroom').select('*').maybeSingle()
      setProfile(p.data); setEnrolment(e.data); setClassroom(room.data)
    } else { setProfile(null); setEnrolment(null); setClassroom(null) }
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

  return <Ctx.Provider value={{ loading, recovering, profile, enrolment, classroom, refresh, doneRecovering: () => setRecovering(false) }}>{children}</Ctx.Provider>
}
