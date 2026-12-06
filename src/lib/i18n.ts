import { UR } from './ur'

export type Lang = 'en' | 'ur'
let current: Lang = 'en'

export function setCurrentLang(l: Lang) { current = l }
export function currentLang(): Lang { return current }

/**
 * Translate an English UI string. English is the key, so untranslated text simply shows in English.
 * `{name}` placeholders are filled from vars. The app re-renders from the root when the language changes,
 * so calling t() during render is enough.
 */
export function t(en: string, vars?: Record<string, string | number>): string {
  let s = current === 'ur' ? (UR[en] ?? en) : en
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v))
  return s
}

/** Translate only when the value is a plain string (for component props that also accept JSX). */
export function tr<T>(v: T): T {
  return (typeof v === 'string' ? t(v) : v) as T
}
