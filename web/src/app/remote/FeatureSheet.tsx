import { useState } from 'react'
import { Button } from '../../design-system/components/Button'
import { ChoiceChips } from '../../design-system/components/ChoiceChips'
import { Dialog } from '../../design-system/components/Dialog'
import { Notice } from '../../design-system/components/Notice'
import type { ModerationPhotoDto } from '../../lib/api/dto'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { DEFAULT_FEATURE_SECONDS, FEATURE_SECONDS, type FeatureSeconds } from './remoteView'
import styles from './WallRemotePage.module.css'

export interface FeatureSheetProps {
  /** The photograph being offered, or `null` while the sheet is closed. */
  readonly photo: ModerationPhotoDto | null
  readonly authorName: string
  /** This photograph is the one the room is looking at now. */
  readonly isFeatured: boolean
  readonly busy: boolean
  /** A refusal of the last command (`wallRemote.notOnWall` ...), said inside the sheet too. */
  readonly error: string | null
  readonly onClose: () => void
  readonly onFeature: (seconds: FeatureSeconds) => void
  readonly onClear: () => void
}

/**
 * The confirmation of "Mettre une photo en avant" (spec 40, §2.3): the photograph large, who sent
 * it, how long, and one button. A touch more than a removal, on purpose: this one goes in front of
 * the whole room. The duration is a choice among the four the server accepts, 30 s by default.
 */
export function FeatureSheet({
  photo,
  authorName,
  isFeatured,
  busy,
  error,
  onClose,
  onFeature,
  onClear,
}: FeatureSheetProps) {
  const t = useTranslations()
  const copy = t.wallRemote
  const [seconds, setSeconds] = useState<FeatureSeconds>(DEFAULT_FEATURE_SECONDS)
  const labels: Readonly<Record<FeatureSeconds, string>> = {
    15: copy.duration15,
    30: copy.duration30,
    60: copy.duration60,
    600: copy.durationUntilRemoved,
  }

  return (
    <Dialog
      open={photo !== null}
      title={copy.sheetTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" className={styles['sheetButton']} onClick={onClose}>
            {copy.cancel}
          </Button>
          {isFeatured ? (
            <Button
              variant="secondary"
              className={styles['sheetButton']}
              disabled={busy}
              onClick={onClear}
            >
              {copy.clearFeatured}
            </Button>
          ) : null}
          <Button
            variant="primary"
            className={styles['sheetButton']}
            disabled={busy}
            onClick={() => onFeature(seconds)}
          >
            {copy.putOnScreen}
          </Button>
        </>
      }
    >
      {photo === null ? null : (
        <div className={styles['sheet']}>
          <img
            className={styles['sheetPhoto']}
            src={photo.displayUrl}
            alt={t.moderation.photoAlt(authorName)}
          />
          <p className={styles['rowText']}>{copy.sheetBy(authorName)}</p>
          <ChoiceChips
            legend={copy.durationLegend}
            options={FEATURE_SECONDS.map((value) => ({
              value: String(value),
              label: labels[value],
            }))}
            value={String(seconds)}
            onChange={(value) => {
              const chosen = FEATURE_SECONDS.find((candidate) => String(candidate) === value)
              if (chosen !== undefined) setSeconds(chosen)
            }}
          />
          {error === null ? null : (
            <Notice tone="danger" role="alert" variant="boxed">
              {error}
            </Notice>
          )}
        </div>
      )}
    </Dialog>
  )
}
