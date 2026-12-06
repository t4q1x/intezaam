import { useEffect, useState } from 'react'
import { Check, ImageIcon, Printer } from 'lucide-react'
import { signedUrl } from '@/lib/supabase'
import { cn, fmtDate, fmtDateTime, formatPKR, methodLabel, unitShort } from '@/lib/utils'
import type { CustomRequirement, EventItem, EventRow, EventStatus, Payment, Quote } from '@/lib/types'
import { Badge, Td, Th, Table } from './ui/misc'
import { Dialog } from './ui/dialog'
import { Button } from './ui/button'
import { Logo } from './brand'

const FLOW: { key: EventStatus[]; label: string }[] = [
  { key: ['submitted', 'under_review'], label: 'Submitted' },
  { key: ['awaiting_quotes'], label: 'Sent to vendors' },
  { key: ['quotation_received', 'awaiting_customer_approval'], label: 'Quotation' },
  { key: ['confirmed', 'in_progress'], label: 'Confirmed' },
  { key: ['completed'], label: 'Completed' },
]

export function OrderTimeline({ status }: { status: EventStatus }) {
  if (status === 'cancelled' || status === 'rejected' || status === 'draft') return null
  const idx = FLOW.findIndex((f) => f.key.includes(status))
  return (
    <div className="flex items-center">
      {FLOW.map((f, i) => (
        <div key={f.label} className="flex flex-1 items-center last:flex-none">
          <div className="flex flex-col items-center gap-1.5">
            <span className={cn('flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold',
              i < idx || status === 'completed' ? 'border-gold bg-gold text-white' : i === idx ? 'border-gold bg-white text-gold-dark' : 'border-line bg-white text-muted')}>
              {i < idx || status === 'completed' ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn('hidden whitespace-nowrap text-[11px] sm:block', i <= idx ? 'text-ink' : 'text-muted')}>{f.label}</span>
          </div>
          {i < FLOW.length - 1 && <div className={cn('mx-1 mb-0 h-0.5 flex-1 sm:mb-5', i < idx ? 'bg-gold' : 'bg-line')} />}
        </div>
      ))}
    </div>
  )
}

export function ItemsTable({ items, total }: { items: EventItem[]; total?: number }) {
  return (
    <Table>
      <thead><tr><Th>Service</Th><Th className="text-right">Qty</Th><Th className="text-right">Unit price</Th><Th className="text-right">Line total</Th></tr></thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id}>
            <Td><p className="font-medium">{i.service_name}</p><p className="text-xs capitalize text-muted">{i.category_slug}</p></Td>
            <Td className="text-right">{Number(i.quantity).toLocaleString()} <span className="text-xs text-muted">{unitShort[i.pricing_unit]}</span></Td>
            <Td className="text-right">{formatPKR(i.unit_price)}</Td>
            <Td className="text-right font-medium">{formatPKR(i.line_total)}</Td>
          </tr>
        ))}
        {total !== undefined && (
          <tr><Td className="font-semibold" >Estimated total</Td><Td /><Td /><Td className="text-right text-base font-semibold">{formatPKR(total)}</Td></tr>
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
                {r.status === 'priced' ? `${formatPKR(r.admin_unit_price)} each` : r.status === 'rejected' ? 'Not available' : 'Awaiting pricing'}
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
              <span>{it.description} <span className="text-muted">× {Number(it.quantity)}</span></span>
              <span className="font-medium">{formatPKR(it.line_total)}</span>
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {q.completion_time && <Info label="Setup / completion time" value={q.completion_time} />}
          {q.included_services && <Info label="Included" value={q.included_services} />}
          {q.excluded_services && <Info label="Not included" value={q.excluded_services} />}
          {q.additional_requirements && <Info label="Requirements" value={q.additional_requirements} />}
          {q.notes && <Info label="Notes" value={q.notes} />}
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
      footer={<Button variant="outline" onClick={() => window.print()}><Printer />Print / save PDF</Button>}>
      <div id="invoice" className="space-y-5 text-sm">
        <div className="flex items-start justify-between">
          <Logo />
          <div className="text-right text-xs text-muted"><p>Invoice for order <b className="text-ink">{event.order_code}</b></p><p>Issued {fmtDate(new Date().toISOString())}</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Info label="Billed to" value={customerName ?? '—'} />
          <Info label="Event" value={`${event.title} · ${fmtDate(event.event_date)} · ${event.city}`} />
        </div>
        {quote ? (
          <>
            <p className="font-medium">Confirmed quotation{quote.vendors?.business_name ? ` — ${quote.vendors.business_name}` : ''}</p>
            <QuoteDetails q={quote} compact />
          </>
        ) : <ItemsTable items={items} />}
        <div className="ml-auto max-w-xs space-y-1.5 rounded-lg bg-cream/60 p-4">
          <Row label="Estimated (catalog)" value={formatPKR(event.estimated_total)} muted />
          <Row label="Final confirmed amount" value={formatPKR(finalAmount || null)} bold />
          <Row label="Verified payments" value={formatPKR(verified)} />
          <Row label="Balance due" value={formatPKR(Math.max(0, finalAmount - verified))} bold />
        </div>
        {payments.length > 0 && (
          <div>
            <p className="mb-2 font-medium">Payments</p>
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between border-b border-line/70 py-1.5 text-xs">
                <span>{fmtDateTime(p.paid_at)} · {methodLabel[p.method]}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span>{formatPKR(p.amount)} · {p.status.replace('_', ' ')}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted">Payments are verified manually by the INTEZAAM team. Only verified payments count towards the balance.</p>
      </div>
    </Dialog>
  )
}

function Row({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) {
  return <div className={cn('flex justify-between gap-4', bold && 'font-semibold', muted && 'text-muted')}><span>{label}</span><span>{value}</span></div>
}
