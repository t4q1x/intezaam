import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Inbox, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { adminStatusLabel, fmtDate, formatPKR } from '@/lib/utils'
import type { EventRow, EventStatus } from '@/lib/types'
import { PaymentBadge, StatusBadge } from '@/components/brand'
import { Input, Select } from '@/components/ui/form'
import { Card, EmptyState, ListSkeleton, PageHeader, Table, Td, Th } from '@/components/ui/misc'

type Row = EventRow & {
  profiles: { full_name: string } | null
  event_items: { count: number }[]
  custom_requirements: { count: number }[]
  vendor_assignments: { status: string; vendors: { business_name: string } | null }[]
}

export default function Requests() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | 'open' | EventStatus>('open')
  const { data = [], isLoading } = useQuery({
    queryKey: ['events', 'admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('events')
        .select('*, event_categories(name, slug), profiles(full_name), event_items(count), custom_requirements(count), vendor_assignments(status, vendors(business_name))')
        .neq('status', 'draft').order('created_at', { ascending: false })
      if (error) throw error
      return data as Row[]
    },
  })
  const rows = useMemo(() => data.filter((e) => {
    if (status === 'open' && ['completed', 'cancelled', 'rejected'].includes(e.status)) return false
    if (status !== 'all' && status !== 'open' && e.status !== status) return false
    const s = q.trim().toLowerCase()
    return !s || [e.order_code, e.title, e.city, e.profiles?.full_name].some((x) => x?.toLowerCase().includes(s))
  }), [data, q, status])

  return (
    <div>
      <PageHeader title="Event requests" subtitle={`${data.length} total requests`} />
      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID, customer, city…" className="pl-9" /></div>
          <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="sm:w-60">
            <option value="open">Open requests</option><option value="all">All statuses</option>
            {Object.entries(adminStatusLabel).filter(([k]) => k !== 'draft').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        {isLoading ? <ListSkeleton /> : rows.length === 0 ? <EmptyState icon={<Inbox />} title="No requests match" /> : (
          <Table>
            <thead><tr>
              <Th>Order</Th><Th>Customer</Th><Th>Event</Th><Th>Date</Th><Th>Location</Th><Th className="text-right">Estimate</Th>
              <Th className="text-right">Items</Th><Th>Vendors</Th><Th>Status</Th><Th>Payment</Th><Th>Created</Th>
            </tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="cursor-pointer hover:bg-cream/40" onClick={() => navigate(`/admin/requests/${e.id}`)}>
                  <Td><Link to={`/admin/requests/${e.id}`} className="font-medium text-gold-dark hover:underline" onClick={(ev) => ev.stopPropagation()}>{e.order_code}</Link></Td>
                  <Td>{e.profiles?.full_name || '—'}</Td>
                  <Td><p className="max-w-[180px] truncate">{e.title}</p><p className="text-xs text-muted">{e.event_categories?.name}</p></Td>
                  <Td className="whitespace-nowrap">{fmtDate(e.event_date)}</Td>
                  <Td>{e.city}</Td>
                  <Td className="text-right"><p>{formatPKR(e.estimated_total)}</p>{e.budget && <p className="text-xs text-muted">budget {formatPKR(e.budget)}</p>}</Td>
                  <Td className="text-right">{(e.event_items[0]?.count ?? 0) + (e.custom_requirements[0]?.count ?? 0)}</Td>
                  <Td><p className="max-w-[160px] truncate text-xs">{e.vendor_assignments.map((a) => a.vendors?.business_name.replace(' (Demo)', '')).join(', ') || <span className="text-muted">None</span>}</p></Td>
                  <Td><StatusBadge status={e.status} admin /></Td>
                  <Td>{e.final_amount ? <PaymentBadge status={e.payment_status} /> : <span className="text-xs text-muted">—</span>}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted">{fmtDate(e.created_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
