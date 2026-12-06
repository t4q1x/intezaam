import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronRight, ClipboardList, MapPin, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { fmtDate, formatPKR, todayPK } from '@/lib/utils'
import type { EventRow } from '@/lib/types'
import { PaymentBadge, StatusBadge } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Card, EmptyState, ListSkeleton, PageHeader, Tabs } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

export function useMyEvents() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['events', 'mine', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('events').select('*, event_categories(name, slug)').eq('customer_id', user!.id).order('created_at', { ascending: false })
      if (error) throw error
      return data as EventRow[]
    },
  })
}

const ACTIVE = ['draft', 'submitted', 'under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval']

export default function Orders() {
  const { data = [], isLoading } = useMyEvents()
  const [tab, setTab] = useState<'all' | 'active' | 'confirmed' | 'past'>('all')
  const today = todayPK()
  const filtered = data.filter((e) =>
    tab === 'all' ? true
      : tab === 'active' ? ACTIVE.includes(e.status)
      : tab === 'confirmed' ? ['confirmed', 'in_progress'].includes(e.status)
      : ['completed', 'cancelled', 'rejected'].includes(e.status) || e.event_date < today)

  return (
    <div>
      <PageHeader title={t('My bookings')} subtitle={t('Track requests, quotations, payments and confirmed events')} action={<Button asChild><Link to="/app/plan">{t('Plan new event')}</Link></Button>} />
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[
        { value: 'all', label: 'All', count: data.length },
        { value: 'active', label: 'Active requests', count: data.filter((e) => ACTIVE.includes(e.status)).length },
        { value: 'confirmed', label: 'Confirmed', count: data.filter((e) => ['confirmed', 'in_progress'].includes(e.status)).length },
        { value: 'past', label: 'Past' },
      ]} />
      <Card>
        {isLoading ? <ListSkeleton /> : filtered.length === 0 ? (
          <EmptyState icon={<ClipboardList />} title={t('Nothing here yet')} text={t('When you submit an event request it will appear here.')} action={<Button asChild variant="outline"><Link to="/app/plan">{t('Plan an event')}</Link></Button>} />
        ) : (
          <div className="divide-y divide-line">{filtered.map((e) => <OrderRow key={e.id} e={e} />)}</div>
        )}
      </Card>
    </div>
  )
}

export function OrderRow({ e, to }: { e: EventRow; to?: string }) {
  return (
    <Link to={to ?? `/app/orders/${e.id}`} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-cream/50">
      <div className="hidden size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-cream text-center sm:flex">
        <span className="text-[10px] uppercase text-muted">{fmtDate(e.event_date).split(' ')[1]}</span>
        <span className="text-lg font-semibold leading-none">{fmtDate(e.event_date).split(' ')[0]}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium">{e.title}</p>
          <span className="text-xs text-muted">{e.order_code}</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1"><CalendarDays className="size-3.5" />{fmtDate(e.event_date)}</span>
          <span className="flex items-center gap-1"><MapPin className="size-3.5" />{e.city}</span>
          <span className="flex items-center gap-1"><Users className="size-3.5" />{e.guest_count}</span>
          {e.event_categories && <span>{e.event_categories.name}</span>}
        </div>
      </div>
      <div className="hidden flex-col items-end gap-1 md:flex">
        <StatusBadge status={e.status} />
        {e.final_amount ? <PaymentBadge status={e.payment_status} /> : null}
      </div>
      <div className="w-28 text-end">
        <p className="text-sm font-semibold">{formatPKR(e.final_amount ?? e.estimated_total)}</p>
        <p className="text-[11px] text-muted">{e.final_amount ? 'confirmed' : 'estimate'}</p>
      </div>
      <ChevronRight className="size-4 text-muted" />
    </Link>
  )
}
