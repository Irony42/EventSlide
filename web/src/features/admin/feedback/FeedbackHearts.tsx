import { useId, useState } from 'react'
import { Icon } from '../../../design-system/components/Icon'
import { cx } from '../../../design-system/classNames'
import type { FeedbackRating } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { FEEDBACK_RATINGS } from './feedbackForm'
import styles from './FeedbackHearts.module.css'

export interface FeedbackHeartsProps {
  readonly value: FeedbackRating | null
  readonly onChange: (rating: FeedbackRating) => void
  /** Read-only rendering, for the preview and the account's copy: hearts, no inputs. */
  readonly readOnly?: boolean
  readonly size?: 'lg' | 'sm'
  readonly className?: string | undefined
}

/**
 * Five hearts, one native radio each (spec 43, section 3.2): the arrows move the choice, a screen
 * reader hears "3 sur 5", and the word the host chose is written under them in the carton's italic.
 * A pointer over a heart lights the ones before it, as a preview, without choosing.
 */
export function FeedbackHearts({
  value,
  onChange,
  readOnly = false,
  size = 'lg',
  className,
}: FeedbackHeartsProps) {
  const t = useTranslations()
  const name = useId()
  const [hovered, setHovered] = useState<FeedbackRating | null>(null)
  const lit = hovered ?? value

  if (readOnly) {
    return (
      <span
        className={cx(styles['hearts'], styles[size], className)}
        role="img"
        aria-label={value === null ? undefined : t.feedback.ratingOption(value)}
      >
        {FEEDBACK_RATINGS.map((rating) => (
          <span
            key={rating}
            className={cx(styles['heart'], value !== null && rating <= value && styles['lit'])}
          >
            <Icon name="heart" />
          </span>
        ))}
      </span>
    )
  }

  return (
    <div className={cx(styles['rating'], className)}>
      <div className={cx(styles['hearts'], styles[size])} onPointerLeave={() => setHovered(null)}>
        {FEEDBACK_RATINGS.map((rating) => (
          <label
            key={rating}
            className={cx(
              styles['heart'],
              styles['choice'],
              lit !== null && rating <= lit && styles['lit'],
              value === rating && styles['chosen'],
            )}
            onPointerEnter={() => setHovered(rating)}
          >
            <input
              type="radio"
              name={name}
              value={rating}
              checked={value === rating}
              onChange={() => onChange(rating)}
              className={styles['input']}
              aria-label={`${t.feedback.ratingWords[rating - 1] ?? ''} (${t.feedback.ratingOption(rating)})`}
            />
            <Icon name="heart" />
          </label>
        ))}
      </div>
      <p className={cx(styles['word'], lit === null && styles['wordEmpty'])} aria-hidden="true">
        {lit === null ? '·' : t.feedback.ratingWords[lit - 1]}
      </p>
    </div>
  )
}
