import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as DM from '@radix-ui/react-dropdown-menu'
import { Bell, CheckCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { ago, cn } from '@/lib/utils'
import type { Notification } from '@/lib/types'
import { t } from '@/lib/i18n'

export function useNotifications() {
  const { user } = useAuth()
  const q = useQuery({
    queryKey: ['notifications', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)
      if (error) throw error
      return data as Notification[]
    },
  })
  return q
}

/** One live subscription per signed-in session (mounted by the bell in the top bar). */
function useNotificationRealtime() {
  const { user } = useAuth()
  const qc = useQueryClient()
  useEffect(() => {
    if (!user) return
    const ch = supabase
      .channel(`notif-${user.id}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload) => {
        const n = payload.new as Notification
        qc.invalidateQueries({ queryKey: ['notifications', user.id] })
        qc.invalidateQueries({ queryKey: ['conversations'] })
        if (n.type !== 'message' || !location.pathname.startsWith('/messages')) toast(n.title, { description: n.body ?? undefined })
        // refresh any order data on screen
        if (n.type !== 'message') qc.invalidateQueries({ predicate: (k) => ['events', 'event', 'admin-stats', 'vendor-assignments', 'vendor-money', 'vendor-earnings', 'finance', 'vendors', 'admin-users'].includes(String(k.queryKey[0])) })
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [user, qc])
}

export function NotificationBell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAuth()
  const { data = [] } = useNotifications()
  useNotificationRealtime()
  const unread = data.filter((n) => !n.is_read).length

  async function markAll() {
    await supabase.from('notifications').update({ is_read: true }).eq('is_read', false)
    qc.invalidateQueries({ queryKey: ['notifications', user?.id] })
  }
  async function open(n: Notification) {
    if (!n.is_read) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', n.id)
      qc.invalidateQueries({ queryKey: ['notifications', user?.id] })
    }
    if (n.link) navigate(n.link)
  }

  return (
    <DM.Root>
      <DM.Trigger className="relative flex size-9 items-center justify-center rounded-lg text-ink-soft hover:bg-cream focus:outline-none" aria-label={t('Notifications')}>
        <Bell className="size-[18px]" />
        {unread > 0 && <span className="absolute end-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-semibold text-ink">{unread > 9 ? '9+' : unread}</span>}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-[340px] overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">{t('Notifications')}</p>
            {unread > 0 && <button onClick={markAll} className="flex items-center gap-1 text-xs text-gold-dark hover:underline"><CheckCheck className="size-3.5" />{t('Mark all read')}</button>}
          </div>
          <div className="max-h-[380px] overflow-y-auto scrollbar-thin">
            {data.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted">{t('You\'re all caught up.')}</p>}
            {data.map((n) => (
              <DM.Item key={n.id} onSelect={() => open(n)} className={cn('flex cursor-pointer gap-3 border-b border-line/60 px-4 py-3 outline-none hover:bg-cream/60 focus:bg-cream/60', !n.is_read && 'bg-gold-light/15')}>
                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.is_read ? 'bg-transparent' : 'bg-gold')} />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink">{n.title}</p>
                  {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.body}</p>}
                  <p className="mt-1 text-[11px] text-muted/80">{ago(n.created_at)}</p>
                </div>
              </DM.Item>
            ))}
          </div>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  )
}
