import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, BadgeCheck, Calculator, ClipboardCheck, Mail, MapPin, MessageCircle, Phone, ShieldCheck, Sparkles, Users, Wand2 } from 'lucide-react'
import { useAuth, homeFor } from '@/lib/auth'
import { useEventCategories, useServices } from '@/lib/queries'
import { formatPKR, unitLabel } from '@/lib/utils'
import { Logo } from '@/components/brand'
import { PrefSwitches } from '@/components/PrefSwitches'
import { Button } from '@/components/ui/button'
import { DemoNotice, Img, Skeleton } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

const fade = { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.5 } }

export default function Landing() {
  const { session, primaryRole } = useAuth()
  const { data: categories, isLoading: catLoading } = useEventCategories()
  const { data: services } = useServices()
  const featured = (services ?? []).filter((s) => ['Wedding stage', 'Premium Pakistani package', 'Fresh floral decoration', 'Fairy lights', 'VIP seating set', 'Photography'].includes(s.name))

  return (
    <div className="min-h-screen bg-ivory">
      {/* nav */}
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm text-ink-soft md:flex">
            <a href="#events" className="hover:text-ink">{t('Events')}</a>
            <a href="#how" className="hover:text-ink">{t('How it works')}</a>
            <a href="#services" className="hover:text-ink">{t('Services')}</a>
            <a href="#contact" className="hover:text-ink">{t('Contact')}</a>
          </nav>
          <div className="flex items-center gap-2">
            <PrefSwitches compact className="me-1 sm:me-3" />
            {session ? (
              <Button asChild size="sm"><Link to={homeFor(primaryRole)}>{t('Open dashboard')}</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm"><Link to="/login">{t('Login')}</Link></Button>
                <Button asChild size="sm"><Link to="/register">{t('Get started')}</Link></Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(196,155,63,0.14),transparent_60%)]" />
        <div className="pointer-events-none absolute left-1/2 top-24 size-[520px] -translate-x-1/2 rounded-full border border-gold/15" />
        <div className="pointer-events-none absolute left-1/2 top-36 size-[360px] -translate-x-1/2 rounded-full border border-gold/10" />
        <div className="relative mx-auto flex min-h-[92vh] max-w-4xl flex-col items-center justify-center px-5 pb-16 pt-28 text-center">
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
            className="mb-2 text-xs font-medium uppercase tracking-[0.35em] text-gold-dark">{t('Pakistan\'s event marketplace')}</motion.p>
          <motion.h1 initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="urdu text-gold-sheen select-none text-[88px] font-bold sm:text-[132px]" style={{ lineHeight: 1.9 }}>
            انتظام
          </motion.h1>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4, duration: 0.7 }} className="-mt-4 flex items-center gap-4">
            <span className="h-px w-10 bg-gold/60 sm:w-16" />
            <span className="text-sm font-semibold tracking-[0.5em] text-ink sm:text-base">INTEZAAM</span>
            <span className="h-px w-10 bg-gold/60 sm:w-16" />
          </motion.div>
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.6 }}
            className="mt-7 font-display text-3xl italic text-ink sm:text-4xl">{t('Every Event, Perfectly Arranged.')}</motion.p>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.75, duration: 0.6 }}
            className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink-soft">
            {t('Plan your Nikkah, Mehndi, Shadi, birthday or dawat in one place. Customise every detail, see your budget update live, and book trusted vendors.')}
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.5 }} className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg"><Link to={session ? homeFor(primaryRole) : '/register'}>{t('Get started')} <ArrowRight /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link to={session ? homeFor(primaryRole) : '/login'}>{t('Login')}</Link></Button>
          </motion.div>
        </div>
      </section>

      {/* intro */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1.1fr_1fr] md:items-center">
          <motion.div {...fade}>
            <h2 className="font-display text-4xl font-semibold leading-tight">{t('One request. Every vendor you need.')}</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
              {t('Instead of calling decorators, caterers and tent services one by one, tell INTEZAAM what you need. We share your request with our contracted vendors, compare their quotations and confirm the best fit — while you track everything from your dashboard.')}
            </p>
          </motion.div>
          <motion.div {...fade} className="grid grid-cols-3 gap-3 text-center">
            {[['9', 'event types'], ['60+', 'services & dishes'], ['10%', 'transparent fee']].map(([n, l]) => (
              <div key={l} className="rounded-xl border border-line bg-ivory px-3 py-6">
                <p className="font-display text-4xl font-semibold text-gold-dark">{n}</p>
                <p className="mt-1 text-xs text-muted">{t(l)}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* categories */}
      <section id="events" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <SectionTitle eyebrow="Explore" title={t('Events we arrange')} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-64" />)}
          {(categories ?? []).map((c, i) => (
            <motion.div key={c.id} {...fade} transition={{ duration: 0.45, delay: (i % 3) * 0.06 }}>
              <Link to={session ? `/app/plan?category=${c.slug}` : '/register'} className="group block overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]">
                <div className="relative h-44 overflow-hidden">
                  <Img src={c.image_url} alt={c.name} className="size-full transition-transform duration-700 group-hover:scale-105" />
                  <span className="urdu absolute bottom-1 end-3 text-2xl text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]" style={{ lineHeight: 1.8 }}>{c.urdu_name}</span>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{t(c.name)}</h3>
                    {c.starting_price && <span className="text-xs text-muted">{t('from')} <span className="font-semibold text-ink">{formatPKR(c.starting_price)}</span></span>}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{c.description && t(c.description)}</p>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="keep-dark bg-ink py-20 text-ivory">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionTitle eyebrow="How it works" title={t('From idea to event in five steps')} light />
          <div className="grid gap-4 md:grid-cols-5">
            {[
              [Sparkles, 'Choose your event', 'Pick Nikkah, Mehndi, Shadi, birthday or a custom event.'],
              [Calculator, 'Customise & estimate', 'Select décor, seating, lights and menu. Your budget updates live.'],
              [ClipboardCheck, 'Submit request', 'Your order gets a unique ID and goes to our team.'],
              [Users, 'Receive quotations', 'Vendors quote availability and prices; we shortlist the best.'],
              [BadgeCheck, 'Approve & relax', 'Approve the final quotation and track your booking.'],
            ].map(([Icon, title, d], i) => {
              const I = Icon as typeof Sparkles
              return (
                <motion.div key={String(title)} {...fade} transition={{ duration: 0.45, delay: i * 0.07 }} className="rounded-xl border border-white/10 bg-surface/[0.03] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-gold/15 text-gold-light"><I className="size-5" /></span>
                    <span className="font-display text-3xl text-white/20">0{i + 1}</span>
                  </div>
                  <h3 className="font-medium">{t(String(title))}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ivory/60">{t(String(d))}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* featured services */}
      <section id="services" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <SectionTitle eyebrow="Featured" title={t('Popular services')} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((s) => (
            <motion.div key={s.id} {...fade} className="flex gap-4 rounded-xl border border-line bg-surface p-3 shadow-[var(--shadow-soft)]">
              <Img src={s.image_url} alt={s.name} className="size-24 shrink-0 rounded-lg" />
              <div className="min-w-0 py-1">
                <h3 className="font-medium">{s.name}</h3>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted">{s.description}</p>
                <p className="mt-2 text-sm"><span className="font-semibold">{formatPKR(s.unit_price)}</span> <span className="text-xs text-muted">{unitLabel[s.pricing_unit]}</span></p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* why */}
      <section className="border-y border-line bg-surface py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionTitle eyebrow="Why INTEZAAM" title={t('Planning, without the running around')} />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Calculator, 'Live budget', 'Real catalog prices with a clear breakdown before you commit.'],
              [ShieldCheck, 'Verified vendors', 'We work with a small set of contracted, reviewed vendors.'],
              [Wand2, 'AI planner', 'Describe your event and budget; get a suggested package instantly.'],
              [MessageCircle, 'One conversation', 'Chat with our team and your vendor in one place, in real time.'],
            ].map(([Icon, title, d]) => {
              const I = Icon as typeof Sparkles
              return (
                <motion.div key={String(title)} {...fade}>
                  <span className="flex size-11 items-center justify-center rounded-xl bg-gold-light/50 text-gold-dark"><I className="size-5" /></span>
                  <h3 className="mt-4 font-semibold">{t(String(title))}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(String(d))}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* testimonials */}
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <SectionTitle eyebrow="Testimonials" title={t('What families say')} />
        <p className="-mt-8 mb-8 text-center"><DemoNotice>{t('Sample testimonials for demonstration')}</DemoNotice></p>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['Ayesha K.', 'Nikkah · Lahore', 'We planned my sister’s Nikkah in an evening. The live estimate kept us within budget and the stage was beautiful.'],
            ['Hamza R.', 'Mehndi · Islamabad', 'Comparing vendor quotes in one place saved us days of phone calls. Very smooth.'],
            ['Sana M.', 'Birthday · Karachi', 'The AI planner suggested a package that fit exactly what we wanted for 60 guests.'],
          ].map(([n, e, q]) => (
            <motion.figure key={n} {...fade} className="card p-6">
              <p className="font-display text-5xl leading-none text-gold/40">“</p>
              <blockquote className="-mt-2 text-[15px] leading-relaxed text-ink-soft">{t(q)}</blockquote>
              <figcaption className="mt-5 text-sm"><span className="font-semibold">{n}</span> <span className="text-muted">· {t(e)}</span></figcaption>
            </motion.figure>
          ))}
        </div>
      </section>

      {/* CTA + footer */}
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="keep-dark relative overflow-hidden rounded-2xl bg-ink px-6 py-14 text-center text-ivory sm:px-12">
          <p className="urdu text-gold-sheen text-5xl" style={{ lineHeight: 1.9 }}>آپ کی تقریب، ہمارا انتظام</p>
          <p className="mt-2 font-display text-2xl italic text-ivory/80">{t('Your celebration, our arrangement.')}</p>
          <Button asChild size="lg" variant="gold" className="mt-8"><Link to={session ? homeFor(primaryRole) : '/register'}>{t('Start planning')} <ArrowRight /></Link></Button>
        </div>
      </section>

      <footer id="contact" className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-muted">{t('Event planning and vendor management for Pakistan. Weddings, Nikkah, Mehndi, Dholki, birthdays, dawat and condolence arrangements.')}</p>
          </div>
          <div className="space-y-2 text-sm text-ink-soft">
            <p className="font-semibold text-ink">{t('Contact')}</p>
            <p className="flex items-center gap-2"><Phone className="size-4 text-gold" /> +92 335 0602602</p>
            <p className="flex items-center gap-2"><Mail className="size-4 text-gold" /> {t('hello@intezaam.pk')}</p>
            <p className="flex items-center gap-2"><MapPin className="size-4 text-gold" /> {t('Lahore, Pakistan')}</p>
          </div>
          <div className="space-y-2 text-sm text-ink-soft">
            <p className="font-semibold text-ink">{t('Get started')}</p>
            <Link to="/register" className="block hover:text-ink">{t('Plan an event')}</Link>
            <Link to="/register?as=vendor" className="block hover:text-ink">{t('Become a vendor')}</Link>
            <Link to="/login" className="block hover:text-ink">{t('Login')}</Link>
          </div>
        </div>
        <p className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} INTEZAAM. {t('Contact details shown are placeholders.')}</p>
      </footer>
    </div>
  )
}

function SectionTitle({ eyebrow, title, light }: { eyebrow: string; title: string; light?: boolean }) {
  return (
    <motion.div {...fade} className="mb-12 text-center">
      <p className={`text-xs font-medium uppercase tracking-[0.3em] ${light ? 'text-gold-light' : 'text-gold-dark'}`}>{t(eyebrow)}</p>
      <h2 className={`mt-2 font-display text-4xl font-semibold ${light ? 'text-ivory' : 'text-ink'}`}>{title}</h2>
    </motion.div>
  )
}
