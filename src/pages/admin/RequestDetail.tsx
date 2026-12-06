import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, CalendarDays, Check, CheckCircle2, MapPin, MessageSquare, Pencil, Play, Send, Users, X } from 'lucide-react'
import { useOrder } from '@/lib/orders'
import { useApprovedVendors } from '@/lib/queries'
import { rpc, supabase } from '@/lib/supabase'
import { cn, CITIES, fmtDate, fmtDateTime, formatPKR, methodLabel, split } from '@/lib/utils'
import type { CustomRequirement, EventStatus } from '@/lib/types'
import { useUnreadMessages } from '@/components/layout/DashboardLayout'
import { PaymentBadge, StatusBadge } from '@/components/brand'
import { CustomReqList, Info, ItemsTable, OrderTimeline, ProofButton, QuoteDetails, paymentStatusBadge } from '@/components/order'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, CardHeader, EmptyState, PageLoader } from '@/components/ui/misc'
import { PaymentDialog } from '../customer/OrderDetail'
import { t } from '@/lib/i18n'

const assignTone = { invited: 'info', accepted: 'success', declined: 'danger', quoted: 'gold', selected: 'success', not_selected: 'neutral' } as const

export default function RequestDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data, isLoading } = useOrder(id)
  const { data: vendors = [] } = useApprovedVendors()
  const { data: convs = [] } = useUnreadMessages()
  const { data: customer } = useQuery({
    queryKey: ['profile', data?.event.customer_id],
    enabled: !!data,
    queryFn: async () => (await supabase.from('profiles').select('*').eq('id', data!.event.customer_id).maybeSingle()).data,
  })
  const { data: payout } = useQuery({
    queryKey: ['payout', id],
    enabled: !!data?.event.final_amount,
    queryFn: async () => (await supabase.from('vendor_payouts').select('*').eq('event_id', id!).maybeSingle()).data,
  })
  const [assignOpen, setAssignOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [statusAction, setStatusAction] = useState<null | { status: EventStatus; title: string; tone: 'primary' | 'danger' | 'success' }>(null)
  const [pricing, setPricing] = useState<CustomRequirement | null>(null)
  const [selectQuote, setSelectQuote] = useState<string | null>(null)

  if (isLoading) return <PageLoader />
  if (!data) return <EmptyState title={t('Request not found')} />
  const { event: e, items, custom, quotes, assignments, payments } = data
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event', id] }); qc.invalidateQueries({ queryKey: ['payout', id] }); qc.invalidateQueries({ queryKey: ['events'] }) }
  const closed = ['completed', 'cancelled', 'rejected'].includes(e.status)
  const quoting = ['submitted', 'under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval'].includes(e.status)
  const verified = payments.filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount), 0)
  const pendingPay = payments.filter((p) => p.status === 'pending_verification').reduce((s, p) => s + Number(p.amount), 0)
  const orderConvs = convs.filter((c) => c.event_id === e.id)

  async function messageCustomer() {
    try {
      const existing = orderConvs.find((c) => c.members?.some((m) => m.id === e.customer_id) && !c.members?.some((m) => m.role === 'vendor'))
      const cid = existing?.id ?? await rpc<string>('start_conversation', { p_other: e.customer_id, p_event: e.id, p_subject: `Order ${e.order_code}` })
      navigate(`/messages?c=${cid}`)
    } catch (err) { toast.error((err as Error).message) }
  }

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/admin/requests')} className="flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />{t('All requests')}</button>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-gold-dark">{e.order_code} · {t('created')} {fmtDateTime(e.created_at)}</p>
          <h1 className="font-display text-3xl font-semibold">{e.title}</h1>
          <p className="mt-1 text-sm text-muted">{customer?.full_name ?? '—'} · {customer?.phone ?? ''} · {customer?.email ?? ''}</p>
          <div className="mt-2 flex flex-wrap gap-2"><StatusBadge status={e.status} admin />{e.final_amount && <PaymentBadge status={e.payment_status} />}{e.event_categories && <Badge>{e.event_categories.name}</Badge>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={messageCustomer}><MessageSquare />{t('Message customer')}</Button>
          {!closed && <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil />{t('Edit details')}</Button>}
          {e.status === 'submitted' && <Button variant="outline" onClick={() => setStatusAction({ status: 'under_review', title: t('Mark as under review?'), tone: 'primary' })}>{t('Mark under review')}</Button>}
          {quoting && <Button onClick={() => setAssignOpen(true)}><Send />{t('Send to vendors')}</Button>}
          {e.status === 'confirmed' && <Button variant="success" onClick={() => setStatusAction({ status: 'in_progress', title: t('Mark event as in progress?'), tone: 'success' })}><Play />{t('Start')}</Button>}
          {['confirmed', 'in_progress'].includes(e.status) && <Button variant="success" onClick={() => setStatusAction({ status: 'completed', title: t('Mark event as completed?'), tone: 'success' })}><CheckCircle2 />{t('Complete')}</Button>}
          {quoting && <Button variant="ghost" className="text-danger" onClick={() => setStatusAction({ status: 'rejected', title: t('Reject this request?'), tone: 'danger' })}>{t('Reject')}</Button>}
          {!closed && <Button variant="ghost" className="text-danger" onClick={() => setStatusAction({ status: 'cancelled', title: t('Cancel this order?'), tone: 'danger' })}><X />{t('Cancel')}</Button>}
        </div>
      </div>

      <Card className="p-5"><OrderTimeline status={e.status} event={e} role="admin" />{e.cancel_reason && <p className="mt-3 text-sm text-danger">Reason: {e.cancel_reason}</p>}</Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {/* quotations */}
          <Card>
            <CardHeader title={t('Vendor quotations')} subtitle={quotes.length ? t('{n} received · compare and select one to send to the customer', { n: quotes.length }) : t('No quotations yet')} />
            {quotes.length === 0 ? <p className="p-5 text-sm text-muted">{t('Send the request to vendors to collect quotations.')}</p> : (
              <div className="grid gap-4 p-5 md:grid-cols-2">
                {quotes.map((q) => {
                  const diff = Number(q.total_amount) - Number(e.estimated_total)
                  const isSel = e.selected_quote_id === q.id
                  return (
                    <div key={q.id} className={cn('flex flex-col rounded-xl border p-4', isSel ? 'border-gold bg-gold-light/15' : 'border-line')}>
                      <div className="flex items-start justify-between gap-2">
                        <div><p className="font-semibold">{q.vendors?.business_name}</p><p className="text-xs text-muted">v{q.version} · {t('updated')} {fmtDateTime(q.updated_at)}</p></div>
                        <Badge tone={q.status === 'approved' ? 'success' : q.status === 'selected' ? 'gold' : q.status === 'rejected' ? 'danger' : 'neutral'}>{q.status}</Badge>
                      </div>
                      <p className="mt-3 text-2xl font-semibold">{formatPKR(q.total_amount)}</p>
                      <p className={cn('text-xs', diff > 0 ? 'text-danger' : 'text-success')}>{diff > 0 ? '+' : ''}{formatPKR(diff)} {t('vs estimate')} · {q.is_available ? t('Available') : t('Not available')}</p>
                      <div className="my-3 border-t border-line" />
                      <QuoteDetails q={q} />
                      {quoting && q.status === 'submitted' && q.is_available && (
                        <Button className="mt-4" size="sm" onClick={() => setSelectQuote(q.id)}><Check />{t('Select & send to customer')}</Button>
                      )}
                      {isSel && e.status === 'awaiting_customer_approval' && <p className="mt-4 text-center text-xs text-gold-dark">{t('Waiting for the customer to approve')}</p>}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title={t('Requested services')} subtitle={t('Unit prices are locked from the catalog at submission time')} />
            {items.length ? <ItemsTable items={items} total={Number(e.estimated_total)} /> : <p className="p-5 text-sm text-muted">{t('No catalog services.')}</p>}
            {custom.length > 0 && (
              <div className="border-t border-line px-5">
                <p className="pt-4 text-sm font-medium">{t('Custom requirements')}</p>
                <CustomReqList reqs={custom} renderAction={(r) => !closed && <Button size="sm" variant="outline" onClick={() => setPricing(r)}>{r.status === 'pending' ? t('Review') : t('Edit')}</Button>} />
              </div>
            )}
          </Card>

          {e.final_amount && (
            <Card>
              <CardHeader title={t('Payments')} subtitle={t('Manual verification — a payment counts only once verified')}
                action={['confirmed', 'in_progress', 'completed'].includes(e.status) && Number(e.final_amount) - verified - pendingPay > 0 ? <Button size="sm" variant="outline" onClick={() => setPayOpen(true)}>{t('Record payment')}</Button> : undefined} />
              {payments.length === 0 ? <p className="p-5 text-sm text-muted">{t('No payments recorded.')}</p> : (
                <div className="divide-y divide-line">
                  {payments.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div><p className="font-medium">{formatPKR(p.amount)} · {methodLabel[p.method]}{p.is_demo && <span className="ms-1 text-xs text-gold-dark">{t('(demo)')}</span>}</p>
                        <p className="text-xs text-muted">{fmtDateTime(p.paid_at)}{p.reference ? ` · Ref ${p.reference}` : ''}{p.notes ? ` · ${p.notes}` : ''}</p></div>
                      <div className="flex items-center gap-2">
                        {paymentStatusBadge(p)}
                        {p.proof_path && <ProofButton path={p.proof_path} />}
                        {p.status === 'pending_verification' && <>
                          <Button size="sm" variant="success" onClick={async () => { try { await rpc('admin_review_payment', { p_payment: p.id, p_action: 'verify' }); toast.success(t('Payment verified')); refresh() } catch (err) { toast.error((err as Error).message) } }}>{t('Verify')}</Button>
                          <Button size="sm" variant="ghost" className="text-danger" onClick={async () => { try { await rpc('admin_review_payment', { p_payment: p.id, p_action: 'reject' }); toast.success(t('Payment rejected')); refresh() } catch (err) { toast.error((err as Error).message) } }}>{t('Reject')}</Button>
                        </>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <dl className="space-y-3 text-sm">
              <div className="flex gap-3"><CalendarDays className="size-4 text-gold" /><Info label={t('Date')} value={`${fmtDate(e.event_date)}${e.event_time ? ` · ${e.event_time}` : ''}`} /></div>
              <div className="flex gap-3"><MapPin className="size-4 text-gold" /><Info label={t('Venue')} value={`${e.venue_address}, ${e.city}`} /></div>
              <div className="flex gap-3"><Users className="size-4 text-gold" /><Info label={t('Guests')} value={e.guest_count} /></div>
              {e.meal_type && <Info label={t('Meal')} value={e.meal_type.replace('_', ' ')} />}
              {e.budget && <Info label={t('Customer budget')} value={formatPKR(e.budget)} />}
              {e.special_instructions && <Info label={t('Special instructions')} value={e.special_instructions} />}
            </dl>
          </Card>

          {e.final_amount && (
            <Card className="p-5">
              <p className="mb-3 text-sm font-semibold">{t('Financial breakdown')}</p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-muted"><span>{t('Customer estimate')}</span><span>{formatPKR(e.estimated_total)}</span></div>
                <div className="flex justify-between font-semibold"><span>{t('Confirmed order value')}</span><span>{formatPKR(e.final_amount)}</span></div>
                <div className="flex justify-between text-gold-dark"><span>{t('INTEZAAM commission (10%)')}</span><span>{formatPKR(split(Number(e.final_amount)).commission)}</span></div>
                <div className="flex justify-between"><span>{t('Vendor share (90%)')}</span><span>{formatPKR(split(Number(e.final_amount)).vendor)}</span></div>
                <div className="flex justify-between border-t border-line pt-2"><span>{t('Verified received')}</span><span>{formatPKR(verified)}</span></div>
                <div className="flex justify-between"><span>{t('Outstanding')}</span><span>{formatPKR(Math.max(0, Number(e.final_amount) - verified))}</span></div>
                {payout && <div className="flex items-center justify-between"><span>{t('Vendor payout')}</span><Badge tone={payout.status === 'paid' ? 'success' : payout.status === 'ready' ? 'gold' : payout.status === 'void' ? 'danger' : 'neutral'}>{payout.status}</Badge></div>}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title={t('Assigned vendors')} action={quoting ? <Button size="sm" variant="outline" onClick={() => setAssignOpen(true)}>{t('Add')}</Button> : undefined} />
            {assignments.length === 0 ? <p className="p-5 text-sm text-muted">{t('Not sent to any vendor yet.')}</p> : (
              <div className="divide-y divide-line">
                {assignments.map((a) => (
                  <div key={a.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{a.vendors?.business_name}</p>
                      <Badge tone={assignTone[a.status]}>{a.status.replace('_', ' ')}</Badge>
                    </div>
                    {a.vendor_response && <p className="mt-1 text-xs text-muted">“{a.vendor_response}”</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {orderConvs.length > 0 && (
            <Card className="p-5">
              <p className="mb-2 text-sm font-semibold">{t('Conversations')}</p>
              {orderConvs.map((c) => (
                <Link key={c.id} to={`/messages?c=${c.id}`} className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-cream">
                  <span className="truncate">{c.subject}</span>{Number(c.unread) > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] text-ink">{c.unread}</span>}
                </Link>
              ))}
            </Card>
          )}
        </div>
      </div>

      <AssignDialog open={assignOpen} onOpenChange={setAssignOpen} eventId={e.id} vendors={vendors} assigned={assignments.map((a) => a.vendor_id)} onDone={refresh} />
      <EditDialog open={editOpen} onOpenChange={setEditOpen} event={e} onDone={refresh} />
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} eventId={e.id} max={Math.max(0, Number(e.final_amount ?? 0) - verified - pendingPay)} onDone={refresh} admin />
      {pricing && <PriceDialog req={pricing} onClose={() => setPricing(null)} onDone={refresh} />}
      <ConfirmDialog open={!!statusAction} onOpenChange={(o) => !o && setStatusAction(null)} title={statusAction?.title ?? ''} tone={statusAction?.tone} withNote
        notePlaceholder="Note for the customer (optional)" confirmLabel="Confirm"
        description={statusAction?.status === 'cancelled' && e.final_amount ? 'Cancelling voids the commission and any unpaid vendor payout. Refunds are recorded separately from Finance.' : undefined}
        onConfirm={async (note) => { try { await rpc('admin_update_event_status', { p_event: e.id, p_status: statusAction!.status, p_note: note || null }); toast.success(t('Status updated')); refresh() } catch (err) { toast.error((err as Error).message) } }} />
      <ConfirmDialog open={!!selectQuote} onOpenChange={(o) => !o && setSelectQuote(null)} title={t('Send this quotation to the customer?')} confirmLabel="Send for approval"
        description={t('The customer will be asked to approve this amount. Once approved the booking is confirmed and the 10% commission is recorded.')}
        onConfirm={async () => { try { await rpc('admin_select_quote', { p_quote: selectQuote }); toast.success(t('Quotation sent to the customer')); refresh() } catch (err) { toast.error((err as Error).message) } }} />
    </div>
  )
}


function AssignDialog({ open, onOpenChange, eventId, vendors, assigned, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; eventId: string; vendors: { id: string; business_name: string; specialties: string[]; is_available: boolean; user_id: string | null }[]; assigned: string[]; onDone: () => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const [message, setMessage] = useState('Please share your availability and quotation for this event.')
  const [busy, setBusy] = useState(false)
  const options = vendors.filter((v) => !assigned.includes(v.id))
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('Send request to vendors')} description={t('Selected vendors are notified and can submit quotations.')}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button><Button loading={busy} disabled={!picked.length} onClick={async () => {
        setBusy(true)
        try { const n = await rpc<number>('admin_assign_vendors', { p_event: eventId, p_vendor_ids: picked, p_message: message || null }); toast.success(t('Sent to {n} vendors', { n })); setPicked([]); onOpenChange(false); onDone() }
        catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
      }}>{picked.length ? t('Send to {n} vendors', { n: picked.length }) : t('Send to vendors')}</Button></>}>
      {options.length === 0 ? <p className="text-sm text-muted">{t('All approved vendors already have this request.')}</p> : (
        <div className="space-y-2">
          <div className="flex justify-end"><button className="text-xs text-gold-dark hover:underline" onClick={() => setPicked(options.map((v) => v.id))}>{t('Select all')}</button></div>
          {options.map((v) => (
            <div key={v.id} className="rounded-lg border border-line p-3">
              <Checkbox checked={picked.includes(v.id)} onChange={(c) => setPicked(c ? [...picked, v.id] : picked.filter((x) => x !== v.id))}
                label={<span><span className="font-medium text-ink">{v.business_name}</span> <span className="text-xs text-muted">· {v.specialties.join(', ')}{!v.is_available ? ' · marked unavailable' : ''}{!v.user_id ? ' · no login linked' : ''}</span></span>} />
            </div>
          ))}
        </div>
      )}
      <Field label={t('Message to vendors')} className="mt-4"><Textarea value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-[70px]" /></Field>
    </Dialog>
  )
}

function EditDialog({ open, onOpenChange, event, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; event: import('@/lib/types').EventRow; onDone: () => void }) {
  const [f, setF] = useState({ title: event.title, event_date: event.event_date, event_time: event.event_time ?? '', city: event.city, venue_address: event.venue_address, guest_count: event.guest_count, special_instructions: event.special_instructions ?? '' })
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('Edit order details')} size="lg"
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button><Button loading={busy} onClick={async () => {
        if (f.title.trim().length < 2 || f.venue_address.trim().length < 3 || f.guest_count < 1) return toast.error(t('Please complete all required fields'))
        setBusy(true)
        const { error } = await supabase.from('events').update({ ...f, event_time: f.event_time || null, special_instructions: f.special_instructions || null }).eq('id', event.id)
        setBusy(false)
        if (error) return toast.error(error.message)
        toast.success(t('Order updated')); onOpenChange(false); onDone()
      }}>{t('Save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Title')} className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t('Date')}><Input type="date" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></Field>
        <Field label={t('Time')}><Input type="time" value={f.event_time} onChange={(e) => setF({ ...f, event_time: e.target.value })} /></Field>
        <Field label={t('City')}><Select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{[...new Set([f.city, ...CITIES])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label={t('Guests')}><Input type="number" min={1} value={f.guest_count} onChange={(e) => setF({ ...f, guest_count: Number(e.target.value) })} /></Field>
        <Field label={t('Venue')} className="sm:col-span-2"><Input value={f.venue_address} onChange={(e) => setF({ ...f, venue_address: e.target.value })} /></Field>
        <Field label={t('Instructions')} className="sm:col-span-2"><Textarea value={f.special_instructions} onChange={(e) => setF({ ...f, special_instructions: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}

function PriceDialog({ req, onClose, onDone }: { req: CustomRequirement; onClose: () => void; onDone: () => void }) {
  const [price, setPrice] = useState(req.admin_unit_price ? String(req.admin_unit_price) : '')
  const [note, setNote] = useState(req.admin_note ?? '')
  const [busy, setBusy] = useState(false)
  async function save(status: 'priced' | 'rejected') {
    if (status === 'priced' && !(Number(price) >= 0 && price !== '')) return toast.error(t('Enter a unit price'))
    setBusy(true)
    const { error } = await supabase.from('custom_requirements').update({ status, admin_unit_price: status === 'priced' ? Number(price) : null, admin_note: note || null }).eq('id', req.id)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(status === 'priced' ? t('Price saved — the estimate was updated') : t('Marked as not available')); onClose(); onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Custom item: ${req.title}`} size="sm"
      footer={<><Button variant="ghost" className="text-danger" onClick={() => save('rejected')} loading={busy}>{t('Not available')}</Button><Button onClick={() => save('priced')} loading={busy}>{t('Approve with price')}</Button></>}>
      <p className="mb-3 text-sm text-muted">{t('Quantity')} {Number(req.quantity)}. {req.description}</p>
      <Field label={t('Unit price (₨)')} hint={price ? `Line total ${formatPKR(Number(price) * Number(req.quantity))}` : undefined}><Input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label={t('Note to customer')} className="mt-3"><Textarea value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[60px]" /></Field>
    </Dialog>
  )
}
