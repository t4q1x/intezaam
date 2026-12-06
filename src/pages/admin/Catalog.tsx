import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ImagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { publicUrl, supabase, uploadFile } from '@/lib/supabase'
import { useEventCategories, useServiceCategories, useServices } from '@/lib/queries'
import { DISH_GROUPS, MEAL_TYPES, formatPKR, unitLabel } from '@/lib/utils'
import type { EventCategory, PricingUnit, Service } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, EmptyState, Img, ListSkeleton, PageHeader, Table, Tabs, Td, Th } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

const UNITS = Object.keys(unitLabel) as PricingUnit[]

async function uploadCatalogImage(file: File, folder: string) {
  const path = await uploadFile('catalog', folder, file)
  return publicUrl('catalog', path)
}

export default function Catalog() {
  const [tab, setTab] = useState<'services' | 'events'>('services')
  return (
    <div>
      <PageHeader title={t('Catalog & pricing')} subtitle={t('Every price customers see comes from here. Changes apply to new orders only — submitted orders keep their price snapshot.')} />
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[{ value: 'services', label: 'Services' }, { value: 'events', label: 'Event types' }]} />
      {tab === 'services' ? <ServicesTab /> : <EventTypesTab />}
    </div>
  )
}

function ServicesTab() {
  const qc = useQueryClient()
  const { data: services = [], isLoading } = useServices()
  const { data: cats = [] } = useServiceCategories()
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Partial<Service> | null>(null)
  const [deleting, setDeleting] = useState<Service | null>(null)
  const rows = useMemo(() => services.filter((s) => (cat === 'all' || s.category_id === cat) && (!q || s.name.toLowerCase().includes(q.toLowerCase()))), [services, cat, q])
  const refresh = () => qc.invalidateQueries({ queryKey: ['services'] })

  async function toggle(s: Service) {
    const { error } = await supabase.from('services').update({ is_available: !s.is_available }).eq('id', s.id)
    if (error) return toast.error(error.message)
    refresh()
  }
  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row">
        <div className="relative flex-1"><Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search services…')} className="ps-9" /></div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="sm:w-52"><option value="all">{t('All categories')}</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Button onClick={() => setEditing({ category_id: cat !== 'all' ? cat : cats[0]?.id, pricing_unit: 'per_item', is_available: true, meal_types: [] })}><Plus />{t('Add service')}</Button>
      </div>
      {isLoading ? <ListSkeleton /> : rows.length === 0 ? <EmptyState title={t('No services')} /> : (
        <Table>
          <thead><tr><Th /><Th>{t('Service')}</Th><Th>{t('Category')}</Th><Th className="text-end">{t('Price')}</Th><Th>{t('Unit')}</Th><Th>{t('Status')}</Th><Th /></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id}>
              <Td className="w-14"><Img src={s.image_url} alt={s.name} className="size-10 rounded-md" /></Td>
              <Td><p className="font-medium">{s.name}</p>{s.subcategory && <p className="text-xs text-muted">{DISH_GROUPS[s.subcategory] ?? s.subcategory}</p>}</Td>
              <Td>{cats.find((c) => c.id === s.category_id)?.name}</Td>
              <Td className="text-end font-medium">{formatPKR(s.unit_price)}</Td>
              <Td className="text-xs text-muted">{unitLabel[s.pricing_unit]}</Td>
              <Td><button onClick={() => toggle(s)}><Badge tone={s.is_available ? 'success' : 'neutral'}>{s.is_available ? t('Available') : t('Hidden')}</Badge></button></Td>
              <Td className="whitespace-nowrap text-end">
                <Button size="icon" variant="ghost" aria-label={t('Edit')} onClick={() => setEditing(s)}><Pencil /></Button>
                <Button size="icon" variant="ghost" aria-label={t('Delete')} className="text-danger" onClick={() => setDeleting(s)}><Trash2 /></Button>
              </Td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {editing && <ServiceDialog service={editing} onClose={() => setEditing(null)} onDone={refresh} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title={t('Delete service?')} tone="danger" confirmLabel="Delete"
        description={<>“{deleting?.name}” will be removed from the catalog. Existing orders keep their own copy of the name and price. If you might offer it again, hide it instead.</>}
        onConfirm={async () => {
          const { error } = await supabase.from('services').delete().eq('id', deleting!.id)
          if (error) { toast.error(error.message.includes('foreign key') ? 'This service is used by orders — hide it instead.' : error.message); return }
          toast.success(t('Service deleted')); refresh()
        }} />
    </Card>
  )
}

function ServiceDialog({ service, onClose, onDone }: { service: Partial<Service>; onClose: () => void; onDone: () => void }) {
  const { data: cats = [] } = useServiceCategories()
  const [f, setF] = useState({
    name: service.name ?? '', description: service.description ?? '', category_id: service.category_id ?? '', unit_price: service.unit_price?.toString() ?? '',
    pricing_unit: service.pricing_unit ?? 'per_item', subcategory: service.subcategory ?? '', meal_types: service.meal_types ?? [],
    is_available: service.is_available ?? true, sort_order: service.sort_order?.toString() ?? '100', image_url: service.image_url ?? '',
  })
  const [busy, setBusy] = useState(false)
  const isCatering = cats.find((c) => c.id === f.category_id)?.slug === 'catering'
  async function save() {
    const price = Number(f.unit_price)
    if (f.name.trim().length < 2) return toast.error(t('Name is required'))
    if (!f.category_id) return toast.error(t('Choose a category'))
    if (!Number.isFinite(price) || price < 0) return toast.error(t('Enter a valid price'))
    setBusy(true)
    const payload = {
      name: f.name.trim(), description: f.description || null, category_id: f.category_id, unit_price: price, pricing_unit: f.pricing_unit,
      subcategory: f.subcategory || null, meal_types: isCatering ? f.meal_types : [], is_available: f.is_available,
      sort_order: Number(f.sort_order) || 100, image_url: f.image_url || null,
    }
    const { error } = service.id ? await supabase.from('services').update(payload).eq('id', service.id) : await supabase.from('services').insert(payload)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(t('Saved')); onClose(); onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={service.id ? t('Edit service') : t('Add service')} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>{t('Cancel')}</Button><Button onClick={save} loading={busy}>{t('Save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Name')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('Category')}><Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">{t('Choose…')}</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={t('Sub-group')} hint={t('Optional, e.g. pakistani, desserts')}><Input value={f.subcategory} onChange={(e) => setF({ ...f, subcategory: e.target.value })} /></Field>
        <Field label={t('Price (PKR)')}><Input type="number" min={0} value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: e.target.value })} /></Field>
        <Field label={t('Pricing unit')}><Select value={f.pricing_unit} onChange={(e) => setF({ ...f, pricing_unit: e.target.value as PricingUnit })}>{UNITS.map((u) => <option key={u} value={u}>{unitLabel[u]}</option>)}</Select></Field>
        <Field label={t('Description')} className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {isCatering && (
          <div className="sm:col-span-2">
            <p className="mb-2 text-[13px] font-medium text-ink-soft">{t('Served for meal types')}</p>
            <div className="flex flex-wrap gap-2">{MEAL_TYPES.map((m) => (
              <button key={m.slug} type="button" onClick={() => setF({ ...f, meal_types: f.meal_types.includes(m.slug) ? f.meal_types.filter((x) => x !== m.slug) : [...f.meal_types, m.slug] })}
                className={`rounded-full border px-3 py-1 text-xs ${f.meal_types.includes(m.slug) ? 'border-gold bg-gold-light/40 text-gold-dark' : 'border-line text-ink-soft'}`}>{m.label}</button>
            ))}</div>
          </div>
        )}
        <ImageField value={f.image_url} onChange={(image_url) => setF({ ...f, image_url })} folder="services" />
        <Field label={t('Sort order')}><Input type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_available} onChange={(e) => setF({ ...f, is_available: e.target.checked })} className="accent-gold" />{t('Available to customers')}</label>
      </div>
    </Dialog>
  )
}

function ImageField({ value, onChange, folder }: { value: string; onChange: (v: string) => void; folder: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="sm:col-span-2">
      <p className="mb-1.5 text-[13px] font-medium text-ink-soft">{t('Image')}</p>
      <div className="flex items-center gap-3">
        <Img src={value} alt="" className="size-16 shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t('Image URL, or upload →')} />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gold-dark hover:underline">
            <ImagePlus className="size-3.5" />{busy ? t('Uploading…') : t('Upload image (max 5 MB)')}
            <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={async (e) => {
              const file = e.target.files?.[0]; if (!file) return
              setBusy(true)
              try { onChange(await uploadCatalogImage(file, folder)) } catch (err) { toast.error((err as Error).message) } finally { setBusy(false); e.target.value = '' }
            }} />
          </label>
        </div>
      </div>
    </div>
  )
}

function EventTypesTab() {
  const qc = useQueryClient()
  const { data = [], isLoading } = useEventCategories()
  const [editing, setEditing] = useState<Partial<EventCategory> | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['event_categories'] })
  return (
    <Card>
      <div className="flex justify-end border-b border-line p-4"><Button onClick={() => setEditing({ is_active: true, sort_order: 100 })}><Plus />{t('Add event type')}</Button></div>
      {isLoading ? <ListSkeleton /> : (
        <Table>
          <thead><tr><Th /><Th>{t('Event type')}</Th><Th>{t('Urdu')}</Th><Th className="text-end">{t('Starting from')}</Th><Th>{t('Status')}</Th><Th /></tr></thead>
          <tbody>{data.map((c) => (
            <tr key={c.id}>
              <Td className="w-14"><Img src={c.image_url} alt={c.name} className="size-10 rounded-md" /></Td>
              <Td><p className="font-medium">{c.name}</p><p className="max-w-xs truncate text-xs text-muted">{c.description}</p></Td>
              <Td className="urdu text-base">{c.urdu_name}</Td>
              <Td className="text-end">{c.starting_price ? formatPKR(c.starting_price) : '—'}</Td>
              <Td><Badge tone={c.is_active ? 'success' : 'neutral'}>{c.is_active ? t('Active') : t('Hidden')}</Badge></Td>
              <Td className="text-end"><Button size="icon" variant="ghost" aria-label={t('Edit')} onClick={() => setEditing(c)}><Pencil /></Button></Td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {editing && <EventTypeDialog cat={editing} onClose={() => setEditing(null)} onDone={refresh} />}
    </Card>
  )
}

function EventTypeDialog({ cat, onClose, onDone }: { cat: Partial<EventCategory>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    name: cat.name ?? '', slug: cat.slug ?? '', urdu_name: cat.urdu_name ?? '', description: cat.description ?? '', image_url: cat.image_url ?? '',
    starting_price: cat.starting_price?.toString() ?? '', sort_order: cat.sort_order?.toString() ?? '100', is_active: cat.is_active ?? true,
  })
  const [busy, setBusy] = useState(false)
  async function save() {
    if (f.name.trim().length < 2) return toast.error(t('Name is required'))
    const slug = (f.slug || f.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    setBusy(true)
    const payload = {
      name: f.name.trim(), slug, urdu_name: f.urdu_name || null, description: f.description || null, image_url: f.image_url || null,
      starting_price: f.starting_price ? Number(f.starting_price) : null, sort_order: Number(f.sort_order) || 100, is_active: f.is_active,
    }
    const { error } = cat.id ? await supabase.from('event_categories').update(payload).eq('id', cat.id) : await supabase.from('event_categories').insert(payload)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(t('Saved')); onClose(); onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={cat.id ? t('Edit event type') : t('Add event type')} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>{t('Cancel')}</Button><Button onClick={save} loading={busy}>{t('Save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('Urdu name')}><Input dir="rtl" className="urdu" value={f.urdu_name} onChange={(e) => setF({ ...f, urdu_name: e.target.value })} /></Field>
        <Field label={t('URL slug')} hint={t('Generated from the name if empty')}><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></Field>
        <Field label={t('Starting price (PKR)')} hint={t('Shown on the landing page')}><Input type="number" min={0} value={f.starting_price} onChange={(e) => setF({ ...f, starting_price: e.target.value })} /></Field>
        <Field label={t('Description')} className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <ImageField value={f.image_url} onChange={(image_url) => setF({ ...f, image_url })} folder="event-types" />
        <Field label={t('Sort order')}><Input type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="accent-gold" />{t('Visible to customers')}</label>
      </div>
    </Dialog>
  )
}
