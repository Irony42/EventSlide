import { useState } from 'react'
import type { ActivationPeriod } from '../../../lib/api/dto'
import { Button } from '../../../design-system/components/Button'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { ActivationCard } from '../components/ActivationCard'
import { InstanceSections } from './InstanceSections'
import { RefreshedAgo } from './Ticking'
import { ServerCard } from './ServerCard'
import { useServerReading } from './useServerReading'
import styles from './StatsPage.module.css'

/** The parts of the page, in the order of the sub-navigation; each is an anchor of its own. */
const SECTIONS = [
  'server',
  'activity',
  'languages',
  'evenings',
  'albums',
  'accounts',
  'journey',
] as const
type SectionId = (typeof SECTIONS)[number]

const anchorOf = (id: SectionId): string => `stats-${id}`

/**
 * The operator's Statistics page (spec 44): the box's own figures first (the Server card, read again every
 * ten seconds), then the parts that describe what the instance is used for. A sticky sub-navigation jumps to each.
 *
 * Surface: the operator's laptop, at `/admin/site/stats`, readable down to a phone. **Counts, sizes and
 * durations only**, like the rest of the console: nothing here can name an event or show a photograph.
 */
export function StatsPage() {
  const t = useTranslations()
  const text = t.siteStats
  const reading = useServerReading()
  const [period, setPeriod] = useState<ActivationPeriod>('30d')

  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1 className={styles['title']}>{text.title}</h1>
        <p className={styles['live']}>
          {reading.readAt === null ? null : <RefreshedAgo readAt={reading.readAt} />}
          <Button
            variant="secondary"
            aria-pressed={reading.paused}
            onClick={() => reading.setPaused(!reading.paused)}
          >
            {reading.paused ? text.server.resume : text.server.pause}
          </Button>
        </p>
      </header>

      <nav className={styles['subnav']} aria-label={text.subnavLabel}>
        {SECTIONS.map((id) => (
          <a key={id} href={`#${anchorOf(id)}`} className={styles['subnavLink']}>
            {text.sections[id]}
          </a>
        ))}
      </nav>

      <section id={anchorOf('server')} className={styles['section']}>
        <ServerCard reading={reading} />
      </section>

      <InstanceSections period={period} onPeriod={setPeriod} />

      <section id={anchorOf('journey')} className={styles['section']}>
        <ActivationCard period={period} />
      </section>
    </div>
  )
}
