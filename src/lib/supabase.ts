import { createClient } from '@supabase/supabase-js'

// Public project defaults. These are not secrets: the publishable key is designed to ship in the
// browser, and every table is protected by row-level security. Override them with VITE_ env vars.
const DEFAULT_URL = 'https://omcvrmkytxxcujhikiex.supabase.co'
const DEFAULT_KEY = 'sb_publishable_koZowDIXmZyIW8yKF1eFFQ_jbfS4Nrh'
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_URL
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) || DEFAULT_KEY

export const supabaseConfigured = Boolean(url && key)

// Only the public (publishable/anon) key is used in the browser. All privileged
// operations go through RLS-protected tables and security-definer SQL functions.
export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Turn a Supabase/Postgres error into a short, user-friendly message. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong'
  const e = err as { message?: string; details?: string }
  const msg = e.message ?? String(err)
  if (msg.includes('Failed to fetch')) return 'Network error. Please check your connection.'
  if (msg.includes('JWT')) return 'Your session expired. Please sign in again.'
  return msg.replace(/^ERROR:\s*/, '')
}

/** Call an RPC and throw a readable Error on failure. */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(errorMessage(error))
  return data as T
}

export function publicUrl(bucket: string, path: string) {
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

export async function uploadFile(bucket: string, folder: string, file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('File is larger than 5 MB')
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
  const path = `${folder}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw new Error(errorMessage(error))
  return path
}

export async function signedUrl(bucket: string, path: string) {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60)
  return data?.signedUrl ?? null
}
