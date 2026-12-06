import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Camera, KeyRound, UserRound } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { publicUrl, supabase, uploadFile } from '@/lib/supabase'
import { CITIES } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Field, Input, PasswordInput, Select } from '@/components/ui/form'
import { Card, CardHeader, PageHeader } from '@/components/ui/misc'
import { PrefSwitches } from '@/components/PrefSwitches'
import { t } from '@/lib/i18n'

export default function Profile() {
  const { user, profile, refresh, roles } = useAuth()
  const [f, setF] = useState({ full_name: '', phone: '', city: '' })
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [pw, setPw] = useState({ next: '', confirm: '' })
  const [pwBusy, setPwBusy] = useState(false)
  useEffect(() => { if (profile) setF({ full_name: profile.full_name, phone: profile.phone ?? '', city: profile.city ?? '' }) }, [profile])

  async function save() {
    if (f.full_name.trim().length < 2) return toast.error(t('Please enter your name'))
    if (f.phone && !/^[+\d][\d\s-]{6,20}$/.test(f.phone)) return toast.error(t('Enter a valid phone number'))
    setBusy(true)
    const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone: f.phone || null, city: f.city || null }).eq('id', user!.id)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(t('Profile saved')); refresh()
  }
  async function avatar(file: File) {
    if (file.size > 2 * 1024 * 1024) return toast.error(t('Avatar must be under 2 MB'))
    setUploading(true)
    try {
      const path = await uploadFile('avatars', user!.id, file)
      const { error } = await supabase.from('profiles').update({ avatar_url: publicUrl('avatars', path) }).eq('id', user!.id)
      if (error) throw error
      toast.success(t('Photo updated')); refresh()
    } catch (err) { toast.error((err as Error).message) } finally { setUploading(false) }
  }
  async function changePassword() {
    if (pw.next.length < 8) return toast.error(t('Password must be at least 8 characters'))
    if (pw.next !== pw.confirm) return toast.error(t('Passwords don’t match'))
    setPwBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw.next })
    setPwBusy(false)
    if (error) return toast.error(error.message)
    setPw({ next: '', confirm: '' }); toast.success(t('Password changed'))
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('Your profile')} subtitle={`${user?.email} · ${roles.join(', ')}`} />
      <div className="space-y-6">
        <Card>
          <CardHeader title={t('Personal details')} />
          <div className="p-5">
            <div className="mb-5 flex items-center gap-4">
              <div className="relative">
                {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="size-16 rounded-full object-cover" /> : <div className="flex size-16 items-center justify-center rounded-full bg-cream text-gold"><UserRound className="size-7" /></div>}
                <label className="absolute -bottom-1 -end-1 flex size-7 cursor-pointer items-center justify-center rounded-full bg-ink text-ivory shadow" aria-label={t('Change photo')}>
                  <Camera className="size-3.5" />
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) avatar(file); e.target.value = '' }} />
                </label>
              </div>
              <p className="text-sm text-muted">{uploading ? t('Uploading…') : t('JPG, PNG or WebP, up to 2 MB')}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Full name')} className="sm:col-span-2"><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
              <Field label={t('Phone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder={t('03xx xxxxxxx')} /></Field>
              <Field label={t('City')}><Select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">—</option>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
            </div>
            <Button className="mt-5" onClick={save} loading={busy}>{t('Save')}</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title={t('Display')} subtitle={t('Theme and language are saved to your account and follow you to other devices.')} />
          <div className="p-5"><PrefSwitches /></div>
        </Card>
        <Card>
          <CardHeader title={t('Change password')} />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label={t('New password')}><PasswordInput autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label={t('Confirm new password')}><PasswordInput autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <div><Button variant="outline" onClick={changePassword} loading={pwBusy}><KeyRound />{t('Update password')}</Button></div>
          </div>
        </Card>
      </div>
    </div>
  )
}
