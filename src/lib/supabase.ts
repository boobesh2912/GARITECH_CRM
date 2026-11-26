import { createClient } from '@supabase/supabase-js'
import { env } from './env'

/**
 * Browser Supabase client. Uses only the public anon key; every request is
 * authorised by Row Level Security and SECURITY DEFINER RPC checks in the
 * database (see docs/SECURITY.md). Never put a service-role key in the browser.
 */
export const supabase = createClient(
  env.supabaseUrl || 'http://localhost:54321',
  env.supabaseAnonKey || 'public-anon-key-not-configured',
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  },
)
