import { forwardRef, type CSSProperties } from 'react'
import { Spinner } from '../../../design-system/components/Spinner'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { CaptionField } from './CaptionField'
import styles from './CaptionSendRow.module.css'

/**
 * The caption and the send button on one row, the way a messaging app lays them out.
 *
 * The caption used to sit behind a "Légende" button that unfolded the field, because the field
 * drawn in full with its rule took a line too many on a phone. Here the field is the row: empty, it
 * asks its question in the placeholder; the seal beside it sends whatever is chosen, photos and a
 * video alike, with the caption. A guest who writes nothing presses the seal as before.
 *
 * The seal carries the word "Envoyer" (no arrow: the word is the affordance, and the room it would take is the caption's) (UX pass 07/12, G10: a bare round arrow with
 * a number did not read as "send" to a guest at ease with nothing but words). Its accessible name is
 * `label` ("Envoyer les 3 photos", which contains the visible word), and the same words are drawn
 * under the row for the eye. The number on the seal is what a press sends, and says nothing a
 * screen reader needs.
 *
 * Rendered only when the event allows captions; without them the pane keeps its full-width seal
 * button, since a row with nothing to write in would be a round button alone.
 */

export interface CaptionSendRowProps {
  readonly caption: string
  readonly onCaptionChange: (value: string) => void
  readonly placeholder: string
  /** What a press sends, in words: the seal's name and the line under the row. */
  readonly label: string
  /** What a press sends, counted. Nothing is drawn at 0. */
  readonly count: number
  readonly disabled: boolean
  readonly loading: boolean
  /**
   * How much of the press is done, from 0 to 1, while `loading`: the ring round the seal fills
   * as the photos go, as `Button`'s seal does. Without it, or at 0, the seal spins.
   */
  readonly progress?: number | undefined
  readonly onSend: () => void
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

export const CaptionSendRow = forwardRef<HTMLButtonElement, CaptionSendRowProps>(
  function CaptionSendRow(
    { caption, onCaptionChange, placeholder, label, count, disabled, loading, progress, onSend },
    ref,
  ) {
    const t = useTranslations()
    const measured = loading && progress !== undefined
    return (
      <div className={styles['row']}>
        <CaptionField
          value={caption}
          onChange={onCaptionChange}
          placeholder={placeholder}
          className={styles['field']}
        />
        <button
          ref={ref}
          type="button"
          className={styles['send']}
          aria-label={label}
          aria-busy={loading || undefined}
          // Disabled while sending, as `Button` is: a second press would send the batch twice.
          disabled={disabled || loading}
          data-progress={measured || undefined}
          // The share done is the one value computed here; the stylesheet draws it.
          style={
            measured
              ? ({ '--button-progress': `${clamp01(progress) * 100}%` } as CSSProperties)
              : undefined
          }
          onClick={onSend}
        >
          {loading && !(measured && progress > 0) ? <Spinner size="sm" /> : null}
          <span className={styles['word']} aria-hidden="true">
            {t.upload.send}
          </span>
          {count > 0 && !loading ? (
            <span className={styles['count']} aria-hidden="true">
              {count}
            </span>
          ) : null}
        </button>
        {/* Not while nothing is chosen: "Envoyer" under a waiting seal says nothing the dotted
            ring does not, and costs the empty pane a line. */}
        {count > 0 ? (
          <p className={styles['label']} aria-hidden="true">
            {label}
          </p>
        ) : null}
      </div>
    )
  },
)
