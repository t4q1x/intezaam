import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MessageSquare, Search, Users } from 'lucide-react'
import { rpc, supabase } from '@/lib/supabase'
import { fmtDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { Badge, Card, EmptyState, ListSkeleton, PageHeader, Table, Td, Th } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

interface UserRow { id: string; full_name: string; email: string | null; phone: string | null; city: string | null; roles: string[]; created_at: string; order_count: number }

export default function Customers() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const { data = [], isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => { const { data, error } = await supabase.rpc('admin_list_users'); if (error) throw error; return data as UserRow[] },
  })
  const rows = data.filter((u) => u.roles.includes('customer') && (!q || [u.full_name, u.email, u.phone, u.city].some((x) => x?.toLowerCase().includes(q.toLowerCase()))))
  return (
    <div>
      <PageHeader title={t('Customers')} subtitle={t('{n} registered customers', { n: data.filter((u) => u.roles.includes('customer')).length })} />
      <Card>
        <div className="border-b border-line p-4"><div className="relative max-w-sm"><Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search name, email, phone…')} className="ps-9" /></div></div>
        {isLoading ? <ListSkeleton /> : rows.length === 0 ? <EmptyState icon={<Users />} title={t('No customers yet')} /> : (
          <Table>
            <thead><tr><Th>{t('Name')}</Th><Th>{t('Email')}</Th><Th>{t('Phone')}</Th><Th>{t('City')}</Th><Th className="text-end">{t('Orders')}</Th><Th>{t('Joined')}</Th><Th /></tr></thead>
            <tbody>{rows.map((u) => (
              <tr key={u.id}>
                <Td className="font-medium">{u.full_name || '—'} {u.roles.includes('admin') && <Badge tone="gold">{t('admin')}</Badge>}</Td>
                <Td>{u.email}</Td><Td>{u.phone ?? '—'}</Td><Td>{u.city ?? '—'}</Td>
                <Td className="text-end">{u.order_count}</Td><Td className="text-xs text-muted">{fmtDate(u.created_at)}</Td>
                <Td className="text-end"><Button size="sm" variant="ghost" onClick={async () => {
                  try { const id = await rpc<string>('start_conversation', { p_other: u.id, p_subject: `INTEZAAM · ${u.full_name}` }); navigate(`/messages?c=${id}`) } catch (err) { toast.error((err as Error).message) }
                }}><MessageSquare />{t('Message')}</Button></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
