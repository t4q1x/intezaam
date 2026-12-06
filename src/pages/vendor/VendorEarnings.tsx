import { useQuery } from '@tanstack/react-query'
import { Banknote, HandCoins, Landmark, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { fmtDate, formatPKR, methodLabel } from '@/lib/utils'
import type { Commission, Payout } from '@/lib/types'
import { Badge, Card, CardHeader, EmptyState, ListSkeleton, PageHeader, StatCard, Table, Td, Th } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

export default function VendorEarnings() {
  const { vendor } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: ['vendor-earnings', vendor?.id], enabled: !!vendor,
    queryFn: async () => {
      const [c, p] = await Promise.all([
        supabase.from('platform_commissions').select('*, events(order_code, title, event_date, event_category_id)').eq('vendor_id', vendor!.id).neq('status', 'void').order('created_at', { ascending: false }),
        supabase.from('vendor_payouts').select('*, events(order_code, title, event_date)').eq('vendor_id', vendor!.id).order('created_at', { ascending: false }),
      ])
      if (c.error) throw c.error
      if (p.error) throw p.error
      return { commissions: c.data as Commission[], payouts: p.data as Payout[] }
    },
  })
  const comms = data?.commissions ?? []
  const payouts = data?.payouts ?? []
  const gross = comms.reduce((s, c) => s + Number(c.gross_amount), 0)
  const fee = comms.reduce((s, c) => s + Number(c.commission_amount), 0)
  const paid = payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0)
  const due = payouts.filter((p) => p.status === 'pending' || p.status === 'ready').reduce((s, p) => s + Number(p.amount), 0)
  const payoutFor = (eventId: string) => payouts.find((p) => p.event_id === eventId)

  return (
    <div>
      <PageHeader title={t('Earnings')} subtitle={t('INTEZAAM keeps 10% of each booking. Your 90% is paid out after the customer’s payment is verified.')} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('Total bookings')} value={formatPKR(gross)} hint={t('{n} events', { n: comms.length })} icon={<Wallet />} tone="gold" />
        <StatCard label={t('INTEZAAM commission')} value={formatPKR(fee)} icon={<Landmark />} />
        <StatCard label={t('Paid to you')} value={formatPKR(paid)} icon={<Banknote />} tone="success" />
        <StatCard label={t('Pending payout')} value={formatPKR(due)} icon={<HandCoins />} tone="warning" />
      </div>
      <Card>
        <CardHeader title={t('Bookings & payouts')} />
        {isLoading ? <ListSkeleton /> : comms.length === 0 ? <EmptyState icon={<Wallet />} title={t('No bookings yet')} text={t('When a customer approves your quotation it appears here with the 10% / 90% split.')} /> : (
          <Table>
            <thead><tr><Th>{t('Event')}</Th><Th>{t('Date')}</Th><Th className="text-end">{t('Booking')}</Th><Th className="text-end">{t('Commission 10%')}</Th><Th className="text-end">{t('Your share 90%')}</Th><Th>{t('Payout')}</Th></tr></thead>
            <tbody>{comms.map((c) => {
              const p = payoutFor(c.event_id)
              return (
                <tr key={c.id}>
                  <Td><p className="font-medium">{c.events?.title}</p><p className="text-xs text-muted">{c.events?.order_code}</p></Td>
                  <Td>{fmtDate(c.events?.event_date)}</Td>
                  <Td className="text-end">{formatPKR(c.gross_amount)}</Td>
                  <Td className="text-end text-muted">−{formatPKR(c.commission_amount)}</Td>
                  <Td className="text-end font-semibold">{formatPKR(c.vendor_share)}</Td>
                  <Td>{!p ? '—' : p.status === 'paid'
                    ? <><Badge tone="success">{t('Paid')} {fmtDate(p.paid_at)}</Badge><p className="mt-0.5 text-xs text-muted">{p.method ? methodLabel[p.method] : ''} {p.reference}</p></>
                    : <Badge tone={p.status === 'ready' ? 'info' : p.status === 'void' ? 'neutral' : 'warning'}>{p.status === 'ready' ? 'Being processed' : p.status === 'void' ? t('Cancelled') : t('Awaiting customer payment')}</Badge>}</Td>
                </tr>
              )
            })}</tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
