import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MessageSquare, Pencil, Plus, Star, Store } from 'lucide-react'
import { rpc, supabase } from '@/lib/supabase'
import { CITIES, formatPKR } from '@/lib/utils'
import type { Vendor } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, DemoNotice, EmptyState, ListSkeleton, PageHeader, Tabs } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

const SPECIALTIES = ['decoration', 'catering', 'furniture', 'lighting', 'flooring', 'additional']

export default function Vendors() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'all' | 'approved' | 'pending' | 'suspended'>('all')
  const [editing, setEditing] = useState<Partial<Vendor> | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['vendors', 'admin'],
    queryFn: async () => {
      const [v, a, c, p, r] = await Promise.all([
        supabase.from('vendors').select('*').order('created_at'),
        supabase.from('vendor_assignments').select('vendor_id, status'),
        supabase.from('platform_commissions').select('vendor_id, gross_amount, vendor_share, status'),
        supabase.from('vendor_payouts').select('vendor_id, amount, status'),
        supabase.from('reviews').select('vendor_id, rating'),
      ])
      return { vendors: (v.data ?? []) as Vendor[], assignments: a.data ?? [], commissions: c.data ?? [], payouts: p.data ?? [], reviews: r.data ?? [] }
    },
  })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['vendors'] }) }

  async function setStatus(v: Vendor, status: Vendor['status']) {
    const { error } = await supabase.from('vendors').update({ status }).eq('id', v.id)
    if (error) return toast.error(error.message)
    toast.success(`${v.business_name} ${status}`); refresh()
  }
  async function message(v: Vendor) {
    if (!v.user_id) return toast.error(t('This vendor has no login yet. Ask them to sign up as a vendor with the same email.'))
    try { const id = await rpc<string>('start_conversation', { p_other: v.user_id, p_subject: v.business_name }); navigate(`/messages?c=${id}`) } catch (err) { toast.error((err as Error).message) }
  }

  const vendors = (data?.vendors ?? []).filter((v) => tab === 'all' || v.status === tab)
  return (
    <div>
      <PageHeader title={t('Vendors')} subtitle={t('Contracted vendor partners, approvals and performance')} action={<Button onClick={() => setEditing({ status: 'approved', city: 'Lahore', specialties: [] })}><Plus />{t('Add vendor')}</Button>} />
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[
        { value: 'all', label: 'All', count: data?.vendors.length },
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending approval', count: data?.vendors.filter((v) => v.status === 'pending').length },
        { value: 'suspended', label: 'Suspended' },
      ]} />
      {isLoading ? <Card><ListSkeleton /></Card> : vendors.length === 0 ? <Card><EmptyState icon={<Store />} title={t('No vendors here')} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2">
          {vendors.map((v) => {
            const as = data!.assignments.filter((a) => a.vendor_id === v.id)
            const cs = data!.commissions.filter((c) => c.vendor_id === v.id && c.status !== 'void')
            const ps = data!.payouts.filter((p) => p.vendor_id === v.id)
            const rs = data!.reviews.filter((r) => r.vendor_id === v.id)
            const rating = rs.length ? rs.reduce((s, r) => s + r.rating, 0) / rs.length : null
            const pendingPay = ps.filter((p) => p.status === 'pending' || p.status === 'ready').reduce((s, p) => s + Number(p.amount), 0)
            const paid = ps.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0)
            return (
              <Card key={v.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{v.business_name}</p>{v.is_demo && <DemoNotice>{t('Demo')}</DemoNotice>}</div>
                    <p className="text-xs text-muted">{v.city} · {v.email ?? 'no email'} · {v.phone ?? ''}</p>
                  </div>
                  <Badge tone={v.status === 'approved' ? 'success' : v.status === 'pending' ? 'warning' : 'danger'}>{t(v.status)}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">{v.specialties.map((s) => <Badge key={s}>{s}</Badge>)}{!v.is_available && <Badge tone="warning">{t('Unavailable')}</Badge>}{!v.user_id && <Badge tone="neutral">{t('No login linked')}</Badge>}</div>
                <div className="mt-4 grid grid-cols-4 gap-2 rounded-lg bg-cream/60 p-3 text-center">
                  <Stat label={t('Requests')} value={as.length} />
                  <Stat label={t('Quoted')} value={as.filter((a) => ['quoted', 'selected', 'not_selected'].includes(a.status)).length} />
                  <Stat label={t('Won')} value={cs.length} />
                  <Stat label={t('Rating')} value={rating ? <span className="flex items-center justify-center gap-0.5">{rating.toFixed(1)}<Star className="size-3 fill-gold text-gold" /></span> : '—'} />
                </div>
                <div className="mt-3 flex justify-between text-xs text-muted">
                  <span>{t('Bookings')} {formatPKR(cs.reduce((s, c) => s + Number(c.gross_amount), 0))}</span>
                  <span>{t('Paid')} {formatPKR(paid)} · {t('Owed')} {formatPKR(pendingPay)}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {v.status !== 'approved' && <Button size="sm" variant="success" onClick={() => setStatus(v, 'approved')}>{t('Approve')}</Button>}
                  {v.status === 'approved' && <Button size="sm" variant="outline" className="text-danger" onClick={() => setStatus(v, 'suspended')}>{t('Suspend')}</Button>}
                  <Button size="sm" variant="outline" onClick={() => setEditing(v)}><Pencil />{t('Edit')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => message(v)}><MessageSquare />{t('Message')}</Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {editing && <VendorDialog vendor={editing} onClose={() => setEditing(null)} onDone={refresh} />}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><p className="text-base font-semibold">{value}</p><p className="text-[11px] text-muted">{label}</p></div>
}

function VendorDialog({ vendor, onClose, onDone }: { vendor: Partial<Vendor>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    business_name: vendor.business_name ?? '', description: vendor.description ?? '', city: vendor.city ?? 'Lahore', phone: vendor.phone ?? '',
    email: vendor.email ?? '', specialties: vendor.specialties ?? [], is_available: vendor.is_available ?? true, status: vendor.status ?? 'approved',
  })
  const [busy, setBusy] = useState(false)
  async function save() {
    if (f.business_name.trim().length < 2) return toast.error(t('Business name is required'))
    setBusy(true)
    const payload = { ...f, business_name: f.business_name.trim(), email: f.email.trim() || null, phone: f.phone || null, description: f.description || null }
    const { error } = vendor.id ? await supabase.from('vendors').update(payload).eq('id', vendor.id) : await supabase.from('vendors').insert(payload)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(vendor.id ? t('Vendor updated') : t('Vendor added')); onClose(); onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={vendor.id ? t('Edit vendor') : t('Add vendor')} size="lg"
      description={!vendor.id ? 'The vendor can then sign up as a vendor with this email to get their own login — it links automatically.' : undefined}
      footer={<><Button variant="outline" onClick={onClose}>{t('Cancel')}</Button><Button onClick={save} loading={busy}>{t('Save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Business name')} className="sm:col-span-2"><Input value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} /></Field>
        <Field label={t('Email')}><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={t('Phone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label={t('City')}><Select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
        <Field label={t('Status')}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Vendor['status'] })}><option value="approved">{t('Approved')}</option><option value="pending">{t('Pending')}</option><option value="suspended">{t('Suspended')}</option></Select></Field>
        <Field label={t('Description')} className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-2 text-[13px] font-medium text-ink-soft">{t('Specialties')}</p>
          <div className="flex flex-wrap gap-2">{SPECIALTIES.map((s) => (
            <button key={s} type="button" onClick={() => setF({ ...f, specialties: f.specialties.includes(s) ? f.specialties.filter((x) => x !== s) : [...f.specialties, s] })}
              className={`rounded-full border px-3 py-1 text-xs capitalize ${f.specialties.includes(s) ? 'border-gold bg-gold-light/40 text-gold-dark' : 'border-line text-ink-soft'}`}>{t(s)}</button>
          ))}</div>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.is_available} onChange={(e) => setF({ ...f, is_available: e.target.checked })} className="accent-gold" />{t('Available for new bookings')}</label>
      </div>
    </Dialog>
  )
}
