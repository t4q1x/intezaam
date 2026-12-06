import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertCircle, BadgeCheck, Banknote, HandCoins, Landmark, Wallet } from 'lucide-react'
import { rpc, supabase } from '@/lib/supabase'
import { fmtDate, fmtDateTime, formatPKR, methodLabel } from '@/lib/utils'
import type { Commission, Payment, PaymentMethod, Payout } from '@/lib/types'
import { ProofButton, paymentStatusBadge } from '@/components/order'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, DemoNotice, EmptyState, ListSkeleton, PageHeader, StatCard, Table, Tabs, Td, Th } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

type Pay = Payment & { events: { id: string; order_code: string; title: string; final_amount: number | null } | null }
type Comm = Commission & { events: { id: string; order_code: string; title: string; event_date: string; payment_status: string } | null }
type Pout = Payout & { notes: string | null; events: { id: string; order_code: string; title: string; event_date: string } | null }

export default function Finance() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'payments' | 'commissions' | 'payouts' | 'outstanding'>('payments')
  const [review, setReview] = useState<{ p: Pay; action: 'verify' | 'reject' | 'refund' } | null>(null)
  const [payout, setPayout] = useState<Pout | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['finance'],
    queryFn: async () => {
      const [p, c, o, e] = await Promise.all([
        supabase.from('payments').select('*, events(id, order_code, title, final_amount)').order('created_at', { ascending: false }),
        supabase.from('platform_commissions').select('*, events(id, order_code, title, event_date, payment_status), vendors(business_name)').order('created_at', { ascending: false }),
        supabase.from('vendor_payouts').select('*, events(id, order_code, title, event_date), vendors(business_name)').order('created_at', { ascending: false }),
        supabase.from('events').select('id, order_code, title, event_date, final_amount, payment_status, status').not('final_amount', 'is', null).in('status', ['confirmed', 'in_progress', 'completed']),
      ])
      for (const r of [p, c, o, e]) if (r.error) throw r.error
      return { payments: p.data as Pay[], commissions: c.data as Comm[], payouts: o.data as Pout[], events: e.data ?? [] }
    },
  })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['finance'] }); qc.invalidateQueries({ queryKey: ['events'] }) }

  const payments = data?.payments ?? []
  const commissions = (data?.commissions ?? []).filter((c) => c.status !== 'void')
  const payouts = data?.payouts ?? []
  const verified = payments.filter((p) => p.status === 'verified')
  const pending = payments.filter((p) => p.status === 'pending_verification')
  const outstanding = (data?.events ?? []).map((ev) => {
    const paid = verified.filter((p) => p.event_id === ev.id).reduce((s, p) => s + Number(p.amount), 0)
    const awaiting = pending.filter((p) => p.event_id === ev.id).reduce((s, p) => s + Number(p.amount), 0)
    return { ...ev, paid, awaiting, due: Number(ev.final_amount) - paid }
  }).filter((r) => r.due > 0.005)

  return (
    <div>
      <PageHeader title={t('Finance')} subtitle={t('Payments are recorded manually and count only after an admin verifies receipt. No online payment gateway is connected.')} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('Verified receipts')} value={formatPKR(verified.reduce((s, p) => s + Number(p.amount), 0))} icon={<BadgeCheck />} tone="success" />
        <StatCard label={t('Awaiting verification')} value={formatPKR(pending.reduce((s, p) => s + Number(p.amount), 0))} hint={t('{n} payments', { n: pending.length })} icon={<AlertCircle />} tone="warning" />
        <StatCard label={t('Commission (10%)')} value={formatPKR(commissions.reduce((s, c) => s + Number(c.commission_amount), 0))} hint={t('{amount} earned', { amount: formatPKR(commissions.filter((c) => c.status === 'earned').reduce((s, c) => s + Number(c.commission_amount), 0)) })} icon={<Landmark />} tone="gold" />
        <StatCard label={t('Vendor payouts due')} value={formatPKR(payouts.filter((p) => p.status === 'pending' || p.status === 'ready').reduce((s, p) => s + Number(p.amount), 0))} hint={t('{amount} ready to pay', { amount: formatPKR(payouts.filter((p) => p.status === 'ready').reduce((s, p) => s + Number(p.amount), 0)) })} icon={<HandCoins />} tone="info" />
      </div>
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[
        { value: 'payments', label: 'Customer payments', count: pending.length || undefined },
        { value: 'outstanding', label: 'Outstanding', count: outstanding.length || undefined },
        { value: 'commissions', label: 'Commissions' },
        { value: 'payouts', label: 'Vendor payouts', count: payouts.filter((p) => p.status === 'ready').length || undefined },
      ]} />
      <Card>
        {isLoading ? <ListSkeleton /> : tab === 'payments' ? (
          payments.length === 0 ? <EmptyState icon={<Wallet />} title={t('No payments recorded yet')} /> : (
            <Table>
              <thead><tr><Th>{t('Order')}</Th><Th className="text-end">{t('Amount')}</Th><Th>{t('Method')}</Th><Th>{t('Reference')}</Th><Th>{t('Recorded')}</Th><Th>{t('Status')}</Th><Th /></tr></thead>
              <tbody>{payments.map((p) => (
                <tr key={p.id}>
                  <Td><Link to={`/admin/requests/${p.event_id}`} className="font-medium text-gold-dark hover:underline">{p.events?.order_code}</Link><p className="max-w-[180px] truncate text-xs text-muted">{p.events?.title}</p></Td>
                  <Td className="text-end font-medium">{formatPKR(p.amount)}</Td>
                  <Td>{methodLabel[p.method]} {p.is_demo && <DemoNotice>{t('Demo')}</DemoNotice>}</Td>
                  <Td className="text-xs">{p.reference ?? '—'}{p.proof_path && <div className="mt-1"><ProofButton path={p.proof_path} /></div>}{p.notes && <p className="max-w-[200px] truncate text-muted">{p.notes}</p>}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted">{fmtDateTime(p.created_at)}</Td>
                  <Td>{paymentStatusBadge(p)}</Td>
                  <Td className="whitespace-nowrap text-end">
                    {p.status === 'pending_verification' && <>
                      <Button size="sm" variant="success" onClick={() => setReview({ p, action: 'verify' })}>{t('Verify')}</Button>{' '}
                      <Button size="sm" variant="outline" className="text-danger" onClick={() => setReview({ p, action: 'reject' })}>{t('Reject')}</Button>
                    </>}
                    {p.status === 'verified' && <Button size="sm" variant="ghost" onClick={() => setReview({ p, action: 'refund' })}>{t('Mark refunded')}</Button>}
                  </Td>
                </tr>
              ))}</tbody>
            </Table>
          )
        ) : tab === 'outstanding' ? (
          outstanding.length === 0 ? <EmptyState icon={<BadgeCheck />} title={t('Nothing outstanding')} text={t('All confirmed bookings are fully paid.')} /> : (
            <Table>
              <thead><tr><Th>{t('Order')}</Th><Th>{t('Event date')}</Th><Th className="text-end">{t('Booking')}</Th><Th className="text-end">{t('Verified')}</Th><Th className="text-end">{t('Awaiting check')}</Th><Th className="text-end">{t('Balance due')}</Th></tr></thead>
              <tbody>{outstanding.map((r) => (
                <tr key={r.id}>
                  <Td><Link to={`/admin/requests/${r.id}`} className="font-medium text-gold-dark hover:underline">{r.order_code}</Link><p className="text-xs text-muted">{r.title}</p></Td>
                  <Td>{fmtDate(r.event_date)}</Td>
                  <Td className="text-end">{formatPKR(r.final_amount)}</Td>
                  <Td className="text-end text-success">{formatPKR(r.paid)}</Td>
                  <Td className="text-end text-warning">{r.awaiting ? formatPKR(r.awaiting) : '—'}</Td>
                  <Td className="text-end font-semibold">{formatPKR(r.due)}</Td>
                </tr>
              ))}</tbody>
            </Table>
          )
        ) : tab === 'commissions' ? (
          commissions.length === 0 ? <EmptyState icon={<Landmark />} title={t('No commissions yet')} text={t('A commission is recorded when a customer approves a quotation.')} /> : (
            <Table>
              <thead><tr><Th>{t('Order')}</Th><Th>{t('Vendor')}</Th><Th className="text-end">{t('Booking value')}</Th><Th className="text-end">{t('INTEZAAM 10%')}</Th><Th className="text-end">{t('Vendor 90%')}</Th><Th>{t('Status')}</Th></tr></thead>
              <tbody>{commissions.map((c) => (
                <tr key={c.id}>
                  <Td><Link to={`/admin/requests/${c.event_id}`} className="font-medium text-gold-dark hover:underline">{c.events?.order_code}</Link><p className="text-xs text-muted">{fmtDate(c.events?.event_date)}</p></Td>
                  <Td>{c.vendors?.business_name}</Td>
                  <Td className="text-end">{formatPKR(c.gross_amount)}</Td>
                  <Td className="text-end font-medium text-gold-dark">{formatPKR(c.commission_amount)}</Td>
                  <Td className="text-end">{formatPKR(c.vendor_share)}</Td>
                  <Td><Badge tone={c.status === 'earned' ? 'success' : 'warning'}>{c.status === 'earned' ? t('Earned (paid in full)') : t('Pending payment')}</Badge></Td>
                </tr>
              ))}</tbody>
            </Table>
          )
        ) : (
          payouts.length === 0 ? <EmptyState icon={<Banknote />} title={t('No vendor payouts yet')} /> : (
            <Table>
              <thead><tr><Th>{t('Order')}</Th><Th>{t('Vendor')}</Th><Th className="text-end">{t('Amount (90%)')}</Th><Th>{t('Status')}</Th><Th>{t('Paid')}</Th><Th /></tr></thead>
              <tbody>{payouts.map((p) => (
                <tr key={p.id}>
                  <Td><Link to={`/admin/requests/${p.event_id}`} className="font-medium text-gold-dark hover:underline">{p.events?.order_code}</Link><p className="text-xs text-muted">{fmtDate(p.events?.event_date)}</p></Td>
                  <Td>{p.vendors?.business_name}</Td>
                  <Td className="text-end font-medium">{formatPKR(p.amount)}</Td>
                  <Td><Badge tone={p.status === 'paid' ? 'success' : p.status === 'ready' ? 'info' : p.status === 'void' ? 'neutral' : 'warning'}>
                    {p.status === 'pending' ? 'Waiting for customer payment' : p.status === 'ready' ? 'Ready to pay' : p.status}</Badge></Td>
                  <Td className="text-xs text-muted">{p.paid_at ? <>{fmtDate(p.paid_at)} · {p.method ? methodLabel[p.method] : ''} {p.reference}</> : '—'}</Td>
                  <Td className="text-end">{p.status === 'ready' && <Button size="sm" onClick={() => setPayout(p)}>{t('Mark paid')}</Button>}</Td>
                </tr>
              ))}</tbody>
            </Table>
          )
        )}
      </Card>

      <ConfirmDialog open={!!review} onOpenChange={(o) => !o && setReview(null)}
        title={review?.action === 'verify' ? 'Verify payment?' : review?.action === 'reject' ? t('Reject payment?') : t('Mark as refunded?')}
        tone={review?.action === 'verify' ? 'success' : 'danger'} confirmLabel={review?.action === 'verify' ? 'Verify' : review?.action === 'reject' ? t('Reject') : t('Mark refunded')}
        withNote={review?.action !== 'verify'} notePlaceholder="Reason (shared with the customer)"
        description={review && <>{formatPKR(review.p.amount)} via {methodLabel[review.p.method]}{review.p.reference ? ` (ref ${review.p.reference})` : ''} for {review.p.events?.order_code}.
          {review.action === 'verify' && ' Only verify once you have confirmed the money arrived in the INTEZAAM account.'}
          {review.action === 'refund' && ' This only records the refund — send the money back through your bank or wallet first.'}</>}
        onConfirm={async (note) => {
          try { await rpc('admin_review_payment', { p_payment: review!.p.id, p_action: review!.action, p_note: note || null }); toast.success(t('Payment updated')); refresh() }
          catch (err) { toast.error((err as Error).message) }
        }} />
      {payout && <PayoutDialog payout={payout} onClose={() => setPayout(null)} onDone={refresh} />}
    </div>
  )
}

function PayoutDialog({ payout, onClose, onDone }: { payout: Pout; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ method: 'bank_transfer' as PaymentMethod, reference: '', notes: '' })
  const [busy, setBusy] = useState(false)
  async function save() {
    if (f.method !== 'cash' && !f.reference.trim()) return toast.error(t('Enter the transfer reference'))
    setBusy(true)
    try {
      await rpc('admin_mark_payout_paid', { p_payout: payout.id, p_method: f.method, p_reference: f.reference || null, p_notes: f.notes || null })
      toast.success(t('Payout recorded')); onClose(); onDone()
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('Record vendor payout')} size="sm"
      description={t('{amount} to {vendor} for {order}. Record this after you have transferred the money.', { amount: formatPKR(payout.amount), vendor: payout.vendors?.business_name ?? '', order: payout.events?.order_code ?? '' })}
      footer={<><Button variant="outline" onClick={onClose}>{t('Cancel')}</Button><Button onClick={save} loading={busy}>{t('Mark paid')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Method')}><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as PaymentMethod })}>{Object.entries(methodLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label={t('Reference / TID')}><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label={t('Notes')}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-[60px]" /></Field>
      </div>
    </Dialog>
  )
}
