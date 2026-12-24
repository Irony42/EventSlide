import { Button } from '../../../design-system/components/Button'
import { Icon } from '../../../design-system/components/Icon'
import { Notice } from '../../../design-system/components/Notice'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { ReactNode } from 'react'
import styles from './WritingBar.module.css'

/**
 * The upload pane while a guestbook message is written or recorded (spec 55, 3.9): one named line, so
 * the only send button on screen is the message's.
 *
 * The line says what waits in the pane, or names the way back to it, and touching it ends the writing.
 * What a guest must not miss stays said above it: what the phone holds for the network, and what failed.
 * The pane itself is hidden and not unmounted, so the choice, the caption and the sends stay.
 */

export interface WritingBarProps {
  /** Photographs chosen and not sent. */
  readonly photos: number
  /** A video chosen and not sent. */
  readonly video: boolean
  /** The state of a send, in words; empty: nothing to say. The pane's own live region is hidden. */
  readonly status: string
  /** Sends that failed; their "Réessayer" is in the pane, one touch away. */
  readonly failures: readonly string[]
  /** What the phone holds for the network. */
  readonly notice?: ReactNode
  /** A voice take in hand: closing the card would lose it, so the line waits. */
  readonly holding: boolean
  /** `id` of the hidden pane, for `aria-controls`. */
  readonly controls: string
  readonly onReturn: () => void
}

export function WritingBar({
  photos,
  video,
  status,
  failures,
  notice,
  holding,
  controls,
  onReturn,
}: WritingBarProps) {
  const t = useTranslations()
  const label =
    video && photos > 0
      ? t.upload.writingPhotosAndVideo(photos)
      : video
        ? t.upload.writingVideo
        : photos > 0
          ? t.upload.writingPhotos(photos)
          : t.upload.writingBack

  return (
    <div className={styles['bar']} data-testid="writing-bar">
      {notice}
      {failures.map((failure) => (
        <Notice key={failure} tone="danger" variant="inline">
          {failure}
        </Notice>
      ))}
      <p className={styles['status']} role="status">
        {status}
      </p>
      <Button
        variant="ghost"
        block
        className={styles['line']}
        icon={<Icon name="camera" />}
        aria-expanded={false}
        aria-controls={controls}
        disabled={holding}
        onClick={onReturn}
      >
        {label}
      </Button>
    </div>
  )
}
