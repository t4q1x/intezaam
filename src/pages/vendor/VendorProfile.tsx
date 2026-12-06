import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ImagePlus, Star, Trash2 } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { publicUrl, supabase, uploadFile } from '@/lib/supabase'
import { CITIES, fmtDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

const SPECIALTIES = ['decoration', 'catering', 'furniture', 'lighting', 'flooring', 'additional']

export default function VendorProfile() {
  const { vendor, refresh } = useAuth()
  const qc = useQueryClient()
  const [f, setF] = useState({ business_name: '', description: '', city: 'Lahore', phone: '', specialties: [] as string[], is_available: true })
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  useEffect(() => {
    if (vendor) setF({ business_name: vendor.business_name, description: vendor.description ?? '', city: vendor.city, phone: vendor.phone ?? '', specialties: vendor.specialties, is_available: vendor.is_available })
  }, [vendor])
  const { data: portfolio = [] } = useQuery({
    queryKey: ['portfolio', vendor?.id], enabled: !!vendor,
    queryFn: async () => (await supabase.from('vendor_portfolio').select('*').eq('vendor_id', vendor!.id).order('sort_order')).data ?? [],
  })
  const { data: reviews = [] } = useQuery({
    queryKey: ['vendor-reviews', vendor?.id], enabled: !!vendor,
    queryFn: async () => (await supabase.from('reviews').select('rating, comment, created_at').eq('vendor_id', vendor!.id).order('created_at', { ascending: false })).data ?? [],
  })
  if (!vendor) return <Card><EmptyState title={t('No vendor profile linked to this account')} /></Card>

  async function save() {
    if (f.business_name.trim().length < 2) return toast.error(t('Business name is required'))
    setBusy(true)
    const { error } = await supabase.from('vendors').update({ ...f, business_name: f.business_name.trim(), description: f.description || null, phone: f.phone || null }).eq('id', vendor!.id)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(t('Business profile saved')); refresh()
  }
  async function addImage(file: File) {
    setUploading(true)
    try {
      const path = await uploadFile('vendor-portfolios', vendor!.id, file)
      const { error } = await supabase.from('vendor_portfolio').insert({ vendor_id: vendor!.id, image_url: publicUrl('vendor-portfolios', path), sort_order: portfolio.length })
      if (error) throw error
      qc.invalidateQueries({ queryKey: ['portfolio', vendor!.id] })
    } catch (err) { toast.error((err as Error).message) } finally { setUploading(false) }
  }
  async function removeImage(id: string, url: string) {
    const { error } = await supabase.from('vendor_portfolio').delete().eq('id', id)
    if (error) return toast.error(error.message)
    const marker = '/vendor-portfolios/'
    if (url.includes(marker)) await supabase.storage.from('vendor-portfolios').remove([url.split(marker)[1]])
    qc.invalidateQueries({ queryKey: ['portfolio', vendor!.id] })
  }
  const rating = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : null

  return (
    <div>
      <PageHeader title={t('Business profile')} subtitle={<>Status: <Badge tone={vendor.status === 'approved' ? 'success' : vendor.status === 'pending' ? 'warning' : 'danger'}>{vendor.status}</Badge></>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t('Business details')} />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label={t('Business name')} className="sm:col-span-2"><Input value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} /></Field>
              <Field label={t('Phone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder={t('03xx xxxxxxx')} /></Field>
              <Field label={t('City')}><Select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
              <Field label={t('About your business')} className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
              <div className="sm:col-span-2">
                <p className="mb-2 text-[13px] font-medium text-ink-soft">{t('What do you provide?')}</p>
                <div className="flex flex-wrap gap-2">{SPECIALTIES.map((s) => (
                  <button key={s} type="button" onClick={() => setF({ ...f, specialties: f.specialties.includes(s) ? f.specialties.filter((x) => x !== s) : [...f.specialties, s] })}
                    className={`rounded-full border px-3 py-1 text-xs capitalize ${f.specialties.includes(s) ? 'border-gold bg-gold-light/40 text-gold-dark' : 'border-line text-ink-soft'}`}>{t(s)}</button>
                ))}</div>
              </div>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.is_available} onChange={(e) => setF({ ...f, is_available: e.target.checked })} className="accent-gold" />{t('Accepting new bookings')}</label>
              <div className="sm:col-span-2"><Button onClick={save} loading={busy}>{t('Save changes')}</Button></div>
            </div>
          </Card>
          <Card>
            <CardHeader title={t('Portfolio')} subtitle={t('Photos of your past work (JPG, PNG or WebP, max 5 MB)')} action={
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-medium hover:bg-cream">
                <ImagePlus className="size-3.5" />{uploading ? t('Uploading…') : t('Add photo')}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) addImage(file); e.target.value = '' }} />
              </label>} />
            {portfolio.length === 0 ? <EmptyState icon={<ImagePlus />} title={t('No photos yet')} text={t('Customers and the INTEZAAM team see these when choosing vendors.')} /> : (
              <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
                {portfolio.map((p) => (
                  <div key={p.id} className="group relative aspect-[4/3] overflow-hidden rounded-lg bg-cream">
                    <img src={p.image_url} alt={p.caption ?? t('Portfolio')} className="size-full object-cover" />
                    <button onClick={() => removeImage(p.id, p.image_url)} aria-label={t('Remove photo')} className="absolute end-2 top-2 rounded-md bg-surface/90 p-1.5 text-danger opacity-0 shadow transition group-hover:opacity-100"><Trash2 className="size-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title={t('Customer reviews')} subtitle={rating ? t('{avg} average from {n}', { avg: rating.toFixed(1), n: reviews.length }) : undefined} />
          {reviews.length === 0 ? <EmptyState icon={<Star />} title={t('No reviews yet')} /> : (
            <div className="divide-y divide-line">{reviews.map((r, i) => (
              <div key={i} className="px-5 py-3">
                <div className="flex items-center justify-between"><span className="flex">{Array.from({ length: 5 }).map((_, n) => <Star key={n} className={`size-3.5 ${n < r.rating ? 'fill-gold text-gold' : 'text-line'}`} />)}</span><span className="text-xs text-muted">{fmtDate(r.created_at)}</span></div>
                {r.comment && <p className="mt-1 text-sm text-ink-soft">{r.comment}</p>}
              </div>
            ))}</div>
          )}
        </Card>
      </div>
    </div>
  )
}
