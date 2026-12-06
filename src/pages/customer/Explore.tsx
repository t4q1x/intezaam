import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useEventCategories } from '@/lib/queries'
import { formatPKR } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Img, PageHeader, Skeleton } from '@/components/ui/misc'
import { t } from '@/lib/i18n'

export default function Explore() {
  const { data = [], isLoading } = useEventCategories()
  return (
    <div>
      <PageHeader title={t('Explore events')} subtitle={t('Pick an occasion to start customising')} />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {isLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-80" />)}
        {data.filter((c) => c.is_active).map((c, i) => (
          <motion.div key={c.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
            className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]">
            <div className="relative h-48 overflow-hidden">
              <Img src={c.image_url} alt={c.name} className="size-full transition-transform duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-ink/60 to-transparent" />
              <p className="urdu absolute bottom-1 end-4 text-3xl text-white" style={{ lineHeight: 1.8 }}>{c.urdu_name}</p>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h3 className="text-lg font-semibold">{t(c.name)}</h3>
              <p className="mt-1 flex-1 text-sm text-muted">{c.description && t(c.description)}</p>
              <div className="mt-4 flex items-center justify-between">
                <p className="text-sm">{c.starting_price ? <>Starting from <b>{formatPKR(c.starting_price)}</b></> : <span className="text-muted">{t('Priced to your needs')}</span>}</p>
                <Button asChild size="sm"><Link to={`/app/plan?category=${c.slug}`}>{t('Customise')}</Link></Button>
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
