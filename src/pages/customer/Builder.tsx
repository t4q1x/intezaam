import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Check, ImagePlus, Minus, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react'
import { useEventCategories, useServiceCategories, useServices } from '@/lib/queries'
import { rpc, supabase, uploadFile } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { cn, CITIES, DISH_GROUPS, formatPKR, MEAL_TYPES, todayPK, unitLabel, unitShort } from '@/lib/utils'
import type { Service } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Card, Img, PageHeader, Skeleton } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

interface Sel { qty: number; followGuests: boolean; notes?: string }
interface Custom { key: string; title: string; quantity: number; description: string; file?: File | null }
export interface PlannerPackage { event_category_id: string | null; guests: number; budget: number | null; meal_type: string | null; items: { service_id: string; quantity: number }[] }

export const AI_HANDOFF_KEY = 'intezaam:ai-package'

export default function Builder() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { profile } = useAuth()
  const { data: eventCats } = useEventCategories()
  const { data: serviceCats } = useServiceCategories()
  const { data: services, isLoading } = useServices()

  const [details, setDetails] = useState({
    event_category_id: '', title: '', event_date: '', event_time: '', city: profile?.city ?? 'Lahore', venue_address: '',
    guest_count: 100, budget: '', meal_type: 'dinner', special_instructions: '',
  })
  const [sel, setSel] = useState<Record<string, Sel>>({})
  const [custom, setCustom] = useState<Custom[]>([])
  const [tab, setTab] = useState('furniture')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [summaryOpen, setSummaryOpen] = useState(false)

  // Prefill: category from URL, AI package handoff, or re-order of a previous event
  useEffect(() => {
    if (!eventCats || !services) return
    const slug = params.get('category')
    if (slug) {
      const c = eventCats.find((x) => x.slug === slug)
      if (c) setDetails((d) => ({ ...d, event_category_id: c.id, title: d.title || `${c.name} event` }))
    }
    const raw = sessionStorage.getItem(AI_HANDOFF_KEY)
    if (params.get('from') === 'ai' && raw) {
      sessionStorage.removeItem(AI_HANDOFF_KEY)
      const pkg = JSON.parse(raw) as PlannerPackage
      const c = eventCats.find((x) => x.id === pkg.event_category_id)
      setDetails((d) => ({ ...d, event_category_id: pkg.event_category_id ?? d.event_category_id, guest_count: pkg.guests,
        budget: pkg.budget ? String(pkg.budget) : d.budget, meal_type: pkg.meal_type ?? d.meal_type, title: d.title || (c ? `${c.name} event` : 'My event') }))
      const next: Record<string, Sel> = {}
      for (const it of pkg.items) {
        const s = services.find((x) => x.id === it.service_id)
        if (s) next[s.id] = { qty: it.quantity, followGuests: s.pricing_unit === 'per_person' && it.quantity === pkg.guests }
      }
      setSel(next)
      toast.success(t('AI suggestion loaded. Review and adjust anything you like.'))
    }
    const reorder = params.get('reorder')
    if (reorder) {
      ;(async () => {
        const [{ data: ev }, { data: items }] = await Promise.all([
          supabase.from('events').select('*').eq('id', reorder).maybeSingle(),
          supabase.from('event_items').select('service_id,quantity,pricing_unit').eq('event_id', reorder),
        ])
        if (!ev) return
        setDetails((d) => ({ ...d, event_category_id: ev.event_category_id ?? '', title: `${ev.title} (repeat)`, city: ev.city,
          venue_address: ev.venue_address, guest_count: ev.guest_count, budget: ev.budget ? String(ev.budget) : '', meal_type: ev.meal_type ?? d.meal_type,
          special_instructions: ev.special_instructions ?? '' }))
        const next: Record<string, Sel> = {}
        for (const it of items ?? []) {
          if (it.service_id && services.some((s) => s.id === it.service_id && s.is_available))
            next[it.service_id] = { qty: Number(it.quantity), followGuests: it.pricing_unit === 'per_person' && Number(it.quantity) === ev.guest_count }
        }
        setSel(next)
        toast.success(t('Previous package loaded. Choose a new date to continue.'))
      })()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventCats, services])

  const byId = useMemo(() => new Map((services ?? []).map((s) => [s.id, s])), [services])
  const catSlug = useMemo(() => new Map((serviceCats ?? []).map((c) => [c.id, c.slug])), [serviceCats])

  function setGuests(n: number) {
    const g = Math.max(1, Math.min(10000, Math.round(n || 0)))
    setDetails((d) => ({ ...d, guest_count: g }))
    setSel((prev) => Object.fromEntries(Object.entries(prev).map(([id, s]) => [id, s.followGuests ? { ...s, qty: g } : s])))
  }

  function toggle(s: Service) {
    setSel((prev) => {
      if (prev[s.id]) { const { [s.id]: _removed, ...rest } = prev; void _removed; return rest }
      const perPerson = s.pricing_unit === 'per_person'
      const defaultQty = perPerson ? details.guest_count
        : s.name.startsWith('Chairs') ? details.guest_count
        : s.name.includes('Round tables') ? Math.ceil(details.guest_count / 8)
        : s.pricing_unit === 'per_sqft' ? details.guest_count * 8
        : s.pricing_unit === 'per_hour' ? 4 : 1
      return { ...prev, [s.id]: { qty: defaultQty, followGuests: perPerson } }
    })
  }
  function setQty(id: string, qty: number) {
    const q = Math.max(1, Math.min(100000, Math.round(qty || 1)))
    setSel((prev) => ({ ...prev, [id]: { ...prev[id], qty: q, followGuests: false } }))
  }

  // ----- live totals (display only; the server recomputes from catalog prices) -----
  const lines = Object.entries(sel).map(([id, s]) => ({ service: byId.get(id)!, ...s })).filter((l) => l.service)
  const groups = (serviceCats ?? []).map((c) => {
    const ls = lines.filter((l) => l.service.category_id === c.id)
    return { cat: c, lines: ls, subtotal: ls.reduce((sum, l) => sum + l.qty * Number(l.service.unit_price), 0) }
  }).filter((g) => g.lines.length)
  const total = groups.reduce((s, g) => s + g.subtotal, 0)
  const budget = Number(details.budget) || 0
  const itemCount = lines.length + custom.length

  function validate() {
    const e: Record<string, string> = {}
    if (!details.event_category_id) e.event_category_id = 'Choose an event type'
    if (details.title.trim().length < 2) e.title = 'Give your event a name'
    if (!details.event_date) e.event_date = 'Pick a date'
    else if (details.event_date < todayPK()) e.event_date = 'Date must be today or later'
    if (details.venue_address.trim().length < 3) e.venue_address = 'Enter the venue or address'
    if (details.guest_count < 1) e.guest_count = 'At least 1 guest'
    if (itemCount === 0) e.items = 'Select at least one service or add a custom item'
    custom.forEach((c, i) => { if (c.title.trim().length < 2) e[`custom_${i}`] = 'Name this item' })
    setErrors(e)
    if (Object.keys(e).length) {
      toast.error(Object.values(e)[0])
      document.getElementById('event-details')?.scrollIntoView({ behavior: 'smooth' })
    }
    return Object.keys(e).length === 0
  }

  async function submit() {
    if (!validate()) return
    setSubmitting(true)
    try {
      const { data: u } = await supabase.auth.getUser()
      const customPayload = []
      for (const c of custom) {
        let path: string | null = null
        if (c.file) path = await uploadFile('customer-uploads', u.user!.id, c.file)
        customPayload.push({ title: c.title.trim(), quantity: c.quantity, description: c.description.trim() || null, reference_image_path: path })
      }
      const res = await rpc<{ id: string; order_code: string }>('submit_event_request', {
        p: {
          ...details, title: details.title.trim(), budget: details.budget || null,
          items: lines.map((l) => ({ service_id: l.service.id, quantity: l.qty, notes: l.notes ?? null })),
          custom: customPayload,
        },
      })
      qc.invalidateQueries({ queryKey: ['events'] })
      toast.success(t('Request {code} submitted', { code: res.order_code }), { description: t('Our team will share vendor quotations soon.') })
      navigate(`/app/orders/${res.id}?new=1`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (isLoading || !serviceCats) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /><Skeleton className="h-96" /></div>

  const tabServices = (services ?? []).filter((s) => catSlug.get(s.category_id) === tab)
  const cateringVisible = tab === 'catering'
    ? tabServices.filter((s) => details.meal_type === 'custom' || s.meal_types.includes(details.meal_type))
    : tabServices

  const summary = (
    <Card className="overflow-hidden">
      <div className="keep-dark border-b border-line bg-ink px-5 py-4 text-ivory">
        <p className="text-xs uppercase tracking-widest text-ivory/60">{t('Estimated total')}</p>
        <motion.p key={total} initial={{ opacity: 0.4, y: -3 }} animate={{ opacity: 1, y: 0 }} className="mt-1 text-3xl font-semibold tracking-tight">{formatPKR(total)}</motion.p>
        <p className="mt-1 text-xs text-ivory/60">{t('{n} guests', { n: details.guest_count })} · {t('{n} items', { n: itemCount })}{custom.length ? ` (${t('+{n} custom, priced later', { n: custom.length })})` : ''}</p>
        {budget > 0 && (
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface/15">
              <div className={cn('h-full rounded-full transition-all', total > budget ? 'bg-danger' : 'bg-gold')} style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
            </div>
            <p className={cn('mt-1.5 text-xs', total > budget ? 'text-red-300' : 'text-ivory/70')}>
              {total > budget ? t('{over} over your budget of {amount}', { over: formatPKR(total - budget), amount: formatPKR(budget) }) : t('{left} left of {amount}', { left: formatPKR(budget - total), amount: formatPKR(budget) })}
            </p>
          </div>
        )}
      </div>
      <div className="max-h-[46vh] overflow-y-auto px-5 py-3 scrollbar-thin">
        {groups.length === 0 && custom.length === 0 && <p className="py-6 text-center text-sm text-muted">{t('Selected services will appear here.')}</p>}
        {groups.map((g) => (
          <div key={g.cat.id} className="border-b border-line/70 py-3 last:border-0">
            <div className="mb-1.5 flex justify-between text-xs font-semibold uppercase tracking-wide text-muted"><span>{g.cat.name}</span><span>{formatPKR(g.subtotal)}</span></div>
            {g.lines.map((l) => (
              <div key={l.service.id} className="group flex items-start justify-between gap-2 py-1 text-[13px]">
                <div className="min-w-0">
                  <p className="truncate text-ink">{l.service.name}</p>
                  <p className="text-xs text-muted">{l.qty.toLocaleString()} × {formatPKR(l.service.unit_price)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <span className="font-medium">{formatPKR(l.qty * Number(l.service.unit_price))}</span>
                  <button onClick={() => toggle(l.service)} className="rounded p-0.5 text-muted opacity-60 hover:bg-cream hover:text-danger group-hover:opacity-100" aria-label={t('Remove')}><X className="size-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        ))}
        {custom.length > 0 && (
          <div className="py-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t('Custom requirements')}</p>
            {custom.map((c) => <p key={c.key} className="py-0.5 text-[13px]">{c.title || 'Untitled'} × {c.quantity} <span className="text-xs text-muted">{t('· priced by admin')}</span></p>)}
          </div>
        )}
      </div>
      <div className="space-y-3 border-t border-line p-5">
        <p className="rounded-lg bg-gold-light/30 px-3 py-2 text-xs leading-relaxed text-gold-dark">{t('This is an')} <b>{t('estimate')}</b> {t('from catalog prices. The')} <b>{t('final amount')}</b> {t('is confirmed by vendor quotation before you approve anything.')}</p>
        {errors.items && <p className="text-xs text-danger">{errors.items}</p>}
        <Button className="w-full" size="lg" onClick={submit} loading={submitting}>{t('Submit request')}</Button>
      </div>
    </Card>
  )

  return (
    <div>
      <PageHeader title={t('Plan your event')} subtitle={t('Choose your services and quantities — your estimate updates instantly.')}
        action={<Button variant="outline" onClick={() => navigate('/app/assistant')}><Wand2 />{t('Ask the AI planner')}</Button>} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {/* details */}
          <Card className="p-5" >
            <div id="event-details" className="scroll-mt-24" />
            <h2 className="mb-4 font-semibold">{t('1. Event details')}</h2>
            <div className="mb-4 flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {(eventCats ?? []).map((c) => (
                <button key={c.id} onClick={() => setDetails((d) => ({ ...d, event_category_id: c.id, title: d.title && !d.title.endsWith(' event') ? d.title : `${c.name} event` }))}
                  className={cn('flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
                    details.event_category_id === c.id ? 'border-ink bg-ink text-ivory' : 'border-line bg-surface text-ink-soft hover:border-gold')}>
                  {details.event_category_id === c.id && <Check className="size-3.5" />}{t(c.name)}
                </button>
              ))}
            </div>
            {errors.event_category_id && <p className="-mt-2 mb-3 text-xs text-danger">{errors.event_category_id}</p>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={t('Event name')} error={errors.title} className="sm:col-span-2 lg:col-span-1"><Input value={details.title} onChange={(e) => setDetails({ ...details, title: e.target.value })} placeholder={t('e.g. Ali & Sara’s Nikkah')} maxLength={140} /></Field>
              <Field label={t('Date')} error={errors.event_date}><Input type="date" min={todayPK()} value={details.event_date} onChange={(e) => setDetails({ ...details, event_date: e.target.value })} /></Field>
              <Field label={t('Time (optional)')}><Input type="time" value={details.event_time} onChange={(e) => setDetails({ ...details, event_time: e.target.value })} /></Field>
              <Field label={t('City')}><Select value={details.city} onChange={(e) => setDetails({ ...details, city: e.target.value })}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
              <Field label={t('Venue / address')} error={errors.venue_address} className="sm:col-span-2"><Input value={details.venue_address} onChange={(e) => setDetails({ ...details, venue_address: e.target.value })} placeholder={t('e.g. Home lawn, DHA Phase 5')} maxLength={300} /></Field>
              <Field label={t('Guests')} error={errors.guest_count}>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="outline" size="icon" onClick={() => setGuests(details.guest_count - 10)}><Minus /></Button>
                  <Input type="number" min={1} value={details.guest_count} onChange={(e) => setGuests(Number(e.target.value))} className="text-center" />
                  <Button type="button" variant="outline" size="icon" onClick={() => setGuests(details.guest_count + 10)}><Plus /></Button>
                </div>
              </Field>
              <Field label={t('Your budget (optional)')} hint={t('We’ll show how your estimate compares')}><Input type="number" min={0} value={details.budget} onChange={(e) => setDetails({ ...details, budget: e.target.value })} placeholder="₨" /></Field>
              <Field label={t('Special instructions')} className="sm:col-span-2"><Textarea value={details.special_instructions} onChange={(e) => setDetails({ ...details, special_instructions: e.target.value })} placeholder={t('Colour theme, timings, family requests…')} maxLength={3000} className="min-h-[42px]" /></Field>
            </div>
          </Card>

          {/* services */}
          <Card>
            <div className="border-b border-line px-5 pt-5">
              <h2 className="font-semibold">{t('2. Choose services')}</h2>
              <div className="mt-3 flex gap-1 overflow-x-auto scrollbar-thin">
                {[...(serviceCats ?? []).map((c) => ({ slug: c.slug, name: c.name })), { slug: 'custom', name: t('Custom items') }].map((c) => {
                  const count = c.slug === 'custom' ? custom.length : lines.filter((l) => catSlug.get(l.service.category_id) === c.slug).length
                  return (
                    <button key={c.slug} onClick={() => setTab(c.slug)} className={cn('relative shrink-0 px-3 pb-3 pt-1 text-sm transition-colors', tab === c.slug ? 'font-medium text-ink' : 'text-muted hover:text-ink')}>
                      {t(c.name)}{count > 0 && <span className="ms-1.5 rounded-full bg-gold px-1.5 text-[10px] font-semibold text-ink">{count}</span>}
                      {tab === c.slug && <motion.span layoutId="builder-tab" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gold" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="p-5">
              {tab === 'catering' && (
                <div className="mb-5">
                  <p className="mb-2 text-[13px] font-medium text-ink-soft">{t('Meal')}</p>
                  <div className="flex flex-wrap gap-2">
                    {MEAL_TYPES.map((m) => (
                      <button key={m.slug} onClick={() => setDetails({ ...details, meal_type: m.slug })}
                        className={cn('rounded-full border px-3 py-1 text-[13px]', details.meal_type === m.slug ? 'border-gold bg-gold-light/40 text-gold-dark' : 'border-line text-ink-soft hover:border-gold')}>{m.label}</button>
                    ))}
                  </div>
                  {details.meal_type === 'custom' && <p className="mt-2 text-xs text-muted">{t('All dishes are shown. Add anything not listed under “Custom items”.')}</p>}
                </div>
              )}

              {tab === 'custom' ? (
                <CustomItems custom={custom} setCustom={setCustom} errors={errors} />
              ) : tab === 'catering' ? (
                Object.entries(DISH_GROUPS).map(([g, label]) => {
                  const list = cateringVisible.filter((s) => (s.subcategory ?? 'package') === g)
                  if (!list.length) return null
                  return (
                    <div key={g} className="mb-6 last:mb-0">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
                      <div className="grid gap-3 sm:grid-cols-2">{list.map((s) => <ServiceRow key={s.id} s={s} sel={sel[s.id]} onToggle={() => toggle(s)} onQty={(q) => setQty(s.id, q)} />)}</div>
                    </div>
                  )
                })
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">{cateringVisible.map((s) => <ServiceRow key={s.id} s={s} sel={sel[s.id]} onToggle={() => toggle(s)} onQty={(q) => setQty(s.id, q)} />)}</div>
              )}
              {tab !== 'custom' && cateringVisible.length === 0 && <p className="py-8 text-center text-sm text-muted">{t('No services in this section yet.')}</p>}
            </div>
          </Card>
        </div>

        <div className="hidden lg:block"><div className="sticky top-24">{summary}</div></div>
      </div>

      {/* mobile summary bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3">
          <button onClick={() => setSummaryOpen(true)} className="flex-1 text-start">
            <p className="text-xs text-muted">{t('Estimated total')} · {t('{n} items', { n: itemCount })}</p>
            <p className="text-lg font-semibold">{formatPKR(total)}</p>
          </button>
          <Button onClick={submit} loading={submitting}>{t('Submit')}</Button>
        </div>
      </div>
      <AnimatePresence>
        {summaryOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-night/40 lg:hidden" onClick={() => setSummaryOpen(false)}>
            <motion.div initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} className="absolute inset-x-0 bottom-0 max-h-[90vh] overflow-y-auto p-3" onClick={(e) => e.stopPropagation()}>{summary}</motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="h-20 lg:hidden" />
    </div>
  )
}

function ServiceRow({ s, sel, onToggle, onQty }: { s: Service; sel?: Sel; onToggle: () => void; onQty: (q: number) => void }) {
  const selected = !!sel
  return (
    <div className={cn('flex gap-3 rounded-xl border p-2.5 transition-all', selected ? 'border-gold bg-gold-light/15 shadow-sm' : 'border-line bg-surface hover:border-sand', !s.is_available && 'opacity-55')}>
      <Img src={s.image_url} alt={s.name} className="size-20 shrink-0 rounded-lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium leading-snug">{s.name}</p>
          <button disabled={!s.is_available} onClick={onToggle}
            className={cn('flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors', selected ? 'border-gold bg-gold text-ink' : 'border-line text-ink-soft hover:border-gold hover:text-gold')}
            aria-label={selected ? t('Remove') : t('Add')}>{selected ? <Check className="size-4" /> : <Plus className="size-4" />}</button>
        </div>
        <p className="line-clamp-1 text-xs text-muted">{s.is_available ? s.description : t('Currently unavailable')}</p>
        <div className="mt-auto flex items-end justify-between gap-2 pt-1.5">
          <p className="text-[13px]"><span className="font-semibold">{formatPKR(s.unit_price)}</span> <span className="text-xs text-muted">{unitLabel[s.pricing_unit]}</span></p>
          {selected && (
            <div className="flex items-center gap-1">
              <button onClick={() => onQty(sel.qty - 1)} className="flex size-6 items-center justify-center rounded-md border border-line bg-surface hover:bg-cream"><Minus className="size-3" /></button>
              <input type="number" value={sel.qty} onChange={(e) => onQty(Number(e.target.value))} className="h-6 w-14 rounded-md border border-line text-center text-xs focus:border-gold focus:outline-none" />
              <button onClick={() => onQty(sel.qty + 1)} className="flex size-6 items-center justify-center rounded-md border border-line bg-surface hover:bg-cream"><Plus className="size-3" /></button>
              <span className="ms-0.5 text-[11px] text-muted">{unitShort[s.pricing_unit]}</span>
            </div>
          )}
        </div>
        {selected && <p className="mt-1 text-end text-xs text-gold-dark">{sel.qty.toLocaleString()} × {formatPKR(s.unit_price)} = <b>{formatPKR(sel.qty * Number(s.unit_price))}</b></p>}
      </div>
    </div>
  )
}

function CustomItems({ custom, setCustom, errors }: { custom: Custom[]; setCustom: (c: Custom[]) => void; errors: Record<string, string> }) {
  const update = (i: number, patch: Partial<Custom>) => setCustom(custom.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('Need something that isn’t listed? Describe it and our team will review and price it.')}</p>
      {custom.map((c, i) => (
        <div key={c.key} className="rounded-xl border border-line p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
            <Field label={t('Item')} error={errors[`custom_${i}`]}><Input value={c.title} onChange={(e) => update(i, { title: e.target.value })} placeholder={t('e.g. Customised flower arrangement')} maxLength={140} /></Field>
            <Field label={t('Quantity')}><Input type="number" min={1} value={c.quantity} onChange={(e) => update(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          </div>
          <Field label={t('Description')} className="mt-3"><Textarea value={c.description} onChange={(e) => update(i, { description: e.target.value })} placeholder={t('Colours, size, style…')} maxLength={1000} className="min-h-[60px]" /></Field>
          <div className="mt-3 flex items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gold-dark hover:underline">
              <ImagePlus className="size-4" />{c.file ? c.file.name : 'Attach reference image (optional)'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0]
                if (f && f.size > 5 * 1024 * 1024) return toast.error(t('Image must be under 5 MB'))
                update(i, { file: f ?? null })
              }} />
            </label>
            <Button variant="ghost" size="sm" onClick={() => setCustom(custom.filter((_, j) => j !== i))}><Trash2 />{t('Remove')}</Button>
          </div>
        </div>
      ))}
      <Button variant="outline" onClick={() => setCustom([...custom, { key: crypto.randomUUID(), title: '', quantity: 1, description: '' }])}><Sparkles />{t('Add custom item')}</Button>
    </div>
  )
}
