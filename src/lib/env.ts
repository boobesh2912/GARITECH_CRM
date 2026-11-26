const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const env = {
  supabaseUrl: url ?? '',
  supabaseAnonKey: anonKey ?? '',
  timezone: (import.meta.env.VITE_APP_TIMEZONE as string | undefined) || 'Asia/Kolkata',
  isConfigured: Boolean(url && anonKey && !url.includes('YOUR-PROJECT-REF')),
}
