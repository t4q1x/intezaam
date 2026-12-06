import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, parseISO, startOfWeek, subDays } from 'date-fns'
import { Ban, CalendarCheck2, CheckCircle2, Clock, Coins, Inbox, Store, Users, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { compactPKR, formatPKR } from '@/lib/utils'
import type { Commission, EventRow } from '@/lib/types'
import { StatusBadge } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, EmptyState, ListSkeleton, PageHeader, StatCard, Tabs } from '@/components/ui/misc'
import { Select } from '@/components/ui/form'
import { t } from '@/lib/i18n'

export function useAdminData() {
  return useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const [ev, com, users, vendors] = await Promise.all([
        supabase.from('events').select('*, event_categories(name, slug)').order('created_at', { ascending: false }),
        supabase.from('platform_commissions').select('*, vendors(business_name), events(order_code, title, event_date, event_category_id)'),
        supabase.rpc('admin_list_users'),
        supabase.from('vendors').select('id, business_name, status'),
      ])
      if (ev.error) throw ev.error
      return {
        events: (ev.data ?? []) as EventRow[],
        commissions: (com.data ?? []) as Commission[],
        users: (users.data ?? []) as { id: string; roles: string[] }[],
        vendors: (vendors.data ?? []) as { id: string; business_name: string; status: string }[],
      }
    },
  })
}

type Gran = 'day' | 'week' | 'month' | 'year'
const keyFor = (d: string, g: Gran) => {
  const dt = parseISO(d)
  if (g === 'day') return format(dt, 'yyyy-MM-dd')
  if (g === 'week') return format(startOfWeek(dt, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  if (g === 'month') return format(dt, 'yyyy-MM')
  return format(dt, 'yyyy')
}
const labelFor = (k: string, g: Gran) => g === 'day' || g === 'week' ? format(parseISO(k), 'dd MMM') : g === 'month' ? format(parseISO(k + '-01'), 'MMM yy') : k

// CSS variables so the charts follow the light/dark theme
const GOLD = 'var(--color-gold)', INK = 'var(--color-ink)', SAGE = '#7d9a8b'

export default function AdminHome() {
  const { data, isLoading } = useAdminData()
  const [gran, setGran] = useState<Gran>('month')
  const [range, setRange] = useState('365')

  const stats = useMemo(() => {
    if (!data) return null
    const ev = data.events
    const live = data.commissions.filter((c) => c.status !== 'void')
    return {
      customers: data.users.filter((u) => u.roles.includes('customer')).length,
      vendors: data.vendors.filter((v) => v.status === 'approved').length,
      pendingVendors: data.vendors.filter((v) => v.status === 'pending').length,
      requests: ev.filter((e) => e.status !== 'draft').length,
      pending: ev.filter((e) => ['submitted', 'under_review', 'awaiting_quotes', 'quotation_received', 'awaiting_customer_approval'].includes(e.status)).length,
      confirmed: ev.filter((e) => ['confirmed', 'in_progress'].includes(e.status)).length,
      completed: ev.filter((e) => e.status === 'completed').length,
      cancelled: ev.filter((e) => e.status === 'cancelled' || e.status === 'rejected').length,
      gross: live.reduce((s, c) => s + Number(c.gross_amount), 0),
      commission: live.reduce((s, c) => s + Number(c.commission_amount), 0),
      earned: live.filter((c) => c.status === 'earned').reduce((s, c) => s + Number(c.commission_amount), 0),
      vendorShare: live.reduce((s, c) => s + Number(c.vendor_share), 0),
    }
  }, [data])

  const series = useMemo(() => {
    if (!data) return []
    const since = format(subDays(new Date(), Number(range)), 'yyyy-MM-dd')
    const m = new Map<string, { gross: number; commission: number; vendor: number }>()
    for (const c of data.commissions) {
      if (c.status === 'void' || c.created_at.slice(0, 10) < since) continue
      const k = keyFor(c.created_at, gran)
      const cur = m.get(k) ?? { gross: 0, commission: 0, vendor: 0 }
      cur.gross += Number(c.gross_amount); cur.commission += Number(c.commission_amount); cur.vendor += Number(c.vendor_share)
      m.set(k, cur)
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ label: labelFor(k, gran), ...v }))
  }, [data, gran, range])

  const categories = useMemo(() => {
    if (!data) return []
    const m = new Map<string, number>()
    data.events.filter((e) => e.status !== 'draft').forEach((e) => { const n = e.event_categories?.name ?? t('Other'); m.set(n, (m.get(n) ?? 0) + 1) })
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8)
  }, [data])

  const topVendors = useMemo(() => {
    if (!data) return []
    const m = new Map<string, { name: string; gross: number; orders: number }>()
    data.commissions.filter((c) => c.status !== 'void').forEach((c) => {
      const cur = m.get(c.vendor_id) ?? { name: c.vendors?.business_name ?? t('Vendor'), gross: 0, orders: 0 }
      cur.gross += Number(c.gross_amount); cur.orders += 1; m.set(c.vendor_id, cur)
    })
    return [...m.values()].sort((a, b) => b.gross - a.gross).slice(0, 5)
  }, [data])

  if (isLoading || !stats) return <div><PageHeader title={t('Dashboard')} /><ListSkeleton rows={6} /></div>
  const latest = data!.events.filter((e) => e.status !== 'draft').slice(0, 6)

  return (
    <div className="space-y-6">
      <PageHeader title={t('Dashboard')} subtitle={t('Platform overview · all amounts in PKR')} action={<Button asChild><Link to="/admin/requests">{t('Review requests')}</Link></Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label={t('Customers')} value={stats.customers} icon={<Users />} />
        <StatCard label={t('Active vendors')} value={stats.vendors} hint={stats.pendingVendors ? t('{n} awaiting approval', { n: stats.pendingVendors }) : undefined} icon={<Store />} />
        <StatCard label={t('Event requests')} value={stats.requests} icon={<Inbox />} tone="info" />
        <StatCard label={t('Pending requests')} value={stats.pending} icon={<Clock />} tone="warning" />
        <StatCard label={t('Confirmed bookings')} value={stats.confirmed} icon={<CalendarCheck2 />} tone="success" />
        <StatCard label={t('Completed events')} value={stats.completed} icon={<CheckCircle2 />} tone="success" />
        <StatCard label={t('Cancelled')} value={stats.cancelled} icon={<Ban />} tone="danger" />
        <StatCard label={t('Gross booking value')} value={compactPKR(stats.gross)} hint={t('Confirmed orders (not INTEZAAM income)')} icon={<Coins />} />
        <StatCard label={t('Platform revenue (10%)')} value={compactPKR(stats.commission)} hint={t('{amount} collected', { amount: formatPKR(stats.earned) })} icon={<Wallet />} tone="gold" />
        <StatCard label={t('Vendor earnings (90%)')} value={compactPKR(stats.vendorShare)} icon={<Store />} />
      </div>

      <Card>
        <CardHeader title={t('Revenue analytics')} subtitle={t('Gross booking value vs INTEZAAM’s 10% commission, by confirmation date')}
          action={<div className="flex flex-wrap gap-2">
            <Select value={range} onChange={(e) => setRange(e.target.value)} className="h-8 w-36 text-xs">
              <option value="7">{t('Last 7 days')}</option><option value="30">{t('Last 30 days')}</option><option value="90">{t('Last 90 days')}</option><option value="365">{t('Last 12 months')}</option><option value="3650">{t('All time')}</option>
            </Select>
            <Tabs value={gran} onChange={setGran} tabs={[{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }, { value: 'year', label: 'Yearly' }]} />
          </div>} />
        <div className="h-80 p-4">
          {series.length === 0 ? <EmptyState icon={<Wallet />} title={t('No confirmed bookings in this period')} text={t('Revenue appears here once customers approve vendor quotations.')} /> : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ left: 8, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={INK} stopOpacity={0.18} /><stop offset="100%" stopColor={INK} stopOpacity={0} /></linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={GOLD} stopOpacity={0.35} /><stop offset="100%" stopColor={GOLD} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-line)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--color-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => compactPKR(Number(v))} tick={{ fontSize: 12, fill: 'var(--color-muted)' }} axisLine={false} tickLine={false} width={84} />
                <Tooltip formatter={(v) => formatPKR(Number(v))} contentStyle={{ borderRadius: 10, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-ink)', fontSize: 13 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="gross" name={t('Gross booking value')} stroke={INK} fill="url(#g1)" strokeWidth={2} />
                <Area type="monotone" dataKey="vendor" name={t('Vendor payouts (90%)')} stroke={SAGE} fill="none" strokeWidth={1.5} strokeDasharray="4 4" />
                <Area type="monotone" dataKey="commission" name={t('INTEZAAM commission (10%)')} stroke={GOLD} fill="url(#g2)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('Most popular event categories')} />
          <div className="h-72 p-4">
            {categories.length === 0 ? <EmptyState title={t('No requests yet')} /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categories} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid stroke="var(--color-line)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: 'var(--color-ink-soft)' }} axisLine={false} tickLine={false} width={120} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-ink)', fontSize: 13 }} />
                  <Bar dataKey="count" name={t('Requests')} fill={GOLD} radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title={t('Best-performing vendors')} subtitle={t('By confirmed booking value')} />
          {topVendors.length === 0 ? <EmptyState title={t('No confirmed bookings yet')} /> : (
            <div className="divide-y divide-line">
              {topVendors.map((v, i) => (
                <div key={v.name} className="flex items-center gap-4 px-5 py-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-cream text-sm font-semibold text-gold-dark">{i + 1}</span>
                  <div className="flex-1"><p className="text-sm font-medium">{v.name}</p><p className="text-xs text-muted">{t('{n} bookings', { n: v.orders })}</p></div>
                  <div className="text-end"><p className="text-sm font-semibold">{formatPKR(v.gross)}</p><p className="text-xs text-muted">{t('{amount} commission', { amount: formatPKR(v.gross * 0.1) })}</p></div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title={t('Latest requests')} action={<Button asChild variant="link" size="sm"><Link to="/admin/requests">{t('View all')}</Link></Button>} />
        {latest.length === 0 ? <EmptyState icon={<Inbox />} title={t('No requests yet')} /> : (
          <div className="divide-y divide-line">
            {latest.map((e) => (
              <Link key={e.id} to={`/admin/requests/${e.id}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-cream/50">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{e.title}</p><p className="text-xs text-muted">{e.order_code} · {e.event_categories?.name && t(e.event_categories.name)} · {t('{n} guests', { n: e.guest_count })}</p></div>
                <div className="flex items-center gap-3"><span className="hidden text-sm sm:block">{formatPKR(e.final_amount ?? e.estimated_total)}</span><StatusBadge status={e.status} admin /></div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
