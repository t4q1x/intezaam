import { useState, type ReactNode } from 'react'
import { ImageIcon, Inbox, Loader2 } from 'lucide-react'
import { cn, type Tone } from '@/lib/utils'
import { tr } from '@/lib/i18n'

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('card', className)}>{children}</div>
}

export function CardHeader({ title, subtitle, action, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 border-b border-line px-5 py-4', className)}>
      <div>
        <h3 className="text-[15px] font-semibold text-ink">{tr(title)}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-muted">{tr(subtitle)}</p>}
      </div>
      {action}
    </div>
  )
}

const toneClass: Record<Tone, string> = {
  neutral: 'bg-cream text-ink-soft border-line',
  info: 'bg-info/8 text-info border-info/20',
  warning: 'bg-warning/10 text-warning border-warning/25',
  success: 'bg-success/10 text-success border-success/20',
  danger: 'bg-danger/8 text-danger border-danger/20',
  gold: 'bg-gold-light/50 text-gold-dark border-gold/30',
}
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium', toneClass[tone], className)}>
      {tr(children)}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-sand/60', className)} />
}

export function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-muted">
      <Loader2 className="size-6 animate-spin" />
    </div>
  )
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-cream text-gold [&_svg]:size-5">{icon ?? <Inbox />}</div>
      <p className="font-medium text-ink">{tr(title)}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{tr(text)}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">{tr(title)}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{tr(subtitle)}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  )
}

export function StatCard({ label, value, hint, icon, tone = 'neutral' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: Tone }) {
  const iconTone: Record<Tone, string> = {
    neutral: 'bg-cream text-ink-soft', info: 'bg-info/10 text-info', warning: 'bg-warning/10 text-warning',
    success: 'bg-success/10 text-success', danger: 'bg-danger/10 text-danger', gold: 'bg-gold-light/60 text-gold-dark',
  }
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted">{tr(label)}</p>
        {icon && <span className={cn('flex size-8 items-center justify-center rounded-lg [&_svg]:size-4', iconTone[tone])}>{icon}</span>}
      </div>
      <p className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{tr(hint)}</p>}
    </div>
  )
}

/** Image with a tasteful fallback when the URL is missing or fails. */
export function Img({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div className={cn('flex items-center justify-center bg-gradient-to-br from-cream to-sand text-gold/70', className)}>
        <ImageIcon className="size-6" />
      </div>
    )
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={cn('object-cover', className)} />
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1 scrollbar-thin', className)}>
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)}
          className={cn('flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors',
            value === t.value ? 'bg-ink text-ivory' : 'text-ink-soft hover:bg-cream')}>
          {tr(t.label)}
          {t.count !== undefined && <span className={cn('rounded-full px-1.5 text-[11px]', value === t.value ? 'bg-surface/20' : 'bg-cream')}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Table({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto scrollbar-thin"><table className="w-full min-w-[640px] text-start text-sm">{children}</table></div>
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn('border-b border-line bg-cream/50 px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-muted', className)}>{tr(children)}</th>
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn('border-b border-line/70 px-4 py-3 align-middle', className)}>{children}</td>
}

export function DemoNotice({ children }: { children: ReactNode }) {
  return <span className="rounded bg-gold-light/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold-dark">{tr(children)}</span>
}
