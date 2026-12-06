import { useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import * as DM from '@radix-ui/react-dropdown-menu'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3, CalendarHeart, ClipboardList, Home, LayoutGrid, LogOut, Menu, MessageSquare, Package, Sparkles,
  Store, User, Users, Wallet, X, Inbox, Wand2,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { ConversationSummary, Role } from '@/lib/types'
import { Logo } from '../brand'
import { NotificationBell } from './NotificationBell'
import { PrefSwitches } from '../PrefSwitches'
import { currentLang, t } from '@/lib/i18n'

interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; end?: boolean; badge?: 'messages' }

const NAV: Record<Role, NavItem[]> = {
  customer: [
    { to: '/app', label: 'Overview', icon: Home, end: true },
    { to: '/app/explore', label: 'Explore events', icon: LayoutGrid },
    { to: '/app/plan', label: 'Plan an event', icon: CalendarHeart },
    { to: '/app/assistant', label: 'AI planner', icon: Wand2 },
    { to: '/app/orders', label: 'My bookings', icon: ClipboardList },
    { to: '/messages', label: 'Messages', icon: MessageSquare, badge: 'messages' },
    { to: '/profile', label: 'Profile', icon: User },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: BarChart3, end: true },
    { to: '/admin/requests', label: 'Event requests', icon: Inbox },
    { to: '/admin/vendors', label: 'Vendors', icon: Store },
    { to: '/admin/customers', label: 'Customers', icon: Users },
    { to: '/admin/catalog', label: 'Catalog', icon: Package },
    { to: '/admin/finance', label: 'Finance', icon: Wallet },
    { to: '/messages', label: 'Messages', icon: MessageSquare, badge: 'messages' },
    { to: '/profile', label: 'Profile', icon: User },
  ],
  vendor: [
    { to: '/vendor', label: 'Overview', icon: Home, end: true },
    { to: '/vendor/requests', label: 'Event requests', icon: Inbox },
    { to: '/vendor/earnings', label: 'Earnings', icon: Wallet },
    { to: '/vendor/profile', label: 'Business profile', icon: Sparkles },
    { to: '/messages', label: 'Messages', icon: MessageSquare, badge: 'messages' },
    { to: '/profile', label: 'Account', icon: User },
  ],
}

export function useUnreadMessages() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['conversations', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_conversations')
      if (error) throw error
      return data as ConversationSummary[]
    },
    refetchInterval: 60_000,
  })
}

export function DashboardLayout() {
  const { primaryRole, profile, signOut, user, vendor } = useAuth()
  const [open, setOpen] = useState(false)
  const drawerFrom = currentLang() === 'ur' ? 280 : -280 // slide in from the start edge (right in Urdu)
  const location = useLocation()
  const navigate = useNavigate()
  const role: Role = primaryRole ?? 'customer'
  const { data: convs = [] } = useUnreadMessages()
  const unreadMsgs = convs.reduce((s, c) => s + Number(c.unread), 0)
  const name = profile?.full_name || user?.email || ''
  const roleLabel = role === 'admin' ? t('Administrator') : role === 'vendor' ? (vendor?.business_name ?? t('Vendor')) : t('Customer')

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo to={role === 'admin' ? '/admin' : role === 'vendor' ? '/vendor' : '/app'} />
        <button className="rounded-md p-1 text-muted lg:hidden" onClick={() => setOpen(false)}><X className="size-5" /></button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {NAV[role].map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setOpen(false)}
            className={({ isActive }) => cn('flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors',
              isActive ? 'bg-ink text-ivory' : 'text-ink-soft hover:bg-cream hover:text-ink')}>
            <item.icon className="size-[18px]" />
            <span className="flex-1">{t(item.label)}</span>
            {item.badge === 'messages' && unreadMsgs > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] font-semibold text-ink">{unreadMsgs}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="m-3 rounded-xl border border-line bg-cream/60 p-3">
        <p className="urdu text-center text-lg text-gold" style={{ lineHeight: 1.6 }}>ہر تقریب، بہترین انتظام</p>
        <p className="text-center text-[11px] text-muted">{t('Every event, perfectly arranged')}</p>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-ivory">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-line bg-surface lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-night/30 lg:hidden" onClick={() => setOpen(false)} />
            <motion.aside initial={{ x: drawerFrom }} animate={{ x: 0 }} exit={{ x: drawerFrom }} transition={{ type: 'tween', duration: 0.2 }} className="fixed inset-y-0 start-0 z-50 w-64 bg-surface lg:hidden">{sidebar}</motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="lg:ps-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-ivory/85 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-1.5 text-ink-soft hover:bg-cream lg:hidden" onClick={() => setOpen(true)} aria-label={t('Open menu')}><Menu className="size-5" /></button>
          <div className="flex-1" />
          <PrefSwitches compact className="me-1" />
          <NotificationBell />
          <DM.Root>
            <DM.Trigger className="flex items-center gap-2.5 rounded-lg py-1 ps-1 pe-2 hover:bg-cream focus:outline-none">
              <span className="flex size-8 items-center justify-center overflow-hidden rounded-full bg-ink text-xs font-semibold text-ivory">
                {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="size-full object-cover" /> : (name[0] ?? '?').toUpperCase()}
              </span>
              <span className="hidden text-start sm:block">
                <span className="block max-w-[160px] truncate text-[13px] font-medium leading-tight">{name}</span>
                <span className="block max-w-[160px] truncate text-[11px] text-muted">{roleLabel}</span>
              </span>
            </DM.Trigger>
            <DM.Portal>
              <DM.Content align="end" sideOffset={8} className="z-50 w-52 rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow-lift)]">
                <DM.Item onSelect={() => navigate('/profile')} className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none hover:bg-cream focus:bg-cream"><User className="size-4" />{t('Profile')}</DM.Item>
                <DM.Item onSelect={() => navigate('/messages')} className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none hover:bg-cream focus:bg-cream"><MessageSquare className="size-4" />{t('Messages')}</DM.Item>
                <DM.Separator className="my-1 h-px bg-line" />
                <DM.Item onSelect={async () => { await signOut(); navigate('/') }} className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-danger outline-none hover:bg-danger/5 focus:bg-danger/5"><LogOut className="size-4" />{t('Sign out')}</DM.Item>
              </DM.Content>
            </DM.Portal>
          </DM.Root>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  )
}
