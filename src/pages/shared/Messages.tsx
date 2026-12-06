import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, MessageSquare, Plus, Send } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { rpc, supabase } from '@/lib/supabase'
import { ago, cn, fmtDateTime } from '@/lib/utils'
import type { ConversationSummary, Message } from '@/lib/types'
import { useUnreadMessages } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/form'
import { Badge, Card, EmptyState, ListSkeleton, PageHeader } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

export default function Messages() {
  const { user, primaryRole } = useAuth()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const active = params.get('c')
  const { data: convs = [], isLoading } = useUnreadMessages()
  const current = convs.find((c) => c.id === active) ?? null

  // Live updates: any new message visible to me (RLS-filtered) refreshes the list and the open thread.
  useEffect(() => {
    if (!user) return
    const ch = supabase.channel(`messages-${user.id}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const m = payload.new as Message
        qc.invalidateQueries({ queryKey: ['conversations', user.id] })
        qc.setQueryData<Message[]>(['messages', m.conversation_id], (old) => (old && !old.some((x) => x.id === m.id) ? [...old, m] : old))
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [user, qc])

  async function newToTeam() {
    try { const id = await rpc<string>('start_conversation', { p_subject: t('Message to INTEZAAM') }); await qc.invalidateQueries({ queryKey: ['conversations', user?.id] }); setParams({ c: id }) }
    catch (err) { toast.error((err as Error).message) }
  }

  return (
    <div>
      <PageHeader title={t('Messages')} subtitle={t('Conversations about your events')} action={primaryRole !== 'admin' && <Button variant="outline" onClick={newToTeam}><Plus />{t('Contact INTEZAAM team')}</Button>} />
      <Card className="grid h-[calc(100vh-220px)] min-h-[480px] overflow-hidden md:grid-cols-[320px_1fr]">
        <div className={cn('flex min-h-0 flex-col border-e border-line', active && 'hidden md:flex')}>
          {isLoading ? <ListSkeleton /> : convs.length === 0 ? <EmptyState icon={<MessageSquare />} title={t('No conversations yet')} text={t('Conversations start automatically when you submit an event request.')} /> : (
            <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
              {convs.map((c) => (
                <button key={c.id} onClick={() => setParams({ c: c.id })} className={cn('block w-full border-b border-line/70 px-4 py-3 text-start hover:bg-cream/50', c.id === active && 'bg-cream')}>
                  <div className="flex items-center justify-between gap-2">
                    <p className={cn('truncate text-sm', Number(c.unread) > 0 ? 'font-semibold' : 'font-medium')}>{c.subject}</p>
                    {Number(c.unread) > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] font-semibold text-ink">{c.unread}</span>}
                  </div>
                  <p className="truncate text-xs text-muted">{otherNames(c, user?.id)}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-soft">{c.last_body ?? t('No messages yet')}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{ago(c.last_message_at)}</p>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={cn('flex min-h-0 flex-col', !active && 'hidden md:flex')}>
          {current ? <Thread conv={current} onBack={() => setParams({})} /> : (
            <div className="flex flex-1 items-center justify-center"><EmptyState icon={<MessageSquare />} title={active ? t('Conversation not found') : t('Select a conversation')} /></div>
          )}
        </div>
      </Card>
    </div>
  )
}

function otherNames(c: ConversationSummary, me?: string) {
  const others = (c.members ?? []).filter((m) => m.id !== me)
  const admins = others.filter((m) => m.role === 'admin').length
  const named = others.filter((m) => m.role !== 'admin').map((m) => m.name || m.role)
  return [...named, ...(admins ? ['INTEZAAM team'] : [])].join(', ') || 'Just you'
}

function Thread({ conv, onBack }: { conv: ConversationSummary; onBack: () => void }) {
  const { user, primaryRole } = useAuth()
  const qc = useQueryClient()
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const { data: msgs = [], isLoading } = useQuery({
    queryKey: ['messages', conv.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('messages').select('*').eq('conversation_id', conv.id).order('created_at').limit(500)
      if (error) throw error
      return data as Message[]
    },
  })
  const members = new Map((conv.members ?? []).map((m) => [m.id, m]))

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, conv.id])
  useEffect(() => {
    if (Number(conv.unread) > 0 || msgs.length) {
      rpc('mark_conversation_read', { p_conv: conv.id }).then(() => qc.invalidateQueries({ queryKey: ['conversations', user?.id] })).catch(() => {})
    }
  }, [conv.id, msgs.length]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    const text = body.trim()
    if (!text) return
    if (text.length > 4000) return toast.error(t('Message is too long'))
    setSending(true)
    const { data, error } = await supabase.from('messages').insert({ conversation_id: conv.id, sender_id: user!.id, body: text }).select().single()
    setSending(false)
    if (error) return toast.error(error.message)
    setBody('')
    qc.setQueryData<Message[]>(['messages', conv.id], (old) => (old?.some((x) => x.id === data.id) ? old : [...(old ?? []), data as Message]))
    qc.invalidateQueries({ queryKey: ['conversations', user?.id] })
  }
  const orderLink = conv.event_id && (primaryRole === 'admin' ? `/admin/requests/${conv.event_id}` : primaryRole === 'vendor' ? `/vendor/requests/${conv.event_id}` : `/app/orders/${conv.event_id}`)

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button className="md:hidden" onClick={onBack} aria-label={t('Back')}><ArrowLeft className="size-5" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{conv.subject}</p>
          <p className="truncate text-xs text-muted">{otherNames(conv, user?.id)}</p>
        </div>
        {orderLink && <Button asChild size="sm" variant="outline"><Link to={orderLink}>{t('View order')}</Link></Button>}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-cream/30 p-4 scrollbar-thin">
        {isLoading ? <ListSkeleton rows={3} /> : msgs.length === 0 ? <p className="py-10 text-center text-sm text-muted">{t('No messages yet. Say salaam 👋')}</p> : msgs.map((m) => {
          const mine = m.sender_id === user?.id
          const who = members.get(m.sender_id)
          return (
            <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm', mine ? 'rounded-ee-sm bg-ink text-ivory' : 'rounded-es-sm bg-surface text-ink')}>
                {!mine && <p className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-gold-dark">{who?.name || 'Member'}{who?.role === 'admin' && <Badge tone="gold" className="px-1.5 py-0 text-[10px]">INTEZAAM</Badge>}</p>}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={cn('mt-1 text-[10px]', mine ? 'text-ivory/50' : 'text-muted')}>{fmtDateTime(m.created_at)}</p>
              </div>
            </div>
          )
        })}
        <div ref={bottom} />
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send() }}>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('Write a message…')} className="min-h-[44px] flex-1 resize-none"
          rows={1} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <Button type="submit" size="icon" loading={sending} aria-label={t('Send')}><Send /></Button>
      </form>
    </>
  )
}
