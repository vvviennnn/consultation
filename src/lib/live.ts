import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'

// One counter for the whole app. Every page reloads its data when it moves.
let tick = 0
const listeners = new Set<() => void>()
export const bump = () => { tick++; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useLiveTick = () => useSyncExternalStore(subscribe, () => tick)

const TABLES = ['notifications', 'tickets', 'messages', 'consultations', 'enrolments', 'open_days']

/** While signed in: listen for database changes, and check again now and then in case the connection dropped. */
export function useLive(uid: string | undefined) {
  useEffect(() => {
    if (!uid) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => { clearTimeout(timer); timer = setTimeout(bump, 250) }
    const channel = supabase.channel('live-' + uid)
    for (const table of TABLES) channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    channel.subscribe()
    const visible = () => { if (document.visibilityState === 'visible') soon() }
    const poll = setInterval(visible, 20000)
    document.addEventListener('visibilitychange', visible)
    return () => { clearTimeout(timer); clearInterval(poll); document.removeEventListener('visibilitychange', visible); supabase.removeChannel(channel) }
  }, [uid])
}
