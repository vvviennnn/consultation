import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key)
// PKCE keeps sign-in links out of the URL hash, which the router uses.
export const supabase = createClient(url || 'http://localhost:54321', key || 'not-configured', {
  auth: { flowType: 'pkce' },
})
