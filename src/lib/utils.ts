import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { t } from './i18n'
import type { EventStatus, PaymentMethod, PaymentState, PricingUnit } from './types'

/** A label map whose values are translated each time they are read. */
function translated<T extends Record<string, string>>(map: T): T {
  return new Proxy(map, { get: (o, k) => { const v = Reflect.get(o, k); return typeof v === 'string' ? t(v) : v } })
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Keep amounts and dates in reading order inside right-to-left (Urdu) text. */
const ltr = (s: string) => `⁦${s}⁩`
const pkr = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 })
export function formatPKR(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  return ltr(`₨${pkr.format(Number(value))}`)
}
export function compactPKR(value: number) {
  if (value >= 10_000_000) return ltr(`₨${(value / 10_000_000).toFixed(1)} Cr`)
  if (value >= 100_000) return ltr(`₨${(value / 100_000).toFixed(1)} Lac`)
  if (value >= 1_000) return ltr(`₨${(value / 1_000).toFixed(0)}k`)
  return ltr(`₨${value}`)
}

export const fmtDate = (d?: string | null) => (d ? ltr(format(parseISO(d), 'dd MMM yyyy')) : '—')
export const fmtDateTime = (d?: string | null) => (d ? ltr(format(parseISO(d), 'dd MMM yyyy, h:mm a')) : '—')
export const ago = (d?: string | null) => (d ? formatDistanceToNow(parseISO(d), { addSuffix: true }) : '')

/** Today in Pakistan (Asia/Karachi) as yyyy-mm-dd */
export function todayPK() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date())
}

export const unitLabel: Record<PricingUnit, string> = translated({
  per_item: 'per item', per_person: 'per guest', per_hour: 'per hour', per_day: 'per day', per_sqft: 'per sq ft', package: 'package',
})
export const unitShort: Record<PricingUnit, string> = translated({
  per_item: 'item', per_person: 'guest', per_hour: 'hr', per_day: 'day', per_sqft: 'sq ft', package: 'pkg',
})

const rawStatusLabel: Record<EventStatus, string> = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under review', awaiting_quotes: 'Awaiting vendor quotes',
  quotation_received: 'Quotation received', awaiting_customer_approval: 'Awaiting your approval', confirmed: 'Confirmed',
  in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected',
}
export const statusLabel: Record<EventStatus, string> = translated(rawStatusLabel)
export const adminStatusLabel: Record<EventStatus, string> = translated({ ...rawStatusLabel, awaiting_customer_approval: 'Awaiting customer approval' })

export const statusTone: Record<EventStatus, Tone> = {
  draft: 'neutral', submitted: 'info', under_review: 'info', awaiting_quotes: 'warning', quotation_received: 'gold',
  awaiting_customer_approval: 'gold', confirmed: 'success', in_progress: 'success', completed: 'success', cancelled: 'danger', rejected: 'danger',
}
export const paymentLabel: Record<PaymentState, string> = translated({
  unpaid: 'Unpaid', pending_verification: 'Pending verification', partially_paid: 'Partially paid', paid: 'Paid', refunded: 'Refunded',
})
export const paymentTone: Record<PaymentState, Tone> = {
  unpaid: 'neutral', pending_verification: 'warning', partially_paid: 'gold', paid: 'success', refunded: 'danger',
}
export const methodLabel: Record<PaymentMethod, string> = translated({
  cash: 'Cash', bank_transfer: 'Bank transfer', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', card: 'Card', other: 'Other',
})
export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'gold'

export const COMMISSION_RATE = 0.1
/** Display-only split. The authoritative numbers are computed in the database. */
export function split(gross: number) {
  const commission = Math.round(gross * COMMISSION_RATE * 100) / 100
  return { commission, vendor: gross - commission }
}

export const MEAL_TYPES = [
  { slug: 'breakfast', label: 'Breakfast' }, { slug: 'brunch', label: 'Brunch' }, { slug: 'lunch', label: 'Lunch' },
  { slug: 'dinner', label: 'Dinner' }, { slug: 'hi_tea', label: 'Hi-tea' }, { slug: 'fast_food', label: 'Fast food' },
  { slug: 'traditional', label: 'Traditional Pakistani' }, { slug: 'custom', label: 'Customised menu' },
]
export const DISH_GROUPS: Record<string, string> = translated({
  package: 'Set menus', pakistani: 'Pakistani', fast_food: 'Fast food', desserts: 'Desserts', drinks: 'Drinks',
})
export const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Sialkot', 'Gujranwala', 'Hyderabad', 'Quetta']
