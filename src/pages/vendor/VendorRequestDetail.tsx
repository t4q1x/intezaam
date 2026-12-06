import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Check, MessageSquare, Plus, Trash2, X } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useOrder } from '@/lib/orders'
import { rpc } from '@/lib/supabase'
import { cn, fmtDate, formatPKR, split, unitShort } from '@/lib/utils'
import type { ConversationSummary, Quote } from '@/lib/types'
import { CustomReqList, Info, QuoteDetails } from '@/components/order'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { Field, Input, Textarea } from '@/components/ui/form'
import { Badge, Card, CardHeader, EmptyState, PageLoader } from '@/components/ui/misc'
import { assignmentLabel } from './VendorRequests'
import { t } from '@/lib/i18n'

interface Line { description: string; quantity: string; unit_price: string; event_item_id?: string | null; custom_requirement_id?: string | null; ref?: number | null }
const MARKUP = 0.1
const capOf = (ref: number) => Math.round(ref * (1 + MARKUP) * 100) / 100

export default function VendorRequestDetail() {
  const { id } = useParams()
  const { vendor } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data, isLoading } = useOrder(id)
  const { data: customerName } = useQuery({
    queryKey: ['event-customer', id], enabled: !!id,
    queryFn: () => rpc<string>('event_customer_name', { p_event: id }),
  })
  const { data: convs = [] } = useQuery({
    queryKey: ['conversations-for-event', id], enabled: !!id,
    queryFn: async () => ((await rpc<ConversationSummary[]>('my_conversations')) ?? []).filter((c) => c.event_id === id),
  })
  const [decline, setDecline] = useState(false)
  const [editing, setEditing] = useState(false)
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event', id] }); qc.invalidateQueries({ queryKey: ['vendor-assignments'] }) }

  if (isLoading) return <PageLoader />
  if (!data || !vendor) return <Card><EmptyState title={t('Request not found')} text={t('It may have been withdrawn, or it was not shared with you.')} action={<Button asChild variant="outline"><Link to="/vendor/requests">{t('Back to requests')}</Link></Button>} /></Card>
  const { event: e, items, custom } = data
  const assignment = data.assignments.find((a) => a.vendor_id === vendor.id)
  const quote = data.quotes.find((q) => q.vendor_id === vendor.id)
  const quotingOpen = ['under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval'].includes(e.status)
  const canQuote = !!assignment && ['invited', 'accepted', 'quoted'].includes(assignment.status) && quotingOpen && !(quote && ['selected', 'approved'].includes(quote.status))
  const [tone, label] = assignment ? assignmentLabel[assignment.status] : (['neutral', 'Not assigned'] as const)

  async function accept() {
    try { await rpc('vendor_respond_assignment', { p_assignment: assignment!.id, p_accept: true, p_response: null }); toast.success(t('Accepted — now send your quotation')); refresh(); setEditing(true) }
    catch (err) { toast.error((err as Error).message) }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/vendor/requests" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />{t('All requests')}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{e.order_code} · {e.event_categories?.name}</p>
            <h1 className="font-display text-3xl font-semibold">{e.title}</h1>
          </div>
          <Badge tone={tone}>{label}</Badge>
        </div>
      </div>

      {assignment?.status === 'invited' && (
        <Card className="flex flex-col gap-3 border-gold/50 bg-gold-light/20 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">{t('INTEZAAM would like your quotation for this event')}</p>
            {assignment.admin_message && <p className="mt-0.5 text-sm text-ink-soft">“{assignment.admin_message}”</p>}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setDecline(true)}><X />{t('Decline')}</Button>
            <Button onClick={accept}><Check />{t('Accept & quote')}</Button>
          </div>
        </Card>
      )}
      {assignment?.status === 'selected' && (
        <Card className="border-success/30 bg-success/5 p-5">
          <p className="font-medium text-success">{t('You’re booked for this event')}</p>
          <p className="mt-1 text-sm text-ink-soft">Booking value {formatPKR(quote?.total_amount)} · your 90% share {formatPKR(split(Number(quote?.total_amount ?? 0)).vendor)}. Payouts are released after the customer’s payment is verified.</p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t('Event details')} />
            <dl className="grid gap-4 p-5 sm:grid-cols-2">
              <Info label={t('Customer')} value={customerName || '—'} />
              <Info label={t('Date & time')} value={`${fmtDate(e.event_date)}${e.event_time ? ` · ${e.event_time.slice(0, 5)}` : ''}`} />
              <Info label={t('Guests')} value={e.guest_count} />
              <Info label={t('Location')} value={`${e.venue_address}, ${e.city}`} />
              {e.meal_type && <Info label={t('Meal')} value={e.meal_type.replace('_', ' ')} />}
              {e.special_instructions && <div className="sm:col-span-2"><Info label={t('Special instructions')} value={e.special_instructions} /></div>}
            </dl>
          </Card>
          <Card>
            <CardHeader title={t('Requested services')} subtitle={t('Quantities chosen by the customer')} />
            {items.length === 0 ? <p className="p-5 text-sm text-muted">{t('No catalog items.')}</p> : (
              <div className="divide-y divide-line">
                {items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-3 px-5 py-3 text-sm">
                    <div><p className="font-medium">{it.service_name}</p>{it.notes && <p className="text-xs text-muted">{it.notes}</p>}</div>
                    <p className="whitespace-nowrap text-ink-soft">{Number(it.quantity)} {unitShort[it.pricing_unit]}</p>
                  </div>
                ))}
              </div>
            )}
            {custom.length > 0 && <div className="border-t border-line px-5"><p className="pt-4 text-xs font-medium uppercase tracking-wide text-muted">{t('Custom requirements')}</p><CustomReqList reqs={custom} /></div>}
          </Card>
        </div>

        <div className="space-y-6">
          {canQuote && (editing || !quote) && assignment!.status !== 'invited' ? (
            <QuoteForm eventId={e.id} existing={quote} defaults={[...items.map((it) => ({ description: it.service_name, quantity: String(Number(it.quantity)), unit_price: String(Number(it.unit_price)), event_item_id: it.id, ref: Number(it.unit_price) })),
              ...custom.filter((c) => c.status !== 'rejected').map((c) => ({ description: c.title, quantity: String(Number(c.quantity)), unit_price: c.admin_unit_price != null ? String(Number(c.admin_unit_price)) : '', custom_requirement_id: c.id, ref: c.admin_unit_price != null ? Number(c.admin_unit_price) : null }))]}
              onDone={() => { setEditing(false); refresh() }} onCancel={quote ? () => setEditing(false) : undefined} />
          ) : quote ? (
            <Card>
              <CardHeader title={t('Your quotation')} subtitle={`Version ${quote.version} · ${quote.status}`} action={canQuote && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t('Revise')}</Button>} />
              <div className="p-5">
                <p className="mb-3 text-2xl font-semibold">{formatPKR(quote.total_amount)}</p>
                {!quote.is_available && <Badge tone="danger" className="mb-3">{t('Marked unavailable')}</Badge>}
                <QuoteDetails q={quote} />
              </div>
            </Card>
          ) : assignment?.status !== 'invited' && (
            <Card className="p-5 text-sm text-muted">{quotingOpen ? t('This request is closed for quotations.') : t('Quotations are closed for this order.')}</Card>
          )}
          <Card className="p-5">
            <p className="text-sm font-medium">{t('Questions about this event?')}</p>
            <p className="mt-1 text-xs text-muted">{t('Talk to the INTEZAAM team — they coordinate with the customer.')}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={async () => {
              try { navigate(`/messages?c=${convs[0]?.id ?? await rpc<string>('start_conversation', { p_event: e.id, p_subject: `Order ${e.order_code}` })}`) }
              catch (err) { toast.error((err as Error).message) }
            }}><MessageSquare />{t('Open conversation')}</Button>
          </Card>
        </div>
      </div>

      <ConfirmDialog open={decline} onOpenChange={setDecline} title={t('Decline this request?')} tone="danger" confirmLabel="Decline" withNote notePlaceholder="Reason (e.g. already booked that day)"
        onConfirm={async (note) => {
          try { await rpc('vendor_respond_assignment', { p_assignment: assignment!.id, p_accept: false, p_response: note || null }); toast.success(t('Request declined')); refresh() }
          catch (err) { toast.error((err as Error).message) }
        }} />
    </div>
  )
}

function QuoteForm({ eventId, existing, defaults, onDone, onCancel }: { eventId: string; existing?: Quote; defaults: Line[]; onDone: () => void; onCancel?: () => void }) {
  const [lines, setLines] = useState<Line[]>([])
  const [f, setF] = useState({ is_available: true, completion_time: '', included_services: '', excluded_services: '', additional_requirements: '', notes: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (existing) {
      setLines((existing.quote_items ?? []).map((q) => ({ description: q.description, quantity: String(Number(q.quantity)), unit_price: String(Number(q.unit_price)), event_item_id: q.event_item_id, custom_requirement_id: q.custom_requirement_id, ref: q.reference_price != null ? Number(q.reference_price) : (defaults.find((d) => (q.event_item_id && d.event_item_id === q.event_item_id) || (q.custom_requirement_id && d.custom_requirement_id === q.custom_requirement_id))?.ref ?? null) })))
      setF({ is_available: existing.is_available, completion_time: existing.completion_time ?? '', included_services: existing.included_services ?? '', excluded_services: existing.excluded_services ?? '', additional_requirements: existing.additional_requirements ?? '', notes: existing.notes ?? '' })
    } else setLines(defaults.length ? defaults : [{ description: '', quantity: '1', unit_price: '' }])
  }, [existing]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0), [lines])
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  async function submit() {
    const clean = lines.filter((l) => l.description.trim())
    if (clean.length === 0) return toast.error(t('Add at least one line item'))
    if (clean.some((l) => !(Number(l.quantity) > 0) || !(Number(l.unit_price) >= 0) || l.unit_price === '')) return toast.error(t('Every line needs a quantity and a price'))
    const over = clean.find((l) => l.ref != null && Number(l.unit_price) > capOf(l.ref))
    if (over) return toast.error(t('{item} can be quoted at most {amount} per unit', { item: over.description, amount: formatPKR(capOf(over.ref!)) }))
    if (total <= 0) return toast.error(t('The quotation total must be greater than zero'))
    setBusy(true)
    try {
      await rpc('vendor_submit_quote', {
        p_event: eventId,
        p: { ...f, items: clean.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), unit_price: Number(l.unit_price), event_item_id: l.event_item_id ?? null, custom_requirement_id: l.custom_requirement_id ?? null })) },
      })
      toast.success(existing ? t('Quotation revised') : t('Quotation sent to INTEZAAM')); onDone()
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card>
      <CardHeader title={existing ? t('Revise quotation') : t('Send your quotation')} subtitle={t('Prices in PKR. Requested items can be quoted up to 10% above the INTEZAAM price, or lower. INTEZAAM keeps a 10% commission.')} />
      <div className="space-y-4 p-5">
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="rounded-lg border border-line p-2.5">
              <div className="flex gap-2">
                <Input value={l.description} onChange={(e) => set(i, { description: e.target.value })} placeholder={t('Item')} className="h-9" />
                <Button size="icon" variant="ghost" className="shrink-0 text-muted" aria-label={t('Remove line')} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
              <div className="mt-2 grid grid-cols-[80px_1fr_auto] items-center gap-2">
                <Input type="number" min={0} value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} className="h-9" aria-label={t('Quantity')} />
                <Input type="number" min={0} max={l.ref != null ? capOf(l.ref) : undefined} value={l.unit_price} onChange={(e) => set(i, { unit_price: e.target.value })} placeholder={t('Unit price ₨')} aria-label={t('Unit price')}
                  className={cn('h-9', l.ref != null && Number(l.unit_price) > capOf(l.ref) && 'border-danger focus:border-danger focus:ring-danger/20')} />
                <span className="w-24 text-end text-sm font-medium">{formatPKR((Number(l.quantity) || 0) * (Number(l.unit_price) || 0))}</span>
              </div>
              {l.ref != null ? (
                <PriceMeter ref_={l.ref} value={Number(l.unit_price) || 0} />
              ) : (l.event_item_id || l.custom_requirement_id) ? <p className="mt-1.5 text-[11px] text-muted">{t('Custom item: INTEZAAM hasn’t priced it yet, so there’s no cap.')}</p>
                : <p className="mt-1.5 text-[11px] text-muted">{t('Extra line, not in the customer’s request. INTEZAAM will review it.')}</p>}
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setLines([...lines, { description: '', quantity: '1', unit_price: '' }])}><Plus />{t('Add line')}</Button>
        </div>
        <div className="rounded-lg bg-cream/70 p-3 text-sm">
          <div className="flex justify-between font-semibold"><span>{t('Total')}</span><span>{formatPKR(total)}</span></div>
          <div className="mt-1 flex justify-between text-xs text-muted"><span>{t('INTEZAAM commission (10%)')}</span><span>{formatPKR(split(total).commission)}</span></div>
          <div className="flex justify-between text-xs text-muted"><span>{t('Your share (90%)')}</span><span>{formatPKR(split(total).vendor)}</span></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_available} onChange={(e) => setF({ ...f, is_available: e.target.checked })} className="accent-gold" />{t('I’m available on the event date')}</label>
        <Field label={t('Setup / completion time')}><Input value={f.completion_time} onChange={(e) => setF({ ...f, completion_time: e.target.value })} placeholder={t('e.g. Setup 4 hours before the event')} /></Field>
        <Field label={t('Included')}><Textarea value={f.included_services} onChange={(e) => setF({ ...f, included_services: e.target.value })} className="min-h-[60px]" /></Field>
        <Field label={t('Not included')}><Textarea value={f.excluded_services} onChange={(e) => setF({ ...f, excluded_services: e.target.value })} className="min-h-[60px]" /></Field>
        <Field label={t('Requirements from the venue / customer')}><Textarea value={f.additional_requirements} onChange={(e) => setF({ ...f, additional_requirements: e.target.value })} className="min-h-[60px]" /></Field>
        <Field label={t('Notes')}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-[60px]" /></Field>
        <div className="flex gap-2">
          {onCancel && <Button variant="outline" onClick={onCancel}>{t('Cancel')}</Button>}
          <Button className="flex-1" onClick={submit} loading={busy}>{existing ? t('Submit revision') : t('Submit quotation')}</Button>
        </div>
      </div>
    </Card>
  )
}

/** Shows where a quoted price sits against the INTEZAAM price and the +10% red line. */
function PriceMeter({ ref_, value }: { ref_: number; value: number }) {
  const cap = capOf(ref_)
  const over = value > cap
  const diff = ref_ > 0 ? ((value - ref_) / ref_) * 100 : 0
  const pos = Math.min(100, Math.max(0, (value / (cap * 1.05)) * 100))
  return (
    <div className="mt-2">
      <div className="relative h-1.5 rounded-full bg-line/60">
        <div className="absolute inset-y-0 start-0 rounded-full bg-success/40" style={{ width: `${(ref_ / (cap * 1.05)) * 100}%` }} />
        <div className="absolute inset-y-[-3px] w-0.5 bg-danger" style={{ left: `${(cap / (cap * 1.05)) * 100}%` }} title={t('Red line: +10%')} />
        <div className={cn('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow', over ? 'bg-danger' : 'bg-gold')} style={{ left: `${pos}%` }} />
      </div>
      <p className={cn('mt-1.5 flex justify-between text-[11px]', over ? 'text-danger' : 'text-muted')}>
        <span>INTEZAAM price {formatPKR(ref_)} · max {formatPKR(cap)}</span>
        <span className="font-medium">{value ? `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%` : ''}{over ? ' · over the limit' : ''}</span>
      </p>
    </div>
  )
}
