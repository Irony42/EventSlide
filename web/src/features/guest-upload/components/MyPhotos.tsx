import { useState, type RefObject } from 'react'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { EmptyState } from '../../../design-system/components/EmptyState'
import { IconButton } from '../../../design-system/components/IconButton'
import { Seal } from '../../../design-system/components/Seal'
import { Notice } from '../../../design-system/components/Notice'
import { Spinner } from '../../../design-system/components/Spinner'
import { cx } from '../../../design-system/classNames'
import { filmLook } from '../../../design-system/filmLook'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { UiText } from '../../../lib/i18n/translations'
import type { StatusTone } from '../../../design-system/components/StatusIcon'
import type { GuestPhotoDto, PhotoStatus } from '../../../lib/api/dto'
import type { Arrival, Developed } from '../hooks/useMyPhotos'
import { CartonHeading } from './CartonHeading'
import styles from './MyPhotos.module.css'

/**
 * What the guest sent, and what became of it.
 *
 * Every status is shown in words, including a refusal. Silence after an upload is
 * indistinguishable from a failure, and a guest who cannot tell sends the photo again
 * — which is how 1.0's wall ended up with the same photo four times.
 *
 * The delete control appears only when the DTO says `canDelete`. That flag is computed
 * server-side from the grace window, the status and the event's setting; recomputing
 * any part of it here is what made 1.0 offer a button that answered 403.
 */

const labelsFor = (t: UiText): Readonly<Record<PhotoStatus, string>> => ({
  pending: t.upload.statusPending,
  published: t.upload.statusPublished,
  rejected: t.upload.statusRejected,
  hidden: t.upload.statusHidden,
})

const TONES: Record<PhotoStatus, StatusTone> = {
  // Waiting is the normal case, not a warning: nothing is wrong and there is nothing
  // for the guest to do about it.
  pending: 'neutral',
  published: 'success',
  rejected: 'danger',
  hidden: 'neutral',
}

/** A published photograph the room cannot see yet: the evening is held until its reveal (spec 23). */
const awaiting = (photo: GuestPhotoDto): boolean =>
  photo.status === 'published' && photo.awaitsReveal === true

/** Waiting for the host, or published into an evening that is not revealed yet. */
const veiled = (photo: GuestPhotoDto): boolean => photo.status === 'pending' || awaiting(photo)

export interface MyPhotosProps {
  readonly photos: readonly GuestPhotoDto[]
  readonly loading: boolean
  /** A sentence in the language on screen, ready to render. `null` when nothing has failed. */
  readonly error: string | null
  readonly onRetry: () => void
  readonly onDelete: (photoId: string) => Promise<void>
  /** The title, so "see my uploads" can send focus to it. See `Card`. */
  readonly headingRef?: RefObject<HTMLHeadingElement | null> | undefined
  /**
   * The photos to draw the eye to, by the server's id: the batch the guest has just sent. They
   * are flashed once and `onHighlightEnd` says the flash is over. Empty for no highlight.
   */
  readonly highlighted?: readonly string[]
  readonly onHighlightEnd?: () => void
  /**
   * The host has just published one of these (`useMyPhotos`). Said politely in a live region,
   * because the photo developing from black and white into colour is a picture and a screen reader gets none.
   */
  readonly arrival?: Arrival | null
  /**
   * The evening has just been revealed and these photographs came in colour (spec 23). Said politely
   * in a live region, because the black and white turning to colour is a picture and a screen reader
   * gets none.
   */
  readonly developed?: Developed | null
  /**
   * The film look of the evening (spec 23, `reveal.film`): a photograph that is no longer veiled is
   * drawn with it. On screen only; a veiled one keeps its black and white, which is the rule that
   * already says "not developed yet".
   */
  readonly film?: boolean
}

export function MyPhotos({
  photos,
  loading,
  error,
  onRetry,
  onDelete,
  headingRef,
  highlighted = [],
  onHighlightEnd,
  arrival = null,
  developed = null,
  film = false,
}: MyPhotosProps) {
  const t = useTranslations()
  const labels = labelsFor(t)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const confirmDelete = async () => {
    if (pendingDelete === null) return
    setDeleting(true)
    try {
      await onDelete(pendingDelete)
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  return (
    <Card className={styles['mine']}>
      <CartonHeading name={t.upload.mine} headingRef={headingRef} />
      {error === null ? null : (
        <div className={styles['failure']}>
          <Notice tone="danger" role="alert" variant="boxed">
            {error}
          </Notice>
          <Button variant="secondary" onClick={onRetry}>
            {t.app.retry}
          </Button>
        </div>
      )}

      {/* Mounted only while there is something to say: a live region announces on insertion. */}
      {arrival === null ? null : (
        <Notice tone="success" role="status" variant="boxed">
          {arrival.whileAway ? t.upload.photoDevelopedAway : t.upload.photoDeveloped}
        </Notice>
      )}

      {developed === null ? null : (
        <Notice tone="success" role="status" variant="boxed">
          {t.reveal.developedNow(developed.count)}
        </Notice>
      )}

      {loading ? (
        <div className={styles['loading']}>
          <Spinner label={t.app.loading} />
        </div>
      ) : null}

      {!loading && error === null && photos.length === 0 ? (
        <EmptyState as="h3" title={t.upload.mineEmpty} />
      ) : null}

      {photos.length === 0 ? null : (
        <ul
          className={styles['list']} // Only the flash's own end: `animationend` bubbles from any animation inside a row.
          onAnimationEnd={(event) => {
            if (event.animationName.includes('sent-flash')) onHighlightEnd?.()
          }}
        >
          {photos.map((photo, index) => (
            <li
              key={photo.id}
              className={cx(styles['photo'], photo.kind === 'clip' && styles['clipRow'])}
              data-highlight={highlighted.includes(photo.id) ? '' : undefined}
            >
              {photo.kind === 'clip' && photo.videoUrl !== null ? (
                /*
                  A guest's own clip, playable from the one screen that answers "did it
                  arrive, and was it the right one?" — which is this list's whole job. A
                  poster frame cannot answer the second half.

                  `preload="none"` because the answer is usually yes and a list of five
                  clips must not fetch five videos over venue Wi-Fi to say so. Native
                  controls, on a box that takes the whole row: a `<video controls>` sized
                  like a thumbnail hands a guest a play target far under the 44 px floor
                  of DESIGN-SYSTEM.md section 8, on the one surface where everybody is
                  using a thumb.
                */
                <video
                  className={styles['clip']}
                  src={photo.videoUrl}
                  poster={photo.thumbUrl}
                  controls
                  preload="none"
                  aria-label={photo.caption ?? t.upload.mineClipAlt}
                />
              ) : (
                /* The caption is the photo's own description; without one the fallback
                   says what it is rather than reading a filename aloud. */
                <img
                  className={cx(
                    styles['thumb'],
                    // Waiting for the host, or published into an evening not yet revealed (spec 23):
                    // the filter says "not developed" and the badge beside it says so in words.
                    // Never both filters on one element: a veiled photograph has no film look yet.
                    veiled(photo) ? styles['undeveloped'] : filmLook(film),
                  )}
                  src={photo.thumbUrl}
                  alt={photo.caption ?? t.upload.mineAlt}
                />
              )}
              <div className={styles['detail']}>
                {/* `status` stays exact (a refusal is shown as a refusal): only a published photograph
                    of a held evening says it will be developed, instead of "À l'écran", which it is not. */}
                {awaiting(photo) ? (
                  <Badge tone="neutral">{t.reveal.undeveloped}</Badge>
                ) : photo.status === 'published' || photo.status === 'pending' ? (
                  /* The two accepted states are drawn as the carton's seal (spec 42): a disc and a check
                     for "À l'écran", a dotted ring and a clock for "En attente de validation", the
                     words as its name. Every other state keeps its badge: one state, one drawing. */
                  <span className={styles['status']}>
                    <Seal
                      size="sm"
                      state={photo.status === 'published' ? 'done' : 'pending'}
                      name={labels[photo.status]}
                    />
                    {/* The clock alone said nothing to a guest at ease with words only (UX pass 07/12, H5).
                        Drawn beside the seal, whose name already says it to a screen reader. */}
                    {photo.status === 'pending' ? (
                      <span className={styles['statusWord']} aria-hidden="true">
                        {labels.pending}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <Badge tone={TONES[photo.status]}>{labels[photo.status]}</Badge>
                )}
                {/* Said as well as shown: the host's decision and "this one is a video"
                    are different facts, and the badge above only carries the first. */}
                {photo.kind === 'clip' ? (
                  <Badge tone="neutral">
                    {photo.durationMs === null
                      ? t.upload.mineClipBadge
                      : t.upload.mineClipLength(Math.round(photo.durationMs / 1_000))}
                  </Badge>
                ) : null}
                {/* Where the guest filed it, said in words next to the status so a screen reader
                    reads them together. No label at all for a photo with neither. */}
                {photo.missionPrompt == null ? null : (
                  <Badge tone="neutral" icon={null}>
                    {t.upload.mineMission(photo.missionPrompt)}
                  </Badge>
                )}
                {photo.answeredChallenge === true ? (
                  <Badge tone="neutral" icon={null}>
                    {t.upload.mineChallenge}
                  </Badge>
                ) : null}
                {photo.caption === null ? null : (
                  <p className={styles['caption']}>{photo.caption}</p>
                )}
              </div>
              {photo.canDelete ? (
                <IconButton
                  aria-label={t.upload.deleteOwnNumbered(index + 1)}
                  icon={<CloseIcon />}
                  variant="danger"
                  onClick={() => setPendingDelete(photo.id)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {/* Never `window.confirm`: it cannot be styled, cannot be tested, and is
          suppressed outright in some in-app browsers — including the ones a guest
          reaches this page through after scanning a QR code from a message. */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t.upload.deleteOwnConfirm}
        confirmLabel={t.upload.deleteOwn}
        busy={deleting}
        onConfirm={() => {
          void confirmDelete()
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </Card>
  )
}
