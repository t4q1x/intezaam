import { Link } from 'react-router-dom'
import { cn, paymentLabel, paymentTone, statusLabel, adminStatusLabel, statusTone } from '@/lib/utils'
import type { EventStatus, PaymentState } from '@/lib/types'
import { Badge } from './ui/misc'

export function Logo({ className, light, to = '/' }: { className?: string; light?: boolean; to?: string }) {
  return (
    <Link to={to} className={cn('flex items-center gap-2.5', className)}>
      <span className={cn('urdu text-2xl leading-none', light ? 'text-gold-light' : 'text-gold-sheen')} style={{ lineHeight: 1.4 }}>انتظام</span>
      <span className={cn('text-[13px] font-semibold tracking-[0.28em]', light ? 'text-ivory' : 'text-ink')}>INTEZAAM</span>
    </Link>
  )
}

export function StatusBadge({ status, admin }: { status: EventStatus; admin?: boolean }) {
  return <Badge tone={statusTone[status]}>{(admin ? adminStatusLabel : statusLabel)[status]}</Badge>
}
export function PaymentBadge({ status }: { status: PaymentState }) {
  return <Badge tone={paymentTone[status]}>{paymentLabel[status]}</Badge>
}
