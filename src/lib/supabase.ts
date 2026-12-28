import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key)

/** True once Google is switched on in Supabase, so the button never leads to an error page. */
export const googleEnabled = () => !configured ? Promise.resolve(false)
  : fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } }).then((r) => r.json()).then((s) => Boolean(s.external?.google)).catch(() => false)
// PKCE keeps sign-in links out of the URL hash, which the router uses.
export const supabase = createClient(url || 'http://localhost:54321', key || 'not-configured', {
  auth: { flowType: 'pkce' },
})
