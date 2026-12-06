import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Inbox } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { fmtDate, type Tone } from '@/lib/utils'
import type { Assignment, EventRow } from '@/lib/types'
import { Badge, Card, EmptyState, ListSkeleton, PageHeader, Tabs } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

export type VendorAssignment = Assignment & { events: EventRow | null }

export const assignmentLabel: Record<Assignment['status'], [Tone, string]> = {
  invited: ['warning', 'New request'], accepted: ['info', 'Accepted · quote due'], declined: ['neutral', 'Declined'],
  quoted: ['gold', 'Quote submitted'], selected: ['success', 'Booked'], not_selected: ['neutral', 'Not selected'],
}

export function useVendorAssignments() {
  const { vendor } = useAuth()
  return useQuery({
    queryKey: ['vendor-assignments', vendor?.id],
    enabled: !!vendor && vendor.status === 'approved',
    queryFn: async () => {
      const { data, error } = await supabase.from('vendor_assignments')
        .select('*, events(*, event_categories(name, slug))').eq('vendor_id', vendor!.id).order('created_at', { ascending: false })
      if (error) throw error
      return data as VendorAssignment[]
    },
  })
}

export function AssignmentRow({ a }: { a: VendorAssignment }) {
  const e = a.events
  if (!e) return null
  const [tone, label] = assignmentLabel[a.status]
  return (
    <Link to={`/vendor/requests/${e.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-cream/40">
      <div className="hidden size-12 shrink-0 flex-col items-center justify-center rounded-lg bg-cream text-ink sm:flex">
        <span className="text-[10px] uppercase text-muted">{fmtDate(e.event_date).split(' ')[1]}</span>
        <span className="text-lg font-semibold leading-none">{fmtDate(e.event_date).split(' ')[0]}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{e.title}</p>
        <p className="text-xs text-muted">{e.order_code} · {e.event_categories?.name && t(e.event_categories.name)} · {e.city} · {t('{n} guests', { n: e.guest_count })}</p>
      </div>
      <Badge tone={tone}>{label}</Badge>
      <ChevronRight className="size-4 text-muted" />
    </Link>
  )
}

export default function VendorRequests() {
  const { data = [], isLoading } = useVendorAssignments()
  const [tab, setTab] = useState<'open' | 'booked' | 'closed'>('open')
  const groups = {
    open: data.filter((a) => ['invited', 'accepted', 'quoted'].includes(a.status)),
    booked: data.filter((a) => a.status === 'selected'),
    closed: data.filter((a) => ['declined', 'not_selected'].includes(a.status)),
  }
  return (
    <div>
      <PageHeader title={t('Event requests')} subtitle={t('Requests the INTEZAAM team has shared with you')} />
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[
        { value: 'open', label: 'Open', count: groups.open.length }, { value: 'booked', label: 'Booked', count: groups.booked.length }, { value: 'closed', label: 'Closed' },
      ]} />
      <Card>
        {isLoading ? <ListSkeleton /> : groups[tab].length === 0 ? <EmptyState icon={<Inbox />} title={t('Nothing here yet')} text={t('You’ll be notified as soon as a new event request is shared with you.')} /> : (
          <div className="divide-y divide-line">{groups[tab].map((a) => <AssignmentRow key={a.id} a={a} />)}</div>
        )}
      </Card>
    </div>
  )
}
