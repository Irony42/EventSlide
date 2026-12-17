import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './DuplicateSummary.module.css'

export interface DuplicateSummaryProps {
  /** The name of the evening the new one starts from: content, shown as the host wrote it. */
  readonly sourceName: string
}

/**
 * What "Repartir d'une de vos soirées" takes from the evening it starts from, and what it leaves.
 * Read-only: it replaces the template and season pickers, whose choices a copy does not offer
 * (look and rules come from the source). It promises neither identical settings nor more than the
 * server does: a client's ceilings may still clamp retention or clips, as for a template.
 *
 * Surface: the host's laptop, on the form that creates an event.
 */
export function DuplicateSummary({ sourceName }: DuplicateSummaryProps) {
  const t = useTranslations()

  return (
    <section className={styles['summary']} aria-labelledby="duplicate-summary-title">
      <h2 id="duplicate-summary-title" className={styles['title']}>
        {t.admin.duplicate.heading(sourceName)}
      </h2>
      <p className={styles['intro']}>{t.admin.duplicate.intro}</p>
      <p>{t.admin.duplicate.carried}</p>
      <p className={styles['notCarried']}>{t.admin.duplicate.notCarried}</p>
    </section>
  )
}
