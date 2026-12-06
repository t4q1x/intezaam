/* eslint-disable react-refresh/only-export-components */
import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { supabase } from './supabase'
import { setCurrentLang, type Lang } from './i18n'

export type Theme = 'light' | 'dark'
interface Prefs { theme: Theme; lang: Lang; setTheme: (t: Theme) => void; setLang: (l: Lang) => void }

const KEY = 'intezaam-prefs'
const PrefsContext = createContext<Prefs | null>(null)

/** Read saved preferences; also called from index.html before React loads, so there is no flash. */
export function readStoredPrefs(): { theme: Theme; lang: Lang } {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { theme: p.theme === 'dark' ? 'dark' : 'light', lang: p.lang === 'ur' ? 'ur' : 'en' }
  } catch { return { theme: 'light', lang: 'en' } }
}

function apply(theme: Theme, lang: Lang) {
  const html = document.documentElement
  html.classList.toggle('dark', theme === 'dark')
  html.lang = lang
  html.dir = lang === 'ur' ? 'rtl' : 'ltr'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0e1117' : '#faf7f2')
  setCurrentLang(lang)
  localStorage.setItem(KEY, JSON.stringify({ theme, lang }))
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth()
  const [state, setState] = useState(readStoredPrefs)
  // keep the module-level language in step before children render
  setCurrentLang(state.lang)

  useEffect(() => { apply(state.theme, state.lang) }, [state])

  // a signed-in user's saved preferences win on a new device
  useEffect(() => {
    const theme = profile?.pref_theme, lang = profile?.pref_lang
    if (!theme && !lang) return
    setState((s) => ({ theme: theme ?? s.theme, lang: lang ?? s.lang }))
  }, [profile?.pref_theme, profile?.pref_lang])

  const save = useCallback((patch: Partial<{ theme: Theme; lang: Lang }>) => {
    setState((s) => ({ ...s, ...patch }))
    if (user) {
      const row: Record<string, string> = {}
      if (patch.theme) row.pref_theme = patch.theme
      if (patch.lang) row.pref_lang = patch.lang
      supabase.from('profiles').update(row).eq('id', user.id).then(({ error }) => { if (error) console.warn('Could not save preferences', error.message) })
    }
  }, [user])

  const value: Prefs = { ...state, setTheme: (theme) => save({ theme }), setLang: (lang) => save({ lang }) }
  // re-mount the tree on language change so every t() call re-runs (router URL and query cache are kept)
  return <PrefsContext.Provider value={value}><Fragment key={state.lang}>{children}</Fragment></PrefsContext.Provider>
}

export function usePrefs() {
  const c = useContext(PrefsContext)
  if (!c) throw new Error('usePrefs must be used inside PrefsProvider')
  return c
}
