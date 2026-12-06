import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { motion } from 'framer-motion'
import { ArrowLeft, CalendarDays, CheckCircle2, FileText, MapPin, MessageSquare, PartyPopper, Receipt, RotateCcw, Star, Users, XCircle } from 'lucide-react'
import { useOrder } from '@/lib/orders'
import { useAuth } from '@/lib/auth'
import { rpc, supabase, uploadFile } from '@/lib/supabase'
import { fmtDate, fmtDateTime, formatPKR, methodLabel } from '@/lib/utils'
import type { PaymentMethod } from '@/lib/types'
import { useUnreadMessages } from '@/components/layout/DashboardLayout'
import { PaymentBadge, StatusBadge } from '@/components/brand'
import { CustomReqList, Info, InvoiceDialog, ItemsTable, OrderTimeline, ProofButton, QuoteDetails, paymentStatusBadge } from '@/components/order'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Card, CardHeader, EmptyState, PageLoader } from '@/components/ui/misc'

export default function OrderDetail() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { profile } = useAuth()
  const { data, isLoading } = useOrder(id)
  const { data: convs = [] } = useUnreadMessages()
  const [confirm, setConfirm] = useState<null | 'approve' | 'decline' | 'cancel'>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)

  if (isLoading) return <PageLoader />
  if (!data) return <EmptyState title="Order not found" action={<Button asChild variant="outline"><Link to="/app/orders">Back to bookings</Link></Button>} />
  const { event: e, items, custom, quotes, payments } = data
  const selected = quotes.find((q) => q.id === e.selected_quote_id)
  const refresh = () => qc.invalidateQueries({ queryKey: ['event', id] })
  const verified = payments.filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount), 0)
  const pending = payments.filter((p) => p.status === 'pending_verification').reduce((s, p) => s + Number(p.amount), 0)
  const outstanding = Math.max(0, Number(e.final_amount ?? 0) - verified - pending)
  const orderConvs = convs.filter((c) => c.event_id === e.id)
  const canCancel = ['draft', 'submitted', 'under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval'].includes(e.status)

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/app/orders')} className="flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />All bookings</button>

      {params.get('new') && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-xl border border-success/25 bg-success/5 p-4">
          <PartyPopper className="mt-0.5 size-5 text-success" />
          <div><p className="font-medium text-success">Request submitted — your order ID is {e.order_code}</p>
            <p className="text-sm text-ink-soft">Our team has been notified. You’ll get a notification as soon as vendor quotations are ready.</p></div>
        </motion.div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-gold-dark">{e.order_code}</p>
          <h1 className="font-display text-3xl font-semibold">{e.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2"><StatusBadge status={e.status} />{e.final_amount && <PaymentBadge status={e.payment_status} />}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {orderConvs[0] && <Button variant="outline" asChild><Link to={`/messages?c=${orderConvs[0].id}`}><MessageSquare />Message team</Link></Button>}
          {e.final_amount && <Button variant="outline" onClick={() => setInvoiceOpen(true)}><Receipt />Invoice</Button>}
          <Button variant="outline" asChild><Link to={`/app/plan?reorder=${e.id}`}><RotateCcw />Reorder</Link></Button>
          {canCancel && <Button variant="ghost" className="text-danger" onClick={() => setConfirm('cancel')}><XCircle />Cancel</Button>}
        </div>
      </div>

      <Card className="p-5"><OrderTimeline status={e.status} event={e} />
        {e.status === 'cancelled' && <p className="text-sm text-danger">This order was cancelled{e.cancel_reason ? `: ${e.cancel_reason}` : '.'}</p>}
        {e.status === 'rejected' && <p className="text-sm text-danger">This request could not be accepted{e.cancel_reason ? `: ${e.cancel_reason}` : '.'}</p>}
      </Card>

      {/* quotation awaiting approval */}
      {selected && e.status === 'awaiting_customer_approval' && (
        <Card className="border-gold/50 ring-4 ring-gold-light/40">
          <CardHeader title="Your quotation is ready" subtitle={`From ${selected.vendors?.business_name ?? 'our vendor'} · please review and approve`} />
          <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_260px]">
            <QuoteDetails q={selected} />
            <div className="space-y-3 rounded-xl bg-cream/60 p-4">
              <div className="flex justify-between text-sm text-muted"><span>Your estimate</span><span>{formatPKR(e.estimated_total)}</span></div>
              <div className="flex justify-between"><span className="font-medium">Final amount</span><span className="text-xl font-semibold">{formatPKR(selected.total_amount)}</span></div>
              <p className="text-xs text-muted">The final amount is the vendor’s confirmed price and replaces your estimate.</p>
              <Button className="w-full" variant="success" onClick={() => setConfirm('approve')}><CheckCircle2 />Approve & confirm</Button>
              <Button className="w-full" variant="outline" onClick={() => setConfirm('decline')}>Decline</Button>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Requested services" subtitle="Estimated from catalog prices at the time of your request" />
            {items.length ? <ItemsTable items={items} total={Number(e.estimated_total)} /> : <p className="p-5 text-sm text-muted">No catalog services selected.</p>}
            {custom.length > 0 && <div className="border-t border-line px-5"><p className="pt-4 text-sm font-medium">Custom requirements</p><CustomReqList reqs={custom} /></div>}
          </Card>

          {selected && e.status !== 'awaiting_customer_approval' && (
            <Card>
              <CardHeader title="Confirmed quotation" subtitle={selected.vendors?.business_name ?? undefined} />
              <div className="p-5"><QuoteDetails q={selected} /></div>
            </Card>
          )}

          {e.final_amount && ['confirmed', 'in_progress', 'completed'].includes(e.status) && (
            <Card>
              <CardHeader title="Payments" subtitle="Recorded payments are verified manually by the INTEZAAM team"
                action={outstanding > 0 ? <Button size="sm" onClick={() => setPayOpen(true)}>Record payment</Button> : undefined} />
              {payments.length === 0 ? <p className="p-5 text-sm text-muted">No payments recorded yet.</p> : (
                <div className="divide-y divide-line">
                  {payments.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                      <div><p className="font-medium">{formatPKR(p.amount)} · {methodLabel[p.method]}</p><p className="text-xs text-muted">{fmtDateTime(p.paid_at)}{p.reference ? ` · Ref ${p.reference}` : ''}</p></div>
                      <div className="flex items-center gap-2">{p.proof_path && <ProofButton path={p.proof_path} />}{paymentStatusBadge(p)}</div>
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
              <div className="flex gap-3"><CalendarDays className="size-4 text-gold" /><Info label="Date" value={`${fmtDate(e.event_date)}${e.event_time ? ` · ${e.event_time}` : ''}`} /></div>
              <div className="flex gap-3"><MapPin className="size-4 text-gold" /><Info label="Venue" value={`${e.venue_address}, ${e.city}`} /></div>
              <div className="flex gap-3"><Users className="size-4 text-gold" /><Info label="Guests" value={e.guest_count} /></div>
              {e.special_instructions && <div className="flex gap-3"><FileText className="size-4 text-gold" /><Info label="Instructions" value={e.special_instructions} /></div>}
            </dl>
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-sm font-semibold">Amounts</p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-muted"><span>Estimated total</span><span>{formatPKR(e.estimated_total)}</span></div>
              {e.budget && <div className="flex justify-between text-muted"><span>Your budget</span><span>{formatPKR(e.budget)}</span></div>}
              <div className="flex justify-between font-semibold"><span>Final confirmed</span><span>{e.final_amount ? formatPKR(e.final_amount) : 'Pending quotation'}</span></div>
              {e.final_amount && <>
                <div className="flex justify-between"><span>Verified paid</span><span>{formatPKR(verified)}</span></div>
                {pending > 0 && <div className="flex justify-between text-warning"><span>Awaiting verification</span><span>{formatPKR(pending)}</span></div>}
                <div className="flex justify-between border-t border-line pt-2 font-semibold"><span>Balance</span><span>{formatPKR(Math.max(0, Number(e.final_amount) - verified))}</span></div>
              </>}
            </div>
          </Card>
          {orderConvs.length > 0 && (
            <Card className="p-5">
              <p className="mb-3 text-sm font-semibold">Conversations</p>
              {orderConvs.map((c) => (
                <Link key={c.id} to={`/messages?c=${c.id}`} className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-cream">
                  <span className="truncate">{c.subject}</span>{Number(c.unread) > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] text-white">{c.unread}</span>}
                </Link>
              ))}
            </Card>
          )}
          {e.status === 'completed' && selected && <Button variant="gold" className="w-full" onClick={() => setReviewOpen(true)}><Star />Review your vendor</Button>}
        </div>
      </div>

      <ConfirmDialog open={confirm === 'approve'} onOpenChange={(o) => !o && setConfirm(null)} title="Approve this quotation?" tone="success" confirmLabel="Approve & confirm booking"
        description={<>You’re confirming your booking with <b>{selected?.vendors?.business_name}</b> for <b>{formatPKR(selected?.total_amount)}</b>.</>}
        onConfirm={async () => { try { await rpc('customer_respond_quote', { p_event: e.id, p_approve: true }); toast.success('Booking confirmed!'); refresh() } catch (err) { toast.error((err as Error).message) } }} />
      <ConfirmDialog open={confirm === 'decline'} onOpenChange={(o) => !o && setConfirm(null)} title="Decline this quotation?" tone="danger" confirmLabel="Decline" withNote notePlaceholder="Tell us why (optional) — we’ll look for a better option"
        onConfirm={async (note) => { try { await rpc('customer_respond_quote', { p_event: e.id, p_approve: false, p_note: note || null }); toast.success('Quotation declined. Our team will follow up.'); refresh() } catch (err) { toast.error((err as Error).message) } }} />
      <ConfirmDialog open={confirm === 'cancel'} onOpenChange={(o) => !o && setConfirm(null)} title="Cancel this request?" tone="danger" confirmLabel="Cancel request" withNote notePlaceholder="Reason (optional)"
        onConfirm={async (note) => { try { await rpc('customer_cancel_event', { p_event: e.id, p_reason: note || null }); toast.success('Request cancelled'); refresh() } catch (err) { toast.error((err as Error).message) } }} />

      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} eventId={e.id} max={outstanding} onDone={refresh} />
      <InvoiceDialog open={invoiceOpen} onOpenChange={setInvoiceOpen} event={e} items={items} quote={selected} payments={payments} customerName={profile?.full_name} />
      {selected && <ReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} eventId={e.id} vendorId={selected.vendor_id} />}
    </div>
  )
}

export function PaymentDialog({ open, onOpenChange, eventId, max, onDone, admin }: { open: boolean; onOpenChange: (o: boolean) => void; eventId: string; max: number; onDone: () => void; admin?: boolean }) {
  const [form, setForm] = useState({ amount: '', method: 'bank_transfer' as PaymentMethod, reference: '', notes: '' })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit() {
    const amount = Number(form.amount)
    if (!amount || amount <= 0) return toast.error('Enter an amount')
    if (amount > max) return toast.error(`Amount can’t exceed the outstanding ${formatPKR(max)}`)
    if (['bank_transfer', 'jazzcash', 'easypaisa'].includes(form.method) && !form.reference.trim()) return toast.error('Enter the transaction reference / TID')
    setBusy(true)
    try {
      let proof: string | null = null
      if (file) { const { data } = await supabase.auth.getUser(); proof = await uploadFile('documents', data.user!.id, file) }
      await rpc('record_payment', { p_event: eventId, p_amount: amount, p_method: form.method, p_reference: form.reference || null, p_notes: form.notes || null, p_proof_path: proof })
      toast.success(admin ? 'Payment recorded — verify it from Finance' : 'Payment submitted for verification')
      onOpenChange(false); setForm({ amount: '', method: 'bank_transfer', reference: '', notes: '' }); setFile(null); onDone()
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Record a payment" description={`Outstanding: ${formatPKR(max)}. Payments are marked verified only after the INTEZAAM team confirms receipt.`}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={submit} loading={busy}>Submit</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (₨)"><Input type="number" min={1} max={max} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
        <Field label="Method"><Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>{Object.entries(methodLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Reference / TID" className="sm:col-span-2"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Bank or wallet transaction ID" /></Field>
        <Field label="Proof (optional)" className="sm:col-span-2"><Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="pt-2" /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-[60px]" /></Field>
      </div>
    </Dialog>
  )
}

function ReviewDialog({ open, onOpenChange, eventId, vendorId }: { open: boolean; onOpenChange: (o: boolean) => void; eventId: string; vendorId: string }) {
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true)
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('reviews').insert({ event_id: eventId, vendor_id: vendorId, customer_id: u.user!.id, rating, comment: comment || null })
    setBusy(false)
    if (error) return toast.error(error.code === '23505' ? 'You already reviewed this event' : error.message)
    toast.success('Thank you for your review!'); onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Rate your vendor" size="sm" footer={<Button onClick={submit} loading={busy}>Submit review</Button>}>
      <div className="mb-4 flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)}><Star className={`size-8 ${n <= rating ? 'fill-gold text-gold' : 'text-line'}`} /></button>)}
      </div>
      <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How was your experience?" maxLength={2000} />
    </Dialog>
  )
}
