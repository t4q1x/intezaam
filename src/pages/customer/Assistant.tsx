import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { ArrowRight, Bot, Info, Lightbulb, Sparkles, Wand2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useEventCategories } from '@/lib/queries'
import { cn, formatPKR, unitShort } from '@/lib/utils'
import type { PricingUnit } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Badge, Card, CardHeader, PageHeader, Skeleton } from '@/components/ui/misc'
import { AI_HANDOFF_KEY, type PlannerPackage } from './Builder'
import { t } from '@/lib/i18n'

interface PlanItem { service_id: string; name: string; category: string; pricing_unit: PricingUnit; unit_price: number; quantity: number; line_total: number; reason: string }
interface Plan {
  source: 'ai' | 'rules'; summary: string; tips: string[]; items: PlanItem[]; total: number; guests: number; budget: number | null
  meal_type: string | null; event_slug: string; event_category_id: string | null; within_budget: boolean | null; disclaimer: string
}

const EXAMPLES = [
  'I want to arrange a Nikkah ceremony for 100 people in a budget of ₨150,000.',
  'Mehndi night for 200 guests with lots of lights and dhol, budget 4 lac',
  'Birthday party for my son, 40 guests, fast food, around 80k',
  'Quran Khwani for 60 people at home, simple and respectful',
]

export default function Assistant() {
  const navigate = useNavigate()
  const { data: cats = [] } = useEventCategories()
  const [prompt, setPrompt] = useState('')
  const [form, setForm] = useState({ event_slug: '', guests: '', budget: '' })
  const [plan, setPlan] = useState<Plan | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(text = prompt) {
    if (text.trim().length < 5 && !form.event_slug) return toast.error(t('Describe your event, or choose an event type'))
    setBusy(true); setPlan(null)
    const { data, error } = await supabase.functions.invoke('ai-planner', {
      body: { prompt: text, event_slug: form.event_slug || undefined, guests: Number(form.guests) || undefined, budget: Number(form.budget) || undefined },
    })
    setBusy(false)
    if (error || data?.error) return toast.error(data?.error ?? t('The planner is unavailable right now. Please try again.'))
    setPlan(data as Plan)
  }

  function useInBuilder() {
    if (!plan) return
    const pkg: PlannerPackage = { event_category_id: plan.event_category_id, guests: plan.guests, budget: plan.budget, meal_type: plan.meal_type,
      items: plan.items.map((i) => ({ service_id: i.service_id, quantity: i.quantity })) }
    sessionStorage.setItem(AI_HANDOFF_KEY, JSON.stringify(pkg))
    navigate('/app/plan?from=ai')
  }

  return (
    <div>
      <PageHeader title={t('AI event planner')} subtitle={t('Describe your event and budget — get a suggested package built from real INTEZAAM prices.')} />
      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="h-fit p-5">
          <Field label={t('Tell us about your event')}>
            <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} className="min-h-[120px]" maxLength={2000}
              placeholder={t('e.g. I want to arrange a Nikkah ceremony for 100 people in a budget of ₨150,000')} />
          </Field>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Field label={t('Event')}><Select value={form.event_slug} onChange={(e) => setForm({ ...form, event_slug: e.target.value })}><option value="">{t('Auto')}</option>{cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</Select></Field>
            <Field label={t('Guests')}><Input type="number" min={1} value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} placeholder={t('Auto')} /></Field>
            <Field label={t('Budget ₨')}><Input type="number" min={0} value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder={t('Auto')} /></Field>
          </div>
          <Button className="mt-4 w-full" size="lg" onClick={() => run()} loading={busy}><Wand2 />{t('Suggest a package')}</Button>
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{t('Try an example')}</p>
            <div className="space-y-2">
              {EXAMPLES.map((ex) => (
                <button key={ex} onClick={() => { setPrompt(ex); run(ex) }} className="w-full rounded-lg border border-line px-3 py-2 text-start text-[13px] text-ink-soft hover:border-gold hover:bg-cream/50">{ex}</button>
              ))}
            </div>
          </div>
        </Card>

        <div>
          {busy && <Card className="space-y-3 p-6"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-4 w-3/4" />{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</Card>}
          {!busy && !plan && (
            <Card className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-gold-light/50 text-gold-dark"><Bot className="size-7" /></span>
              <p className="mt-4 font-medium">{t('Your suggested package will appear here')}</p>
              <p className="mt-1 max-w-sm text-sm text-muted">{t('The planner understands event type, guest count and budget, and uses the current catalog to estimate costs.')}</p>
            </Card>
          )}
          {plan && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <Card>
                <CardHeader title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-gold" />{t('Suggested package')}</span>}
                  subtitle={plan.summary}
                  action={<Badge tone="gold">{plan.source === 'ai' ? t('AI suggestion') : t('Smart suggestion')}</Badge>} />
                <div className="divide-y divide-line">
                  {plan.items.map((i) => (
                    <div key={i.service_id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium">{i.name}</p>
                        <p className="text-xs text-muted">{i.reason}</p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="font-medium">{formatPKR(i.line_total)}</p>
                        <p className="text-xs text-muted">{i.quantity.toLocaleString()} {unitShort[i.pricing_unit]} × {formatPKR(i.unit_price)}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line bg-cream/40 px-5 py-4">
                  <div>
                    <p className="text-xs text-muted">{t('Estimated total for {n} guests', { n: plan.guests })}</p>
                    <p className="text-2xl font-semibold">{formatPKR(plan.total)}</p>
                    {plan.budget && <p className={cn('text-xs', plan.within_budget ? 'text-success' : 'text-danger')}>{plan.within_budget ? t('Within your budget of {amount}', { amount: formatPKR(plan.budget) }) : t('{over} above your budget of {amount}', { over: formatPKR(plan.total - plan.budget), amount: formatPKR(plan.budget) })}</p>}
                  </div>
                  <Button size="lg" onClick={useInBuilder}>{t('Customise this package')} <ArrowRight /></Button>
                </div>
              </Card>
              {plan.tips.length > 0 && (
                <Card className="p-5">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Lightbulb className="size-4 text-gold" />{t('Tips to stay on budget')}</p>
                  <ul className="space-y-1.5 text-sm text-ink-soft">{plan.tips.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-gold" />{t}</li>)}</ul>
                </Card>
              )}
              <p className="flex items-start gap-2 text-xs text-muted"><Info className="mt-0.5 size-3.5 shrink-0" />{plan.disclaimer}</p>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}
