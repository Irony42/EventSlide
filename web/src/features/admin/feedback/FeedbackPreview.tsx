import { HandNote } from '../../../design-system/components/HandNote'
import { cx } from '../../../design-system/classNames'
import type { FeedbackOccasion, FeedbackRating } from '../../../lib/api/dto'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { signatureOf } from './feedbackForm'
import { FeedbackHearts } from './FeedbackHearts'
import styles from './FeedbackPreview.module.css'

export interface FeedbackPreviewProps {
  readonly rating: FeedbackRating | null
  readonly text: string
  readonly signatureName: string
  readonly occasion: FeedbackOccasion | null
  readonly className?: string | undefined
}

/**
 * The feedback as the site would show it (spec 43, section 3.2): a small card, the hearts, the words
 * in the carton's italic between their quotes, and the signature. It makes "publier" concrete: the
 * host sees exactly what a visitor would read, and nothing they did not agree to.
 */
export function FeedbackPreview({
  rating,
  text,
  signatureName,
  occasion,
  className,
}: FeedbackPreviewProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  const words = text.trim()

  return (
    <figure className={cx(styles['card'], className)}>
      <FeedbackHearts value={rating} onChange={() => undefined} readOnly size="sm" />
      {words === '' ? (
        <p className={styles['empty']}>{t.feedback.previewEmpty}</p>
      ) : (
        <blockquote className={styles['quote']}>
          <HandNote lang={locale} className={styles['note']}>
            {words}
          </HandNote>
        </blockquote>
      )}
      <figcaption className={styles['signature']}>
        {t.feedback.signed(signatureOf(signatureName, occasion, t))}
      </figcaption>
    </figure>
  )
}
