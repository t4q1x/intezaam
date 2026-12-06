import { Link } from 'react-router-dom'
import { ArrowRight, Bell, CalendarCheck, CalendarHeart, ClipboardList, History, Wand2 } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useEventCategories } from '@/lib/queries'
import { ago, formatPKR, todayPK } from '@/lib/utils'
import { useNotifications } from '@/components/layout/NotificationBell'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, EmptyState, Img, ListSkeleton, StatCard } from '@/components/ui/misc'
import { OrderRow, useMyEvents } from './Orders'
import { currentLang, t } from '@/lib/i18n'

export default function CustomerHome() {
  const { profile } = useAuth()
  const { data: events = [], isLoading } = useMyEvents()
  const { data: notes = [] } = useNotifications()
  const { data: cats = [] } = useEventCategories()
  const today = todayPK()
  const active = events.filter((e) => ['submitted', 'under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval'].includes(e.status))
  const confirmed = events.filter((e) => ['confirmed', 'in_progress'].includes(e.status))
  const upcoming = confirmed.filter((e) => e.event_date >= today).sort((a, b) => a.event_date.localeCompare(b.event_date))
  const previous = events.filter((e) => e.status === 'completed' || (e.event_date < today && e.status !== 'cancelled'))
  const needsAction = events.filter((e) => e.status === 'awaiting_customer_approval')
  const first = (profile?.full_name ?? '').split(' ')[0]

  return (
    <div className="space-y-6">
      <div className="keep-dark relative overflow-hidden rounded-2xl bg-ink px-6 py-8 text-ivory sm:px-8">
        <div className="pointer-events-none absolute -end-10 -top-16 size-64 rounded-full border border-gold/20" />
        <p className="urdu absolute bottom-0 end-6 hidden text-7xl text-gold/15 sm:block" style={{ lineHeight: 1.9 }}>خوش آمدید</p>
        <p className="text-sm text-ivory/60">{t('Assalam-o-Alaikum')}{first ? `${currentLang() === 'ur' ? '،' : ','} ${first}` : ''}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">{t('What are we celebrating next?')}</h1>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="gold" size="lg"><Link to="/app/plan"><CalendarHeart />{t('Book an event')}</Link></Button>
          <Button asChild size="lg" className="bg-surface/10 hover:bg-surface/15"><Link to="/app/assistant"><Wand2 />{t('Plan with AI')}</Link></Button>
        </div>
      </div>

      {needsAction.length > 0 && (
        <Link to={`/app/orders/${needsAction[0].id}`} className="flex items-center justify-between rounded-xl border border-gold/50 bg-gold-light/30 px-5 py-4 hover:bg-gold-light/50">
          <div><p className="font-medium text-gold-dark">{t('A quotation is waiting for your approval')}</p><p className="text-sm text-ink-soft">{needsAction[0].title} · {formatPKR(needsAction[0].final_amount)}</p></div>
          <ArrowRight className="size-5 text-gold-dark" />
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('Upcoming events')} value={upcoming.length} icon={<CalendarCheck />} tone="gold" />
        <StatCard label={t('Active requests')} value={active.length} icon={<ClipboardList />} tone="info" />
        <StatCard label={t('Confirmed bookings')} value={confirmed.length} icon={<CalendarHeart />} tone="success" />
        <StatCard label={t('Previous orders')} value={previous.length} icon={<History />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title={t('Your events')} action={<Button asChild variant="link" size="sm"><Link to="/app/orders">{t('View all')}</Link></Button>} />
          {isLoading ? <ListSkeleton rows={3} /> : events.length === 0 ? (
            <EmptyState icon={<CalendarHeart />} title={t('No events yet')} text={t('Start by choosing an event type — your budget updates as you pick services.')} action={<Button asChild><Link to="/app/plan">{t('Plan your first event')}</Link></Button>} />
          ) : <div className="divide-y divide-line">{[...upcoming, ...active].slice(0, 5).concat(upcoming.length + active.length === 0 ? events.slice(0, 3) : []).map((e) => <OrderRow key={e.id} e={e} />)}</div>}
        </Card>
        <Card>
          <CardHeader title={t('Notifications')} />
          {notes.length === 0 ? <EmptyState icon={<Bell />} title={t('No notifications')} /> : (
            <div className="divide-y divide-line">
              {notes.slice(0, 6).map((n) => (
                <Link key={n.id} to={n.link ?? '#'} className="block px-5 py-3 hover:bg-cream/50">
                  <p className="text-[13px] font-medium">{n.title}</p>
                  <p className="text-xs text-muted">{ago(n.created_at)}</p>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{t('Explore events')}</h2><Link to="/app/explore" className="text-sm text-gold-dark hover:underline">{t('See all')}</Link></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {cats.slice(0, 5).map((c) => (
            <Link key={c.id} to={`/app/plan?category=${c.slug}`} className="group overflow-hidden rounded-xl border border-line bg-surface">
              <Img src={c.image_url} alt={c.name} className="h-24 w-full transition-transform duration-500 group-hover:scale-105" />
              <p className="px-3 py-2 text-sm font-medium">{t(c.name)}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
