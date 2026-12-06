import { useQuery } from '@tanstack/react-query'
import { Banknote, HandCoins, Landmark, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { fmtDate, formatPKR, methodLabel } from '@/lib/utils'
import type { Commission, Payout } from '@/lib/types'
import { Badge, Card, CardHeader, EmptyState, ListSkeleton, PageHeader, StatCard, Table, Td, Th } from '@/components/ui/misc'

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
      <PageHeader title="Earnings" subtitle="INTEZAAM keeps 10% of each booking. Your 90% is paid out after the customer’s payment is verified." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total bookings" value={formatPKR(gross)} hint={`${comms.length} events`} icon={<Wallet />} tone="gold" />
        <StatCard label="INTEZAAM commission" value={formatPKR(fee)} icon={<Landmark />} />
        <StatCard label="Paid to you" value={formatPKR(paid)} icon={<Banknote />} tone="success" />
        <StatCard label="Pending payout" value={formatPKR(due)} icon={<HandCoins />} tone="warning" />
      </div>
      <Card>
        <CardHeader title="Bookings & payouts" />
        {isLoading ? <ListSkeleton /> : comms.length === 0 ? <EmptyState icon={<Wallet />} title="No bookings yet" text="When a customer approves your quotation it appears here with the 10% / 90% split." /> : (
          <Table>
            <thead><tr><Th>Event</Th><Th>Date</Th><Th className="text-right">Booking</Th><Th className="text-right">Commission 10%</Th><Th className="text-right">Your share 90%</Th><Th>Payout</Th></tr></thead>
            <tbody>{comms.map((c) => {
              const p = payoutFor(c.event_id)
              return (
                <tr key={c.id}>
                  <Td><p className="font-medium">{c.events?.title}</p><p className="text-xs text-muted">{c.events?.order_code}</p></Td>
                  <Td>{fmtDate(c.events?.event_date)}</Td>
                  <Td className="text-right">{formatPKR(c.gross_amount)}</Td>
                  <Td className="text-right text-muted">−{formatPKR(c.commission_amount)}</Td>
                  <Td className="text-right font-semibold">{formatPKR(c.vendor_share)}</Td>
                  <Td>{!p ? '—' : p.status === 'paid'
                    ? <><Badge tone="success">Paid {fmtDate(p.paid_at)}</Badge><p className="mt-0.5 text-xs text-muted">{p.method ? methodLabel[p.method] : ''} {p.reference}</p></>
                    : <Badge tone={p.status === 'ready' ? 'info' : p.status === 'void' ? 'neutral' : 'warning'}>{p.status === 'ready' ? 'Being processed' : p.status === 'void' ? 'Cancelled' : 'Awaiting customer payment'}</Badge>}</Td>
                </tr>
              )
            })}</tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
