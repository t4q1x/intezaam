// INTEZAAM AI event planner.
// - Uses Claude when the ANTHROPIC_API_KEY secret is set on the Supabase project.
// - Otherwise (or if the AI call fails) uses a deterministic rule-based planner.
// Every price comes from the live catalog and all totals are recomputed here,
// so suggestions can never contain invented prices.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import { z } from 'npm:zod'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface Service {
  id: string; name: string; unit_price: number; pricing_unit: string; subcategory: string | null
  meal_types: string[]; is_available: boolean; category: string
}
interface Category { id: string; slug: string; name: string }
interface Line { service_id: string; quantity: number; reason?: string }

const EVENT_KEYWORDS: [string, RegExp][] = [
  ['nikkah', /nikk?ah|nikah|نکاح/i],
  ['mehndi', /mehndi|mehendi|mayun|مہندی/i],
  ['dholki', /dholki|dholak|ڈھولکی/i],
  ['mangni', /mangni|engage|منگنی/i],
  ['birthday', /birthday|b'?day|سالگرہ/i],
  ['dawat', /dawat|dinner party|get.?together|دعوت/i],
  ['funeral', /funeral|condolence|quran ?khwani|soyem|chehlum|janaza|تعزیت/i],
  ['wedding', /wedding|shadi|shaadi|baraat|barat|walima|valima|شادی/i],
]

function parsePrompt(prompt: string) {
  const out: { event_slug?: string; guests?: number; budget?: number; meal_type?: string } = {}
  for (const [slug, re] of EVENT_KEYWORDS) if (re.test(prompt)) { out.event_slug = slug; break }
  const g = prompt.match(/(\d{1,5})\s*(?:\+\s*)?(people|persons|guests|guest|log|afraad|mehman|pax)/i)
  if (g) out.guests = Number(g[1])
  const b = prompt.match(/(?:₨|rs\.?|pkr|rupees?)\s*([\d,.]+)\s*(k|lac|lakh|lakhs|crore)?|([\d,.]+)\s*(k|lac|lakh|lakhs|crore)?\s*(?:₨|rs|pkr|rupees|budget)/i)
  if (b) {
    const num = Number((b[1] ?? b[3]).replace(/,/g, ''))
    const unit = (b[2] ?? b[4] ?? '').toLowerCase()
    const mult = unit === 'k' ? 1_000 : unit.startsWith('la') ? 100_000 : unit === 'crore' ? 10_000_000 : 1
    if (num > 0) out.budget = Math.round(num * mult)
  }
  if (/hi.?tea/i.test(prompt)) out.meal_type = 'hi_tea'
  else if (/fast ?food|burger|pizza/i.test(prompt)) out.meal_type = 'fast_food'
  else if (/breakfast|nashta/i.test(prompt)) out.meal_type = 'breakfast'
  else if (/lunch/i.test(prompt)) out.meal_type = 'lunch'
  else if (/dinner/i.test(prompt)) out.meal_type = 'dinner'
  return out
}

// ---------- rule-based planner ----------
type Tpl = [string, (g: number) => number, string][]
const c = Math.ceil
const TEMPLATES: Record<string, Tpl> = {
  nikkah: [
    ['Nikkah stage', () => 1, 'Elegant focal point for the ceremony'],
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Round tables', (g) => c(g / 8), '8 guests per table'],
    ['Fresh floral decoration', () => 1, 'Florals for stage and seating'],
    ['Fairy lights', (g) => Math.max(2, c(g / 50)), 'Warm ambient lighting'],
    ['Sound system', () => 1, 'For the Nikkah khutba and announcements'],
    ['Wireless microphones', () => 2, 'For the Nikah Khwan and family'],
    ['Traditional dinner package', (g) => g, 'Biryani, qorma, naan, raita, kheer and drinks'],
    ['Waiters & serving staff', (g) => Math.max(2, c(g / 25)), 'About 1 waiter per 25 guests'],
    ['Entrance decoration', () => 1, 'Welcoming floral entrance'],
    ['Photography', () => 1, 'Capture the ceremony'],
  ],
  wedding: [
    ['Wedding stage', () => 1, 'Full stage with backdrop and florals'],
    ['Stage seating (bride & groom)', () => 1, 'Royal couch for the couple'],
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Round tables', (g) => c(g / 8), '8 guests per table'],
    ['VIP seating set', () => 2, 'For elders and close family'],
    ['LED decoration lights', (g) => Math.max(8, c(g / 20)), 'Uplighting across the venue'],
    ['Spotlights', () => 4, 'Stage lighting for photos'],
    ['Sound system', () => 1, 'Music and announcements'],
    ['Generator (20 kVA)', () => 6, 'Backup power for 6 hours'],
    ['Premium Pakistani package', (g) => g, 'Pulao, karahi, BBQ, naan, dessert and drinks'],
    ['Waiters & serving staff', (g) => Math.max(4, c(g / 20)), 'About 1 waiter per 20 guests'],
    ['Entrance decoration', () => 1, 'Grand floral entrance'],
    ['Photography', () => 1, 'Full event coverage'],
    ['Videography & highlights', () => 1, 'Cinematic highlights'],
  ],
  mehndi: [
    ['Customised theme', () => 1, 'Colourful Mehndi theme and stage'],
    ['Floor seating (gaddas & cushions)', (g) => c(g / 20), 'Traditional floor seating for half the guests'],
    ['Chairs (cushioned)', (g) => c(g / 2), 'Chairs for the rest'],
    ['Fairy lights', (g) => Math.max(3, c(g / 25)), 'Lots of warm lights'],
    ['Sound system', () => 1, 'Music and dances'],
    ['Dhol player', () => 3, 'Three hours of dhol'],
    ['Traditional dinner package', (g) => g, 'Full traditional dinner'],
    ['Waiters & serving staff', (g) => Math.max(2, c(g / 25)), 'Serving staff'],
    ['Photography', () => 1, 'Capture the rasm and dances'],
  ],
  dholki: [
    ['Floor seating (gaddas & cushions)', (g) => Math.max(1, c(g / 10)), 'Cosy floor seating'],
    ['Fairy lights', (g) => Math.max(2, c(g / 30)), 'Warm lights for the courtyard or lounge'],
    ['Sound system', () => 1, 'Music for the evening'],
    ['Dhol player', () => 2, 'Two hours of dhol'],
    ['Hi-tea package', (g) => g, 'Samosas, sandwiches, cake and chai'],
  ],
  mangni: [
    ['Artificial flowers decoration', () => 1, 'Backdrop and stage florals'],
    ['Stage seating (bride & groom)', () => 1, 'Couch for the couple'],
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Round tables', (g) => c(g / 8), '8 guests per table'],
    ['Table centrepieces', (g) => c(g / 8), 'One per table'],
    ['Fairy lights', (g) => Math.max(2, c(g / 40)), 'Soft lighting'],
    ['Sound system', () => 1, 'Music and speeches'],
    ['Traditional dinner package', (g) => g, 'Full dinner'],
    ['Waiters & serving staff', (g) => Math.max(2, c(g / 25)), 'Serving staff'],
    ['Photography', () => 1, 'Ring ceremony coverage'],
  ],
  birthday: [
    ['Birthday backdrop', () => 1, 'Themed backdrop with balloons'],
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Round tables', (g) => c(g / 8), '8 guests per table'],
    ['Fairy lights', () => 2, 'Party lighting'],
    ['Sound system', () => 1, 'Music'],
    ['Fast food package', (g) => g, 'Burger, fries, nuggets and drink'],
    ['Celebration Cake', (g) => Math.max(2, c(g / 12)), 'About 1 lb per 12 guests'],
    ['Photography', () => 1, 'Party photos'],
  ],
  dawat: [
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Dining tables (rectangular)', (g) => Math.max(1, c(g / 10)), 'Buffet and dining tables'],
    ['Table centrepieces', (g) => Math.max(1, c(g / 10)), 'Simple table décor'],
    ['Traditional dinner package', (g) => g, 'Complete dinner menu'],
    ['Mineral water', (g) => g, 'Water for every guest'],
    ['Waiters & serving staff', (g) => Math.max(1, c(g / 25)), 'Serving staff'],
  ],
  funeral: [
    ['Quran Khwani arrangement', () => 1, 'Seating and sipara set'],
    ['Chairs (cushioned)', (g) => g, 'Seating for visitors'],
    ['Standard carpet', (g) => g * 6, 'Floor area for prayers (about 6 sq ft per person)'],
    ['Chicken Biryani', (g) => g, 'Simple meal for visitors'],
    ['Mineral water', (g) => g, 'Water for every guest'],
    ['Tea (Doodh patti)', (g) => g, 'Tea for visitors'],
    ['Waiters & serving staff', (g) => Math.max(1, c(g / 30)), 'Serving staff'],
  ],
  custom: [
    ['Chairs (cushioned)', (g) => g, 'One seat per guest'],
    ['Round tables', (g) => c(g / 8), '8 guests per table'],
    ['Fairy lights', (g) => Math.max(2, c(g / 40)), 'Ambient lighting'],
    ['Sound system', () => 1, 'Music and announcements'],
    ['Traditional dinner package', (g) => g, 'Full dinner'],
    ['Waiters & serving staff', (g) => Math.max(1, c(g / 25)), 'Serving staff'],
  ],
}
// Applied in order until the plan fits the budget: [remove] or [replace with, ratio]
const SAVINGS: [string, string | null][] = [
  ['Videography & highlights', null], ['VIP seating set', null], ['Spotlights', null], ['Generator (20 kVA)', null],
  ['Entrance decoration', null], ['Premium Pakistani package', 'Traditional dinner package'],
  ['Fresh floral decoration', 'Artificial flowers decoration'], ['Wedding stage', 'Nikkah stage'],
  ['Table centrepieces', null], ['Dhol player', null], ['Photography', null], ['Wireless microphones', null],
  ['Customised theme', 'Artificial flowers decoration'], ['LED decoration lights', 'Fairy lights'],
  ['Round tables', null], ['Traditional dinner package', 'Chicken Biryani'],
]

function priced(lines: Line[], byId: Map<string, Service>) {
  const items = lines
    .map((l) => {
      const s = byId.get(l.service_id)
      if (!s || !s.is_available) return null
      const qty = Math.max(1, Math.min(100000, Math.round(Number(l.quantity) || 1)))
      return { service_id: s.id, name: s.name, category: s.category, pricing_unit: s.pricing_unit, unit_price: Number(s.unit_price),
        quantity: qty, line_total: Math.round(qty * Number(s.unit_price)), reason: l.reason ?? '' }
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
  // merge duplicates
  const merged = new Map<string, (typeof items)[number]>()
  for (const it of items) {
    const prev = merged.get(it.service_id)
    if (prev) { prev.quantity = Math.max(prev.quantity, it.quantity); prev.line_total = prev.quantity * prev.unit_price }
    else merged.set(it.service_id, { ...it })
  }
  const list = [...merged.values()]
  return { items: list, total: list.reduce((s, i) => s + i.line_total, 0) }
}

function rulePlan(slug: string, guests: number, budget: number | undefined, services: Service[]) {
  const byName = new Map(services.map((s) => [s.name, s]))
  const byId = new Map(services.map((s) => [s.id, s]))
  const tips: string[] = []
  let lines: (Line & { name: string })[] = (TEMPLATES[slug] ?? TEMPLATES.custom)
    .map(([name, qty, reason]) => ({ name, service_id: byName.get(name)?.id ?? '', quantity: qty(guests), reason }))
    .filter((l) => l.service_id)
  let { total } = priced(lines, byId)
  if (budget && total > budget) {
    for (const [name, replacement] of SAVINGS) {
      if (total <= budget) break
      const idx = lines.findIndex((l) => l.name === name)
      if (idx === -1) continue
      const old = lines[idx]
      if (replacement && byName.get(replacement)) {
        const rep = byName.get(replacement)!
        if (name === 'Traditional dinner package' && replacement === 'Chicken Biryani') {
          lines.splice(idx, 1,
            { name: 'Chicken Biryani', service_id: rep.id, quantity: old.quantity, reason: 'Biryani-only menu to stay within budget' },
            ...['Raita', 'Soft drinks'].filter((n) => byName.get(n)).map((n) => ({ name: n, service_id: byName.get(n)!.id, quantity: old.quantity, reason: 'Goes with biryani' })))
        } else {
          lines[idx] = { name: replacement, service_id: rep.id, quantity: old.quantity, reason: `${old.reason} (budget-friendly alternative)` }
        }
        tips.push(`Swapped ${name} for ${replacement} to save money.`)
      } else {
        lines.splice(idx, 1)
        tips.push(`Removed ${name} to stay within budget — you can add it back in the builder.`)
      }
      total = priced(lines, byId).total
    }
  }
  if (budget && total > budget) tips.push('Even the leanest package is above your budget. Consider fewer guests or a smaller menu, or ask vendors for a custom quotation.')
  if (budget && total <= budget * 0.8) tips.push(`You have about ₨${(budget - total).toLocaleString('en-PK')} left — consider photography, extra lighting or desserts.`)
  tips.push('Final prices are confirmed by vendor quotations after you submit your request.')
  lines = lines.filter((l) => l.quantity > 0)
  return { lines, tips }
}

// ---------- AI planner ----------
const AiPlan = z.object({
  event_slug: z.string(),
  guests: z.number(),
  budget: z.number().nullable(),
  meal_type: z.string().nullable(),
  summary: z.string(),
  items: z.array(z.object({ service_id: z.string(), quantity: z.number(), reason: z.string() })),
  tips: z.array(z.string()),
})

async function aiPlan(apiKey: string, prompt: string, hints: ReturnType<typeof parsePrompt>, services: Service[]) {
  const client = new Anthropic({ apiKey })
  const catalog = services.filter((s) => s.is_available).map((s) => ({
    id: s.id, name: s.name, category: s.category, unit: s.pricing_unit, price_pkr: Number(s.unit_price), group: s.subcategory, meals: s.meal_types,
  }))
  const system = `You are the INTEZAAM event planning assistant for events in Pakistan (Nikkah, Shadi, Mehndi, Dholki, Mangni, birthdays, dawat, condolence gatherings).
Build a practical event package using ONLY services from the catalog provided (refer to them by id). Quantities must be realistic for the guest count:
per_person items use the guest count, chairs ≈ guests, round tables ≈ guests/8, waiters ≈ guests/25. Prefer one catering package OR a set of individual dishes, not both.
Stay within the customer's budget when one is given; if impossible, build the leanest sensible package and explain in tips.
Be culturally appropriate (e.g. modest, respectful arrangements for condolence events). event_slug must be one of: nikkah, wedding, mehndi, dholki, mangni, birthday, dawat, funeral, custom.
Keep the summary to 2 sentences and give 3-5 short, specific tips.`
  const response = await client.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'low', format: zodOutputFormat(AiPlan) },
    system,
    messages: [{
      role: 'user',
      content: `Customer request: """${prompt.slice(0, 2000)}"""
Hints parsed from the request (may be empty): ${JSON.stringify(hints)}
Catalog (prices in PKR): ${JSON.stringify(catalog)}`,
    }],
  })
  if (response.stop_reason === 'refusal' || !response.parsed_output) return null
  return response.parsed_output
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json().catch(() => ({}))
    const prompt = String(body.prompt ?? '').slice(0, 2000)
    const hints = parsePrompt(prompt)
    const slugIn = String(body.event_slug || hints.event_slug || '') || undefined
    const guestsIn = Number(body.guests || hints.guests || 0) || undefined
    const budgetIn = Number(body.budget || hints.budget || 0) || undefined

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const [{ data: svc, error: e1 }, { data: cats, error: e2 }, { data: evCats }] = await Promise.all([
      supabase.from('services').select('id,name,unit_price,pricing_unit,subcategory,meal_types,is_available,category_id'),
      supabase.from('service_categories').select('id,slug,name'),
      supabase.from('event_categories').select('id,slug,name'),
    ])
    if (e1 || e2) throw new Error('Could not load the catalog')
    const catById = new Map((cats as Category[]).map((x) => [x.id, x.slug]))
    const services: Service[] = (svc ?? []).map((s: Record<string, unknown>) => ({ ...(s as unknown as Service), category: catById.get(s.category_id as string) ?? 'other' }))
    const byId = new Map(services.map((s) => [s.id, s]))

    let source: 'ai' | 'rules' = 'rules'
    let slug = slugIn ?? 'custom'
    let guests = guestsIn ?? 100
    let budget = budgetIn
    let meal: string | null = hints.meal_type ?? null
    let summary = ''
    let tips: string[] = []
    let lines: Line[] = []

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (apiKey && prompt.length > 3) {
      try {
        const plan = await aiPlan(apiKey, prompt, { event_slug: slugIn, guests: guestsIn, budget: budgetIn, meal_type: meal ?? undefined }, services)
        if (plan && plan.items.length) {
          source = 'ai'
          slug = TEMPLATES[plan.event_slug] ? plan.event_slug : slug
          guests = guestsIn ?? Math.max(1, Math.round(plan.guests))
          budget = budgetIn ?? (plan.budget ?? undefined)
          meal = plan.meal_type
          summary = plan.summary
          tips = [...plan.tips, 'Final prices are confirmed by vendor quotations after you submit your request.']
          lines = plan.items
        }
      } catch (err) {
        console.error('AI planner failed, using rules:', err)
      }
    }
    if (source === 'rules') {
      const r = rulePlan(slug, guests, budget, services)
      lines = r.lines
      tips = r.tips
      const evName = (evCats ?? []).find((x: { slug: string }) => x.slug === slug)?.name ?? 'event'
      summary = `A ${evName} package for ${guests} guests built from INTEZAAM's catalog${budget ? `, aiming for a budget of ₨${budget.toLocaleString('en-PK')}` : ''}.`
    }

    const { items, total } = priced(lines, byId)
    const eventCategory = (evCats ?? []).find((x: { slug: string }) => x.slug === slug)
    return new Response(JSON.stringify({
      source, summary, tips, items, total, guests, budget: budget ?? null, meal_type: meal,
      event_slug: slug, event_category_id: eventCategory?.id ?? null,
      within_budget: budget ? total <= budget : null,
      disclaimer: 'This is an estimate generated from catalog prices. It is a suggestion, not a confirmed vendor quotation.',
    }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })
  }
})
