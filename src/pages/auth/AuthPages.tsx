import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { MailCheck, Store, User } from 'lucide-react'
import { z } from 'zod'
import { supabase, errorMessage } from '@/lib/supabase'
import { cn, CITIES } from '@/lib/utils'
import { Logo } from '@/components/brand'
import { PrefSwitches } from '@/components/PrefSwitches'
import { Button } from '@/components/ui/button'
import { Field, Input, PasswordInput, Select } from '@/components/ui/form'
import { t } from '@/lib/i18n'

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="keep-dark relative hidden overflow-hidden bg-ink lg:flex lg:flex-col lg:items-center lg:justify-center">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(196,155,63,0.25),transparent_55%)]" />
        <p className="urdu text-gold-sheen relative text-[110px]" style={{ lineHeight: 1.9 }}>انتظام</p>
        <p className="relative -mt-4 text-sm font-semibold tracking-[0.5em] text-ivory">INTEZAAM</p>
        <p className="relative mt-6 font-display text-2xl italic text-ivory/70">{t('Every Event, Perfectly Arranged.')}</p>
      </div>
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-3"><Logo /><PrefSwitches compact /></div>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          <h1 className="font-display text-3xl font-semibold sm:text-[2.1rem]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </motion.div>
      </div>
    </div>
  )
}

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation() as { state?: { from?: string } }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      toast.error(error.message.includes('Email not confirmed') ? 'Please verify your email first — check your inbox.' : errorMessage(error))
      return
    }
    toast.success(t('Welcome back'))
    navigate(location.state?.from ?? '/dashboard', { replace: true })
  }

  return (
    <AuthShell title={t('Welcome back')} subtitle={<>{t('New to INTEZAAM?')} <Link to="/register" className="font-medium text-gold-dark hover:underline">{t('Create an account')}</Link></>}>
      <form onSubmit={submit} className="space-y-3.5">
        <Field label={t('Email')}><Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t('Password')}><PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-sm text-gold-dark hover:underline">{t('Forgot password?')}</Link></div>
        <Button type="submit" className="!mt-5 w-full" size="lg" loading={busy}>{t('Sign in')}</Button>
      </form>
    </AuthShell>
  )
}

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name').max(120),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().regex(/^[+0-9\s-]{10,16}$/, 'Enter a valid phone number, e.g. 0300 1234567'),
  password: z.string().min(8, 'At least 8 characters'),
  confirm: z.string(),
  city: z.string().min(2),
  business_name: z.string().optional(),
}).refine((f) => f.password === f.confirm, { path: ['confirm'], message: t('Passwords do not match') })

export function Register() {
  const [params] = useSearchParams()
  const [as, setAs] = useState<'customer' | 'vendor'>(params.get('as') === 'vendor' ? 'vendor' : 'customer')
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', confirm: '', city: 'Lahore', business_name: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const parsed = registerSchema.safeParse(form)
    const errs: Record<string, string> = {}
    if (!parsed.success) parsed.error.issues.forEach((i) => { errs[String(i.path[0])] = i.message })
    if (as === 'vendor' && form.business_name.trim().length < 2) errs.business_name = 'Enter your business name'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    // signup_as only chooses between customer and vendor; the database never grants admin from signup data
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: { full_name: form.full_name.trim(), phone: form.phone.trim(), city: form.city, signup_as: as, business_name: as === 'vendor' ? form.business_name.trim() : undefined },
      },
    })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    if (data.session) { toast.success(t('Account created')); return }
    setSent(true)
  }

  if (sent) {
    return (
      <AuthShell title={t('Check your inbox')}>
        <div className="card p-6 text-center">
          <MailCheck className="mx-auto size-10 text-gold" />
          <p className="mt-4 text-sm text-ink-soft">{t('We sent a verification link to')} <span className="font-medium text-ink">{form.email}</span>. Open it to activate your account, then sign in.</p>
          {as === 'vendor' && <p className="mt-3 text-sm text-muted">{t('Vendor accounts are reviewed by the INTEZAAM team before you can receive requests.')}</p>}
          <Button asChild variant="outline" className="mt-6"><Link to="/login">{t('Go to sign in')}</Link></Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title={t('Create your account')} subtitle={<>{t('Already have an account?')} <Link to="/login" className="font-medium text-gold-dark hover:underline">{t('Sign in')}</Link></>}>
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
        {([['customer', User, 'I’m planning an event'], ['vendor', Store, 'I’m a vendor']] as const).map(([v, Icon, label]) => (
          <button key={v} type="button" onClick={() => setAs(v)} className={cn('flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors', as === v ? 'bg-ink text-ivory' : 'text-ink-soft hover:bg-cream')}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <div className={cn('grid gap-x-3 gap-y-3.5', as === 'vendor' && 'sm:grid-cols-2')}>
          {as === 'vendor' && <Field label={t('Business name')} error={errors.business_name}><Input value={form.business_name} onChange={set('business_name')} autoComplete="organization" /></Field>}
          <Field label={t('Full name')} error={errors.full_name}><Input value={form.full_name} onChange={set('full_name')} autoComplete="name" /></Field>
        </div>
        <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-2">
          <Field label={t('Phone')} error={errors.phone}><Input value={form.phone} onChange={set('phone')} placeholder="0300 1234567" autoComplete="tel" /></Field>
          <Field label={t('City')}><Select value={form.city} onChange={set('city')}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
        </div>
        <Field label={t('Email')} error={errors.email}><Input type="email" value={form.email} onChange={set('email')} autoComplete="email" /></Field>
        <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-2">
        <Field label={t('Password')} error={errors.password} hint={t('At least 8 characters')}><PasswordInput value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>
        <Field label={t('Confirm password')} error={errors.confirm ?? (form.confirm && form.confirm !== form.password ? 'Passwords do not match' : undefined)}
          hint={form.confirm && form.confirm === form.password ? '✓ Passwords match' : undefined}>
          <PasswordInput value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
        </Field>
        </div>
        <Button type="submit" className="!mt-5 w-full" size="lg" loading={busy}>{as === 'vendor' ? t('Apply as vendor') : t('Create account')}</Button>
      </form>
    </AuthShell>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    setSent(true)
  }
  return (
    <AuthShell title={t('Reset your password')} subtitle={t('We’ll email you a secure link to choose a new password.')}>
      {sent ? (
        <div className="card p-6 text-sm text-ink-soft">{t('If an account exists for')} <b>{email}</b>{t(', a reset link is on its way.')} <Link to="/login" className="text-gold-dark hover:underline">{t('Back to sign in')}</Link></div>
      ) : (
        <form onSubmit={submit} className="space-y-3.5">
          <Field label={t('Email')}><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" className="!mt-5 w-full" size="lg" loading={busy}>{t('Send reset link')}</Button>
          <p className="text-center text-sm"><Link to="/login" className="text-gold-dark hover:underline">{t('Back to sign in')}</Link></p>
        </form>
      )}
    </AuthShell>
  )
}

export function ResetPassword() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setReady(!!data.session))
    const { data } = supabase.auth.onAuthStateChange((ev, s) => { if (ev === 'PASSWORD_RECOVERY' || s) setReady(true) })
    return () => data.subscription.unsubscribe()
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return toast.error(t('Password must be at least 8 characters'))
    if (password !== confirm) return toast.error(t('Passwords do not match'))
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    toast.success(t('Password updated'))
    navigate('/dashboard')
  }

  return (
    <AuthShell title={t('Choose a new password')}>
      {!ready ? (
        <p className="text-sm text-muted">{t('Open this page from the reset link in your email.')} <Link to="/forgot-password" className="text-gold-dark hover:underline">{t('Request a new link')}</Link></p>
      ) : (
        <form onSubmit={submit} className="space-y-3.5">
          <Field label={t('New password')}><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
          <Field label={t('Confirm password')}><PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
          <Button type="submit" className="!mt-5 w-full" size="lg" loading={busy}>{t('Update password')}</Button>
        </form>
      )}
    </AuthShell>
  )
}
