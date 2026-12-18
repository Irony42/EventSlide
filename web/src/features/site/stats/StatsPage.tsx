import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { ActivationCard } from '../components/ActivationCard'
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
 *
 * The parts after "Serveur" and before "Parcours" are placeholders (`PlaceholderSection`) that the
 * instance-statistics track replaces; each keeps its anchor (`stats-<id>`) so that the sub-navigation
 * does not change when it does.
 */
export function StatsPage() {
  const t = useTranslations()
  const text = t.siteStats
  const reading = useServerReading()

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

      <PlaceholderSection id="activity" />
      <PlaceholderSection id="languages" />
      <PlaceholderSection id="evenings" />
      <PlaceholderSection id="albums" />
      <PlaceholderSection id="accounts" />

      <section id={anchorOf('journey')} className={styles['section']}>
        <ActivationCard />
      </section>
    </div>
  )
}

/**
 * TRACK T PLACEHOLDER: a part of the page whose figures arrive with the instance-statistics pull request.
 * Replace the call in `StatsPage` with the real section and keep `id`: it is the sub-navigation's anchor.
 */
function PlaceholderSection({ id }: { readonly id: Exclude<SectionId, 'server' | 'journey'> }) {
  const t = useTranslations()
  return (
    <section id={anchorOf(id)} className={styles['section']}>
      <Card as="h2" title={t.siteStats.sections[id]}>
        <p className={styles['placeholder']}>{t.siteStats.placeholder}</p>
      </Card>
    </section>
  )
}
