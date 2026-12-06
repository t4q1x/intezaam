import { Moon, Sun } from 'lucide-react'
import { usePrefs } from '@/lib/prefs'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Accessible on/off switch. */
export function Switch({ checked, onChange, label, children, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; children?: React.ReactNode; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} onClick={() => onChange(!checked)}
      className={cn('group inline-flex items-center gap-2 rounded-full text-xs font-medium text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40', className)}>
      {children}
      <span className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors', checked ? 'border-gold bg-gold' : 'border-line bg-cream')}>
        <span className={cn('absolute top-0.5 size-3.5 rounded-full bg-surface shadow transition-all', checked ? 'start-[18px] bg-ivory' : 'start-0.5')} />
      </span>
    </button>
  )
}

/** Dark theme and Urdu switches, used in the landing header, the dashboard top bar and the profile page. */
export function PrefSwitches({ className, compact }: { className?: string; compact?: boolean }) {
  const { theme, lang, setTheme, setLang } = usePrefs()
  const dark = theme === 'dark'
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <Switch checked={dark} onChange={(v) => setTheme(v ? 'dark' : 'light')} label={t('Dark theme')}>
        {dark ? <Moon className="size-4 text-gold" /> : <Sun className="size-4 text-gold" />}
        {!compact && <span>{t('Dark')}</span>}
      </Switch>
      <Switch checked={lang === 'ur'} onChange={(v) => setLang(v ? 'ur' : 'en')} label="اردو / Urdu">
        <span className="font-[Noto_Nastaliq_Urdu] text-[13px] leading-none" style={{ fontFamily: "'Noto Nastaliq Urdu', serif" }}>اردو</span>
      </Switch>
    </div>
  )
}
