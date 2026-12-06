import { cloneElement, forwardRef, isValidElement, useId, useState, type ReactElement, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { t, tr } from '@/lib/i18n'

const base =
  'w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20 disabled:bg-cream disabled:opacity-70'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(base, 'h-10', className)} {...p} />
))
Input.displayName = 'Input'

/** Password input with a show/hide toggle. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(({ className, ...p }, ref) => {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input ref={ref} type={show ? 'text' : 'password'} className={cn(base, 'h-10 pe-10', className)} {...p} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? t('Hide password') : t('Show password')} aria-pressed={show}
        className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-muted transition-colors hover:text-ink">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
})
PasswordInput.displayName = 'PasswordInput'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(base, 'min-h-[88px] py-2.5 leading-relaxed', className)} {...p} />
))
Textarea.displayName = 'Textarea'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <select ref={ref} className={cn(base, 'h-10 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%237a8090%27 stroke-width=%272%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")] bg-[right_0.75rem_center] bg-no-repeat pe-9', className)} {...p}>
    {children}
  </select>
))
Select.displayName = 'Select'

export function Label({ children, className, htmlFor }: { children: ReactNode; className?: string; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className={cn('mb-1 block text-[13px] font-medium text-ink-soft', className)}>{children}</label>
}

export function Field({ label, hint, error, children, className }: { label?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  const autoId = useId()
  // link the label to a single child control so clicking the label focuses it and screen readers announce it
  const child = isValidElement(children) ? (children as ReactElement<{ id?: string; 'aria-invalid'?: boolean }>) : null
  const id = child?.props.id ?? autoId
  return (
    <div className={className}>
      {label && <Label htmlFor={child ? id : undefined}>{tr(label)}</Label>}
      {child ? cloneElement(child, { id, 'aria-invalid': error ? true : undefined }) : children}
      {error ? <p className="mt-1 text-xs text-danger">{tr(error)}</p> : hint ? <p className="mt-1 text-xs text-muted">{tr(hint)}</p> : null}
    </div>
  )
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 rounded border-line accent-gold" />
      {label}
    </label>
  )
}
