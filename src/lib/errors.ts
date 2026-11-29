interface MaybeSupabaseError {
  message?: string
  code?: string
  details?: string | null
  hint?: string | null
  status?: number
}

/** Turns Supabase/PostgREST/Auth errors into a message safe to show users. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong.'
  if (typeof err === 'string') return err
  const e = err as MaybeSupabaseError
  const msg = e.message ?? ''
  if (e.code === '42501' && /row-level security/i.test(msg)) return 'You do not have permission to do that.'
  if (e.code === '42501' && /permission denied/i.test(msg)) return 'You do not have permission to do that.'
  if (e.code === '23505') return 'A record with these details already exists.'
  if (e.code === '23514') return 'Some values are not valid. Please check the form.'
  if (e.code === '23503') return 'A related record could not be found.'
  if (e.code === 'PGRST301' || /JWT expired/i.test(msg)) return 'Your session has expired. Please sign in again.'
  if (/does not exist|schema cache|Could not find the .* column/i.test(msg) && /column|function|relation|table/i.test(msg))
    return 'The database is missing the latest update. Run the newest SQL update from the setup guide in Supabase, then refresh this page.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Network problem — check your connection and try again. Nothing was saved.'
  if (/Database error saving new user/i.test(msg)) return 'Registration was refused. Check that your invitation code is valid and matches your email.'
  if (/Invalid login credentials/i.test(msg)) return 'Incorrect email or password.'
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email address first — check your inbox.'
  if (/rate limit/i.test(msg)) return 'Too many attempts. Please wait a moment and try again.'
  return msg || 'Something went wrong.'
}
