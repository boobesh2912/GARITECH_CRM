/** Reduce whatever was pasted to the bare project origin, e.g. https://abc.supabase.co */
export function cleanSupabaseUrl(raw: string | undefined): string {
  const v = (raw ?? '').trim().replace(/^["']|["']$/g, '')
  if (!v) return ''
  try {
    return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).origin
  } catch {
    return v
  }
}

const url = cleanSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined)
const anonKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim().replace(/^["']|["']$/g, '')

export const env = {
  supabaseUrl: url,
  supabaseAnonKey: anonKey,
  timezone: (import.meta.env.VITE_APP_TIMEZONE as string | undefined) || 'Asia/Kolkata',
  isConfigured: Boolean(url && anonKey && !url.includes('YOUR-PROJECT-REF')),
}
