import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Icon } from '../../../design-system/components/Icon'
import { Notice } from '../../../design-system/components/Notice'
import type { FeedbackAskDecision } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useAction } from '../hooks/useAction'
import styles from './FeedbackCard.module.css'

export interface FeedbackCardProps {
  /** On an event's page: shown only when the event asked about is this one. Left out on the list of events. */
  readonly eventSlug?: string
}

/**
 * The card that asks for the host's feedback once a party is over (spec 43, section 3.1): on the list
 * of events, and on the page of the event it is about. Whether there is anything to ask, and about
 * which event, is the server's (`ask`); a box with `HOST_FEEDBACK=off` answers `enabled: false` and
 * the card is never drawn. "Plus tard" and "Non merci" leave one line behind, so the card does not
 * vanish without a word.
 */
export function FeedbackCard({ eventSlug }: FeedbackCardProps) {
  const t = useTranslations()
  const api = useApi()
  const state = useLoader(useCallback((signal: AbortSignal) => api.myFeedback(signal), [api]))
  const decide = useAction(
    useCallback((decision: FeedbackAskDecision) => api.decideFeedbackAsk(decision), [api]),
  )
  const [decided, setDecided] = useState<FeedbackAskDecision['choice'] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  if (decided !== null) {
    return (
      <Notice tone="neutral" role="status" variant="inline" className={styles['after']}>
        {decided === 'later' ? t.feedback.cardLaterDone : t.feedback.cardNeverDone}
      </Notice>
    )
  }

  const ask = state.data?.enabled === true ? state.data.ask : null
  if (ask === null || (eventSlug !== undefined && ask.eventSlug !== eventSlug)) return null

  const choose = (choice: FeedbackAskDecision['choice']) => {
    setFailure(null)
    void decide.run(choice, { eventSlug: ask.eventSlug, choice }).then((result) => {
      if (result.ok) setDecided(choice)
      else setFailure(result.message)
    })
  }

  return (
    <section className={styles['frame']} aria-labelledby="feedback-card-title">
      <div className={styles['card']}>
        <span className={styles['mark']} aria-hidden="true">
          <Icon name="heart" />
        </span>
        <div className={styles['body']}>
          <Eyebrow className={styles['eyebrow']}>{t.feedback.cardEyebrow}</Eyebrow>
          <h2 id="feedback-card-title" className={styles['title']}>
            {t.feedback.cardTitle}
          </h2>
          <p className={styles['text']}>
            {t.feedback.cardBody(ask.eventName, t.admin.photos(ask.photoCount))}
          </p>
          {failure === null ? null : (
            <Notice tone="danger" role="alert" variant="inline">
              {failure}
            </Notice>
          )}
        </div>
        <div className={styles['actions']}>
          <Link className={styles['give']} to="/admin/feedback">
            {t.feedback.cardGive}
          </Link>
          <div className={styles['ways']}>
            <Button
              variant="ghost"
              size="sm"
              loading={decide.isPending('later')}
              disabled={decide.busy}
              onClick={() => choose('later')}
            >
              {t.feedback.cardLater}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              loading={decide.isPending('never')}
              disabled={decide.busy}
              onClick={() => choose('never')}
            >
              {t.feedback.cardNever}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
