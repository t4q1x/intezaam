import { useState, type ReactNode } from 'react'
import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Textarea } from './form'
import { t, tr } from '@/lib/i18n'

export function Dialog({ open, onOpenChange, title, description, children, footer, size = 'md' }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const w = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size]
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-night/40 backdrop-blur-[2px] data-[state=open]:animate-[fadeIn_150ms_ease-out]" />
        <D.Content className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)] focus:outline-none data-[state=open]:animate-[popIn_180ms_ease-out]', w)}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <D.Title className="text-base font-semibold text-ink">{tr(title)}</D.Title>
              {description ? <D.Description className="mt-0.5 text-[13px] text-muted">{tr(description)}</D.Description> : <D.Description className="sr-only">{String(tr(title))}</D.Description>}
            </div>
            <D.Close className="rounded-md p-1 text-muted hover:bg-cream hover:text-ink"><X className="size-4" /></D.Close>
          </div>
          <div className="overflow-y-auto px-5 py-4 scrollbar-thin">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

/** Confirmation dialog, optionally asking for a note. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', tone = 'primary', withNote, notePlaceholder, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: ReactNode; confirmLabel?: string
  tone?: 'primary' | 'danger' | 'gold' | 'success'; withNote?: boolean; notePlaceholder?: string; onConfirm: (note: string) => Promise<void> | void
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) setNote('') } }} title={title} size="sm"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('Cancel')}</Button>
        <Button variant={tone} loading={busy} onClick={async () => {
          setBusy(true)
          try { await onConfirm(note.trim()); onOpenChange(false); setNote('') } finally { setBusy(false) }
        }}>{tr(confirmLabel)}</Button>
      </>}>
      {description && <div className="text-sm text-ink-soft">{tr(description)}</div>}
      {withNote && <Textarea className="mt-3" placeholder={notePlaceholder ?? t('Add a note (optional)')} value={note} onChange={(e) => setNote(e.target.value)} />}
    </Dialog>
  )
}
