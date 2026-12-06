import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, Clock, Inbox, ShieldAlert, Trophy, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { formatPKR, todayPK } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, EmptyState, ListSkeleton, StatCard } from '@/components/ui/misc'
import { AssignmentRow, useVendorAssignments } from './VendorRequests'
import { t } from '@/lib/i18n'

export default function VendorHome() {
  const { vendor, profile } = useAuth()
  if (!vendor) {
    return <Card><EmptyState icon={<ShieldAlert />} title={t('No vendor profile found')} text={t('This account isn’t linked to a vendor business. Contact the INTEZAAM team.')} action={<Button asChild><Link to="/messages">{t('Message INTEZAAM')}</Link></Button>} /></Card>
  }
  if (vendor.status !== 'approved') {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-gold-light/50 text-gold-dark"><Clock className="size-6" /></div>
        <h1 className="font-display text-2xl font-semibold">{vendor.status === 'pending' ? t('Your application is under review') : t('Your vendor account is suspended')}</h1>
        <p className="mt-2 text-sm text-muted">
          {vendor.status === 'pending'
            ? `Thanks for registering ${vendor.business_name}. The INTEZAAM team reviews every vendor before they can receive event requests. You’ll get a notification once you’re approved.`
            : t('You can’t receive new event requests right now. Please contact the INTEZAAM team.')}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild variant="outline"><Link to="/vendor/profile">{t('Complete business profile')}</Link></Button>
          <Button asChild><Link to="/messages">{t('Message INTEZAAM')}</Link></Button>
        </div>
      </Card>
    )
  }
  return <ApprovedHome name={profile?.full_name ?? vendor.business_name} vendorId={vendor.id} business={vendor.business_name} />
}

function ApprovedHome({ name, vendorId, business }: { name: string; vendorId: string; business: string }) {
  const { data = [], isLoading } = useVendorAssignments()
  const { data: money } = useQuery({
    queryKey: ['vendor-money', vendorId],
    queryFn: async () => {
      const { data, error } = await supabase.from('vendor_payouts').select('amount, status').eq('vendor_id', vendorId)
      if (error) throw error
      return data
    },
  })
  const today = todayPK()
  const newReq = data.filter((a) => a.status === 'invited')
  const toQuote = data.filter((a) => a.status === 'accepted')
  const booked = data.filter((a) => a.status === 'selected')
  const upcoming = booked.filter((a) => a.events && a.events.event_date >= today && !['cancelled', 'completed'].includes(a.events.status))
  const paid = (money ?? []).filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0)
  const due = (money ?? []).filter((p) => p.status === 'pending' || p.status === 'ready').reduce((s, p) => s + Number(p.amount), 0)
  return (
    <div className="space-y-6">
      <div className="keep-dark rounded-2xl bg-ink px-6 py-7 text-ivory sm:px-8">
        <p className="text-sm text-ivory/60">Welcome back, {name.split(' ')[0]}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">{business}</h1>
        <p className="mt-2 text-sm text-ivory/70">{newReq.length ? t('{n} new requests waiting for your response.', { n: newReq.length }) : t('You’re all caught up.')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('New requests')} value={newReq.length} icon={<Inbox />} tone="warning" />
        <StatCard label={t('Quotes to send')} value={toQuote.length} icon={<Clock />} tone="info" />
        <StatCard label={t('Upcoming bookings')} value={upcoming.length} hint={t('{n} won in total', { n: booked.length })} icon={<Trophy />} tone="success" />
        <StatCard label={t('Earnings received')} value={formatPKR(paid)} hint={t('{amount} still due', { amount: formatPKR(due) })} icon={<Wallet />} tone="gold" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('Needs your attention')} action={<Button asChild variant="link" size="sm"><Link to="/vendor/requests">{t('All requests')}</Link></Button>} />
          {isLoading ? <ListSkeleton rows={3} /> : [...newReq, ...toQuote].length === 0 ? <EmptyState icon={<Inbox />} title={t('No pending requests')} /> :
            <div className="divide-y divide-line">{[...newReq, ...toQuote].slice(0, 6).map((a) => <AssignmentRow key={a.id} a={a} />)}</div>}
        </Card>
        <Card>
          <CardHeader title={t('Upcoming bookings')} />
          {upcoming.length === 0 ? <EmptyState icon={<CalendarCheck />} title={t('No upcoming bookings')} /> :
            <div className="divide-y divide-line">{upcoming.sort((a, b) => a.events!.event_date.localeCompare(b.events!.event_date)).slice(0, 6).map((a) => <AssignmentRow key={a.id} a={a} />)}</div>}
        </Card>
      </div>
    </div>
  )
}
