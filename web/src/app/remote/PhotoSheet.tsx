import { useState } from 'react'
import { HighlightToggle } from '../HighlightToggle'
import { Button } from '../../design-system/components/Button'
import { ChoiceChips } from '../../design-system/components/ChoiceChips'
import { Dialog } from '../../design-system/components/Dialog'
import { Notice } from '../../design-system/components/Notice'
import type { ModerationPhotoDto } from '../../lib/api/dto'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { DEFAULT_FEATURE_SECONDS, FEATURE_SECONDS, type FeatureSeconds } from './remoteView'
import styles from './WallRemotePage.module.css'

export interface PhotoSheetProps {
  /** The photograph being offered, or `null` while the sheet is closed. */
  readonly photo: ModerationPhotoDto | null
  readonly authorName: string
  /** `false` before the reveal: nothing is on the screen, so nothing can be put in front. */
  readonly canFeature: boolean
  /** This photograph is the one the room is looking at now. */
  readonly isFeatured: boolean
  readonly highlighted: boolean
  readonly busy: boolean
  /** A refusal of the last command (`wallRemote.notOnWall` ...), said inside the sheet too. */
  readonly error: string | null
  readonly onClose: () => void
  readonly onRemove: () => void
  /** Asks the page for the confirmation: a refusal cannot be undone. */
  readonly onReject: () => void
  readonly onToggleHighlight: () => void
  readonly onFeature: (seconds: FeatureSeconds) => void
  readonly onClear: () => void
}

/**
 * What can be done with one photograph of the remote's grid (spec 55, 3.4): the photograph large,
 * then "Retirer de l'écran" (spec 39: no confirmation, the "Annuler" is the net) and "Mettre en
 * avant" (spec 40, §2.3: the duration is a choice among the four the server accepts, 30 s by
 * default). Refusing and the favourite's star stay one step further, under "Plus d'options".
 */
export function PhotoSheet({
  photo,
  authorName,
  canFeature,
  isFeatured,
  highlighted,
  busy,
  error,
  onClose,
  onRemove,
  onReject,
  onToggleHighlight,
  onFeature,
  onClear,
}: PhotoSheetProps) {
  const t = useTranslations()
  const copy = t.wallRemote
  const [seconds, setSeconds] = useState<FeatureSeconds>(DEFAULT_FEATURE_SECONDS)
  /** The photograph whose other options are unfolded, so that the next one opens folded. */
  const [moreOf, setMoreOf] = useState<string | null>(null)
  const more = photo !== null && moreOf === photo.id
  const labels: Readonly<Record<FeatureSeconds, string>> = {
    15: copy.duration15,
    30: copy.duration30,
    60: copy.duration60,
    600: copy.durationUntilRemoved,
  }

  return (
    <Dialog
      open={photo !== null}
      title={photo === null ? '' : t.moderation.photoOf(authorName)}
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
          <Button variant="danger" className={styles['sheetButton']} onClick={onRemove}>
            {t.removeFromScreen.title}
          </Button>
          {canFeature ? (
            <Button
              variant="primary"
              className={styles['sheetButton']}
              disabled={busy}
              onClick={() => onFeature(seconds)}
            >
              {copy.putOnScreen}
            </Button>
          ) : null}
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
          {canFeature ? (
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
          ) : null}
          {error === null ? null : (
            <Notice tone="danger" role="alert" variant="boxed">
              {error}
            </Notice>
          )}
          <Button
            variant="ghost"
            className={styles['sheetButton']}
            aria-expanded={more}
            onClick={() => setMoreOf(more ? null : photo.id)}
          >
            {t.removeFromScreen.moreOptions}
          </Button>
          {more ? (
            <>
              <HighlightToggle size="lg" highlighted={highlighted} onToggle={onToggleHighlight} />
              <Button variant="ghost" className={styles['sheetButton']} onClick={onReject}>
                {t.moderation.rejectPhoto(authorName)}
              </Button>
            </>
          ) : null}
        </div>
      )}
    </Dialog>
  )
}
