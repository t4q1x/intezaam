import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, ExternalLink, FileText, Handshake, ImageIcon, PartyPopper, Paperclip, Printer, Send, Users, XCircle, type LucideIcon } from 'lucide-react'
import { signedUrl, supabase } from '@/lib/supabase'
import { cn, fmtDate, fmtDateTime, formatPKR, methodLabel, unitShort } from '@/lib/utils'
import type { CustomRequirement, EventItem, EventRow, EventStatus, Payment, Quote } from '@/lib/types'
import { Badge, Td, Th, Table } from './ui/misc'
import { Dialog } from './ui/dialog'
import { Button } from './ui/button'
import { Logo } from './brand'
import { t } from '@/lib/i18n'

type Who = 'you' | 'team' | 'vendors'
const flow = (): { key: EventStatus[]; label: string; urdu: string; icon: LucideIcon; who: Record<'customer' | 'admin', string>; detail: Record<'customer' | 'admin', string>; stamp?: keyof EventRow; actor: Who }[] => [
  {
    key: ['submitted', 'under_review'], label: t('Submitted'), urdu: 'درخواست', icon: Send, actor: 'you', stamp: 'submitted_at',
    who: { customer: t('You'), admin: t('Customer') },
    detail: { customer: t('Your request and estimate are with the INTEZAAM team, who check the details and any custom items.'), admin: t('Review the details, price custom items, then send the request to vendors.') },
  },
  {
    key: ['awaiting_quotes'], label: t('Sent to vendors'), urdu: 'وینڈرز', icon: Users, actor: 'team',
    who: { customer: t('INTEZAAM team'), admin: t('You') },
    detail: { customer: t('Trusted vendors are checking their availability and preparing quotations for your date.'), admin: t('Vendors have the request. Their quotations appear below as they arrive.') },
  },
  {
    key: ['quotation_received', 'awaiting_customer_approval'], label: t('Quotation'), urdu: 'کوٹیشن', icon: FileText, actor: 'vendors',
    who: { customer: t('Vendors & team'), admin: t('Vendors & you') },
    detail: { customer: t('Quotations are compared and the best one is sent to you. Approve it to lock your booking.'), admin: t('Compare the quotations and select one. The customer then approves the final amount.') },
  },
  {
    key: ['confirmed', 'in_progress'], label: t('Confirmed'), urdu: 'تصدیق', icon: Handshake, actor: 'you', stamp: 'confirmed_at',
    who: { customer: t('You'), admin: t('Customer') },
    detail: { customer: t('Your booking is locked in. Record payments here; they count once the team verifies them.'), admin: t('Booking confirmed. Verify payments as they come in; the vendor payout unlocks when it is paid in full.') },
  },
  {
    key: ['completed'], label: t('Completed'), urdu: 'مکمل', icon: PartyPopper, actor: 'team', stamp: 'completed_at',
    who: { customer: t('Celebrate!'), admin: t('Done') },
    detail: { customer: t('Mubarak ho! Your event is complete. Leave a review to help other families choose.'), admin: t('Event delivered. Finance shows the 10% commission and the 90% vendor share.') },
  },
]

/** Interactive order journey: animated progress, pulsing current stage and a detail panel for any stage. */
export function OrderTimeline({ status, event, role = 'customer' }: { status: EventStatus; event?: EventRow; role?: 'customer' | 'admin' }) {
  const FLOW = flow()
  const idx = FLOW.findIndex((f) => f.key.includes(status))
  const [open, setOpen] = useState<number>(Math.max(idx, 0))
  useEffect(() => { setOpen(Math.max(idx, 0)) }, [idx])
  if (status === 'draft') return null
  if (status === 'cancelled' || status === 'rejected') {
    return (
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-danger/10 text-danger"><XCircle className="size-5" /></span>
        <div><p className="font-medium text-danger">{status === 'cancelled' ? t('This order was cancelled') : t('This request was declined')}</p>
          <p className="text-xs text-muted">{t('The journey stopped here. You can start a new request any time.')}</p></div>
      </div>
    )
  }
  const done = status === 'completed'
  const pct = done ? 100 : (idx / (FLOW.length - 1)) * 100
  const sel = FLOW[open]
  const selState = done || open < idx ? 'done' : open === idx ? 'current' : 'upcoming'
  const stamp = sel.stamp && event ? (event[sel.stamp] as string | null) : null

  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-gold-dark">{t('Your event journey')}</p>
          <p className="mt-0.5 font-display text-xl font-semibold text-ink">{done ? t('All done — Mubarak!') : `${t('Step {n} of {total}', { n: idx + 1, total: FLOW.length })} · ${FLOW[idx]?.label}`}</p>
        </div>
        <motion.span key={pct} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-full bg-gold-light/50 px-3 py-1 text-sm font-semibold text-gold-dark">
          {Math.round(pct)}%
        </motion.span>
      </div>

      <div className="relative px-4 sm:px-6">
        {/* track */}
        <div className="absolute start-9 end-9 top-5 h-1.5 rounded-full bg-line/70 sm:start-12 sm:end-12" />
        <div className="absolute start-9 end-9 top-5 h-1.5 sm:start-12 sm:end-12">
          <motion.div className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-gold-dark via-gold to-gold-bright"
            initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}>
            {!done && <motion.span className="absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/70 to-transparent"
              animate={{ x: ['-4rem', '40rem'] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'linear', repeatDelay: 0.6 }} />}
          </motion.div>
        </div>

        <ol className="relative flex justify-between">
          {FLOW.map((f, i) => {
            const state = done || i < idx ? 'done' : i === idx ? 'current' : 'upcoming'
            const Icon = state === 'done' ? Check : f.icon
            return (
              <li key={f.label} className="flex w-10 flex-col items-center sm:w-12">
                <motion.button type="button" onClick={() => setOpen(i)} aria-pressed={open === i} aria-label={`${f.label}: ${state}`}
                  initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15 + i * 0.12, type: 'spring', stiffness: 380, damping: 22 }}
                  whileHover={{ y: -3 }} whileTap={{ scale: 0.92 }}
                  className={cn('relative flex size-10 items-center justify-center rounded-full border-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/50 sm:size-12',
                    state === 'done' && 'border-gold bg-gold-sheen text-ink shadow-[0_6px_16px_-6px_rgba(196,155,63,0.8)]',
                    state === 'current' && 'border-gold bg-surface text-gold-dark shadow-[0_8px_22px_-8px_rgba(196,155,63,0.9)]',
                    state === 'upcoming' && 'border-line bg-surface text-muted hover:border-gold/50 hover:text-gold-dark',
                    open === i && 'ring-4 ring-gold/20')}>
                  {state === 'current' && <span className="absolute inset-0 animate-ping rounded-full border-2 border-gold/50" />}
                  <Icon className="size-4 sm:size-5" />
                </motion.button>
                <span className={cn('mt-2 hidden whitespace-nowrap text-[12px] font-medium sm:block', state === 'upcoming' ? 'text-muted' : 'text-ink', open === i && 'text-gold-dark')}>{f.label}</span>
                <span className={cn('urdu hidden text-[13px] leading-[2] sm:block', state === 'upcoming' ? 'text-muted/60' : 'text-gold/80')}>{f.urdu}</span>
              </li>
            )
          })}
        </ol>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={open} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }}
          className={cn('mt-5 flex gap-4 rounded-xl border p-4',
            selState === 'current' ? 'border-gold/40 bg-gold-light/20' : selState === 'done' ? 'border-line bg-cream/50' : 'border-dashed border-line bg-surface')}>
          <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg',
            selState === 'upcoming' ? 'bg-cream text-muted' : 'bg-ink text-gold')}><sel.icon className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-ink">{sel.label}</p>
              <Badge tone={selState === 'done' ? 'success' : selState === 'current' ? 'gold' : 'neutral'}>
                {selState === 'done' ? 'Done' : selState === 'current' ? t('In progress') : t('Up next')}
              </Badge>
              <span className="text-xs text-muted">· {sel.who[role]}</span>
            </div>
            <p className="mt-1 text-sm text-ink-soft">{sel.detail[role]}</p>
            {stamp && selState === 'done' && <p className="mt-1.5 text-xs text-muted">{fmtDateTime(stamp)}</p>}
          </div>
          <div className="hidden flex-col justify-center gap-1 sm:flex">
            <button type="button" aria-label={t('Previous stage')} disabled={open === 0} onClick={() => setOpen(open - 1)} className="rounded-md p-1 text-muted hover:bg-cream hover:text-ink disabled:opacity-30"><ChevronLeft className="size-4" /></button>
            <button type="button" aria-label={t('Next stage')} disabled={open === FLOW.length - 1} onClick={() => setOpen(open + 1)} className="rounded-md p-1 text-muted hover:bg-cream hover:text-ink disabled:opacity-30"><ChevronRight className="size-4" /></button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

/** Button that opens a payment proof (private 'documents' bucket) in a viewer using a short-lived signed URL. */
export function ProofButton({ path }: { path: string }) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const isPdf = path.toLowerCase().endsWith('.pdf')
  async function show() {
    setOpen(true); setFailed(false)
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 600)
    if (error || !data) { setFailed(true); return }
    setUrl(data.signedUrl)
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={show}><Paperclip />{t('View proof')}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('Payment proof')} size="lg"
        footer={url ? <Button asChild variant="outline"><a href={url} target="_blank" rel="noreferrer"><ExternalLink />{t('Open in new tab')}</a></Button> : undefined}>
        {failed ? <p className="text-sm text-danger">{t('This proof couldn’t be loaded. You may not have access to it, or it was removed.')}</p>
          : !url ? <div className="h-64 animate-pulse rounded-lg bg-sand/60" />
          : isPdf ? <iframe src={url} title={t('Payment proof')} className="h-[70vh] w-full rounded-lg border border-line" />
          : <img src={url} alt="Payment proof" className="mx-auto max-h-[70vh] rounded-lg object-contain" />}
      </Dialog>
    </>
  )
}

export function ItemsTable({ items, total }: { items: EventItem[]; total?: number }) {
  return (
    <Table>
      <thead><tr><Th>{t('Service')}</Th><Th className="text-end">{t('Qty')}</Th><Th className="text-end">{t('Unit price')}</Th><Th className="text-end">{t('Line total')}</Th></tr></thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id}>
            <Td><p className="font-medium">{i.service_name}</p><p className="text-xs capitalize text-muted">{i.category_slug && t(i.category_slug)}</p></Td>
            <Td className="text-end">{Number(i.quantity).toLocaleString()} <span className="text-xs text-muted">{unitShort[i.pricing_unit]}</span></Td>
            <Td className="text-end">{formatPKR(i.unit_price)}</Td>
            <Td className="text-end font-medium">{formatPKR(i.line_total)}</Td>
          </tr>
        ))}
        {total !== undefined && (
          <tr><Td className="font-semibold" >Estimated total</Td><Td /><Td /><Td className="text-end text-base font-semibold">{formatPKR(total)}</Td></tr>
        )}
      </tbody>
    </Table>
  )
}

export function RefImage({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => { signedUrl('customer-uploads', path).then(setUrl) }, [path])
  if (!url) return <span className="flex size-16 items-center justify-center rounded-lg bg-cream text-muted"><ImageIcon className="size-4" /></span>
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Reference" className="size-16 rounded-lg object-cover ring-1 ring-line" /></a>
}

export function CustomReqList({ reqs, renderAction }: { reqs: CustomRequirement[]; renderAction?: (r: CustomRequirement) => React.ReactNode }) {
  if (!reqs.length) return null
  return (
    <div className="divide-y divide-line">
      {reqs.map((r) => (
        <div key={r.id} className="flex gap-3 py-3">
          {r.reference_image_path && <RefImage path={r.reference_image_path} />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{r.title} <span className="font-normal text-muted">× {Number(r.quantity)}</span></p>
              <Badge tone={r.status === 'priced' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>
                {r.status === 'priced' ? `${formatPKR(r.admin_unit_price)} each` : r.status === 'rejected' ? t('Not available') : t('Awaiting pricing')}
              </Badge>
            </div>
            {r.description && <p className="mt-0.5 text-sm text-muted">{r.description}</p>}
            {r.admin_note && <p className="mt-1 text-xs text-gold-dark">Note from INTEZAAM: {r.admin_note}</p>}
          </div>
          {renderAction?.(r)}
        </div>
      ))}
    </div>
  )
}

export function QuoteDetails({ q, compact }: { q: Quote; compact?: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      {!!q.quote_items?.length && (
        <div className="overflow-hidden rounded-lg border border-line">
          {q.quote_items.map((it) => (
            <div key={it.id} className="flex justify-between gap-3 border-b border-line/70 px-3 py-2 last:border-0">
              <span>{it.description} <span className="text-muted">× {Number(it.quantity)}</span>
                {it.reference_price != null ? (() => { const d = ((Number(it.unit_price) - Number(it.reference_price)) / Number(it.reference_price || 1)) * 100
                  return <span className={cn('ms-1.5 rounded px-1 text-[10px] font-semibold', d > 0.05 ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success')} title={`INTEZAAM price ${formatPKR(it.reference_price)}`}>{d > 0.05 ? `+${d.toFixed(1)}%` : d < -0.05 ? `${d.toFixed(1)}%` : 'at price'}</span> })()
                  : !it.event_item_id && !it.custom_requirement_id && <span className="ms-1.5 rounded bg-cream px-1 text-[10px] font-semibold text-ink-soft">{t('extra')}</span>}
              </span>
              <span className="font-medium">{formatPKR(it.line_total)}</span>
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {q.completion_time && <Info label={t('Setup / completion time')} value={q.completion_time} />}
          {q.included_services && <Info label={t('Included')} value={q.included_services} />}
          {q.excluded_services && <Info label={t('Not included')} value={q.excluded_services} />}
          {q.additional_requirements && <Info label={t('Requirements')} value={q.additional_requirements} />}
          {q.notes && <Info label={t('Notes')} value={q.notes} />}
        </dl>
      )}
    </div>
  )
}

export function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-ink">{value}</dd>
    </div>
  )
}

export function paymentStatusBadge(p: Payment) {
  const map = { pending_verification: ['warning', 'Awaiting verification'], verified: ['success', 'Verified'], rejected: ['danger', 'Rejected'], refunded: ['neutral', 'Refunded'] } as const
  const [tone, label] = map[p.status]
  return <Badge tone={tone}>{label}</Badge>
}

export function InvoiceDialog({ open, onOpenChange, event, items, quote, payments, customerName }: {
  open: boolean; onOpenChange: (o: boolean) => void; event: EventRow; items: EventItem[]; quote?: Quote | null; payments: Payment[]; customerName?: string
}) {
  const verified = payments.filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount), 0)
  const finalAmount = Number(event.final_amount ?? 0)
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Invoice · ${event.order_code}`} size="lg"
      footer={<Button variant="outline" onClick={() => window.print()}><Printer />{t('Print / save PDF')}</Button>}>
      <div id="invoice" className="space-y-5 text-sm">
        <div className="flex items-start justify-between">
          <Logo />
          <div className="text-end text-xs text-muted"><p>{t('Invoice for order')} <b className="text-ink">{event.order_code}</b></p><p>{t('Issued')} {fmtDate(new Date().toISOString())}</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Info label={t('Billed to')} value={customerName ?? '—'} />
          <Info label={t('Event')} value={`${event.title} · ${fmtDate(event.event_date)} · ${event.city}`} />
        </div>
        {quote ? (
          <>
            <p className="font-medium">{t('Confirmed quotation')}{quote.vendors?.business_name ? ` — ${quote.vendors.business_name}` : ''}</p>
            <QuoteDetails q={quote} compact />
          </>
        ) : <ItemsTable items={items} />}
        <div className="ms-auto max-w-xs space-y-1.5 rounded-lg bg-cream/60 p-4">
          <Row label={t('Estimated (catalog)')} value={formatPKR(event.estimated_total)} muted />
          <Row label={t('Final confirmed amount')} value={formatPKR(finalAmount || null)} bold />
          <Row label={t('Verified payments')} value={formatPKR(verified)} />
          <Row label={t('Balance due')} value={formatPKR(Math.max(0, finalAmount - verified))} bold />
        </div>
        {payments.length > 0 && (
          <div>
            <p className="mb-2 font-medium">{t('Payments')}</p>
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between border-b border-line/70 py-1.5 text-xs">
                <span>{fmtDateTime(p.paid_at)} · {methodLabel[p.method]}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span>{formatPKR(p.amount)} · {p.status.replace('_', ' ')}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted">{t('Payments are verified manually by the INTEZAAM team. Only verified payments count towards the balance.')}</p>
      </div>
    </Dialog>
  )
}

function Row({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) {
  return <div className={cn('flex justify-between gap-4', bold && 'font-semibold', muted && 'text-muted')}><span>{label}</span><span>{value}</span></div>
}
