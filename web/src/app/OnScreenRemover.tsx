import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../design-system/components/Button'
import { ConfirmDialog } from '../design-system/components/ConfirmDialog'
import { Dialog } from '../design-system/components/Dialog'
import { cx } from '../design-system/classNames'
import { useLocale, useTranslations } from '../lib/i18n/useTranslations'
import type { ModerationPhotoDto } from '../lib/api/dto'
import { HighlightToggle } from './HighlightToggle'
import styles from './OnScreenRemover.module.css'

/**
 * How long the grid stays as it is after a finger leaves it (spec 39).
 *
 * A photograph arriving while a thumb is on its way to "Retirer" would slide another one under
 * it. The grid is held from the touch to this long after the lift, and a click, which ends the
 * gesture, releases it at once.
 */
export const HOLD_AFTER_LIFT_MS = 400

/**
 * The photos that just went up, each with its own "Retirer" (spec 39; surface: the host and
 * the moderator, with a thumb).
 *
 * Shared by the event page and the phone console, so the gesture is the same where the host
 * looks first and where they moderate. What it does **not** do: read anything, decide anything,
 * judge which photos qualify. It is handed the photos and tells its owner which one was meant,
 * by identifier, never by position: the grid may have moved by the time the press lands.
 *
 * - The picture is not a button. A control wide enough to hit while scrolling past a screenful
 *   of photographs takes photographs down; the button below it is the only way in, 48 px high.
 * - No confirmation: the owner's "Annuler" is the net, and a dialog costs the second a host
 *   does not have.
 * - Refusing is one step further, behind "Plus d'options", because a refusal cannot be undone
 *   and the thumb that took a photo off the screen at 23 h must not be able to do it by accident.
 */

export interface OnScreenRemoverProps {
  readonly title: string
  readonly hint: string
  readonly emptyText: string
  /** The photos to offer, newest first. Judged by nobody here. */
  readonly photos: readonly ModerationPhotoDto[]
  /** `strip` is the console's sideways row; `grid` is the event page's two (or four) columns. */
  readonly variant?: 'grid' | 'strip'
  /** A decision is in flight and the owner takes one at a time: the buttons wait. */
  readonly busy?: boolean
  readonly onRemove: (photo: ModerationPhotoDto) => void
  /** Present: "Plus d'options" offers the refusal, behind its own confirmation. */
  readonly onReject?: (photo: ModerationPhotoDto) => void
  /** Present: "Plus d'options" shows the host's star. */
  readonly onToggleHighlight?: (photo: ModerationPhotoDto) => void
  /**
   * Present: "Plus d'options" offers to delete the photo for good, last and furthest from the
   * thumb. The owner asks for confirmation; this only says which photo was meant.
   */
  readonly onDelete?: (photo: ModerationPhotoDto) => void
}

export function OnScreenRemover({
  title,
  hint,
  emptyText,
  photos,
  variant = 'grid',
  busy = false,
  onRemove,
  onReject,
  onToggleHighlight,
  onDelete,
}: OnScreenRemoverProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  const titleId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  /**
   * The upload time, to the second, in the name of each button: a burst of four photos from one
   * guest would otherwise give a screen reader four identical "Retirer la photo de Léa". The
   * identity of the press stays the photo's id, never this label.
   */
  const sentAt = (photo: ModerationPhotoDto): string => {
    const date = new Date(photo.createdAt)
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleTimeString(locale, { timeStyle: 'medium' })
  }
  const authorOf = (photo: ModerationPhotoDto) => photo.authorName ?? t.moderation.anonymousInName

  /** The grid as it was when a finger came down, or `null` while it follows the photos. */
  const [held, setHeld] = useState<readonly ModerationPhotoDto[] | null>(null)
  const release = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearRelease = () => {
    if (release.current !== null) clearTimeout(release.current)
    release.current = null
  }
  useEffect(() => clearRelease, [])

  const hold = () => {
    clearRelease()
    setHeld((current) => current ?? photos)
  }
  const letGoSoon = () => {
    clearRelease()
    release.current = setTimeout(() => setHeld(null), HOLD_AFTER_LIFT_MS)
  }
  const letGoNow = () => {
    clearRelease()
    setHeld(null)
  }

  // A held grid keeps its order but never a photo that has left the screen meanwhile (taken off by
  // somebody else): its button would act on something that is no longer there.
  const shown = held === null ? photos : held.filter((h) => photos.some((p) => p.id === h.id))
  const arrivals = held === null ? 0 : photos.filter((p) => !held.some((h) => h.id === p.id)).length

  /** By id, so a photo that leaves while its dialog is open closes it instead of acting on nothing. */
  const [openId, setOpenId] = useState<string | null>(null)
  const open = photos.find((photo) => photo.id === openId) ?? null
  const [rejecting, setRejecting] = useState<ModerationPhotoDto | null>(null)

  /**
   * Where focus goes once the removed photo's button is gone: the next card's "Retirer", the
   * previous one's, or the section heading. Without it focus falls to the page, and a keyboard or
   * screen-reader user starts again from the top.
   */
  const focusAfter = useRef<{ removedId: string; nextId: string | null } | null>(null)
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (focusTimer.current !== null) clearTimeout(focusTimer.current)
    },
    [],
  )
  useEffect(() => {
    const pending = focusAfter.current
    if (pending === null || shown.some((photo) => photo.id === pending.removedId)) return
    focusAfter.current = null
    const next =
      pending.nextId === null
        ? null
        : listRef.current?.querySelector<HTMLElement>(
            `[data-remove="${CSS.escape(pending.nextId)}"]`,
          )
    ;(next ?? headingRef.current)?.focus()
  }, [shown])

  const remove = (photo: ModerationPhotoDto) => {
    letGoNow()
    const at = shown.findIndex((candidate) => candidate.id === photo.id)
    const neighbour = shown[at + 1] ?? shown[at - 1]
    focusAfter.current = { removedId: photo.id, nextId: neighbour?.id ?? null }
    if (focusTimer.current !== null) clearTimeout(focusTimer.current)
    // A removal that fails puts the photo back: the pending move must not fire on a later change.
    focusTimer.current = setTimeout(() => {
      focusAfter.current = null
    }, 1_500)
    onRemove(photo)
  }

  return (
    <section
      className={cx(styles['remover'], variant === 'strip' && styles['strip'])}
      aria-labelledby={titleId}
    >
      <h2 id={titleId} ref={headingRef} tabIndex={-1} className={styles['title']}>
        {title}
      </h2>
      {shown.length === 0 ? (
        <p className={styles['hint']}>{emptyText}</p>
      ) : (
        <>
          <p className={styles['hint']}>{hint}</p>
          {arrivals === 0 ? null : (
            <p className={styles['pill']} role="status">
              {t.removeFromScreen.newPhotos(arrivals)}
            </p>
          )}
          <div className={styles['body']}>
            <ul
              ref={listRef}
              className={styles['list']}
              onPointerDown={hold}
              onPointerUp={letGoSoon}
              onPointerCancel={letGoSoon}
            >
              {shown.map((photo) => (
                <li key={photo.id} className={styles['card']}>
                  <div className={styles['frame']}>
                    <img
                      className={styles['image']}
                      src={photo.thumbUrl}
                      alt={t.moderation.photoAlt(authorOf(photo))}
                      loading="lazy"
                      decoding="async"
                    />
                    {photo.kind === 'clip' ? (
                      <span className={styles['badge']}>
                        {photo.durationMs === null
                          ? t.moderation.videoBadge
                          : t.moderation.videoLength(Math.round(photo.durationMs / 1_000))}
                      </span>
                    ) : null}
                  </div>
                  <p className={styles['author']}>{authorOf(photo)}</p>
                  <Button
                    variant="danger"
                    size="lg"
                    block
                    disabled={busy}
                    data-remove={photo.id}
                    aria-label={t.removeFromScreen.removeAt(authorOf(photo), sentAt(photo))}
                    onClick={() => remove(photo)}
                  >
                    {t.removeFromScreen.remove}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    block
                    aria-label={t.removeFromScreen.moreOptionsOf(authorOf(photo), sentAt(photo))}
                    onClick={() => setOpenId(photo.id)}
                  >
                    {t.removeFromScreen.moreOptions}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <Dialog
        open={open !== null}
        title={open === null ? '' : t.moderation.photoOf(authorOf(open))}
        onClose={() => setOpenId(null)}
        footer={
          open === null ? null : (
            <>
              {onToggleHighlight === undefined ? null : (
                <HighlightToggle
                  size="lg"
                  highlighted={open.highlighted === true}
                  onToggle={() => onToggleHighlight(open)}
                />
              )}
              <Button
                variant="danger"
                size="lg"
                block
                disabled={busy}
                aria-label={t.removeFromScreen.removeAt(authorOf(open), sentAt(open))}
                onClick={() => {
                  setOpenId(null)
                  remove(open)
                }}
              >
                {t.removeFromScreen.remove}
              </Button>
              {onReject === undefined ? null : (
                <Button
                  variant="ghost"
                  size="lg"
                  block
                  onClick={() => {
                    setOpenId(null)
                    setRejecting(open)
                  }}
                >
                  {t.moderation.rejectPhoto(authorOf(open))}
                </Button>
              )}
              {onDelete === undefined ? null : (
                <Button
                  variant="ghost"
                  size="lg"
                  block
                  disabled={busy}
                  aria-label={t.moderation.deletePhotoOf(authorOf(open))}
                  onClick={() => {
                    setOpenId(null)
                    onDelete(open)
                  }}
                >
                  {/* The dialog's title already names the photo: the short words fit one line. */}
                  {t.moderation.confirmDeleteLabel}
                </Button>
              )}
            </>
          )
        }
      >
        {open === null ? null : (
          <img
            className={styles['large']}
            src={open.displayUrl}
            alt={
              open.caption === null
                ? t.moderation.photoAlt(authorOf(open))
                : t.moderation.photoAltWithCaption(open.caption, authorOf(open))
            }
            decoding="async"
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={rejecting !== null}
        title={t.removeFromScreen.rejectTitle}
        description={t.removeFromScreen.rejectBody}
        confirmLabel={t.removeFromScreen.rejectConfirm}
        onConfirm={() => {
          if (rejecting !== null) onReject?.(rejecting)
          setRejecting(null)
        }}
        onCancel={() => setRejecting(null)}
      />
    </section>
  )
}
