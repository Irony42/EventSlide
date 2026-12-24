import { useEffect, useRef, type TouchEvent } from 'react'
import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import { Dialog } from '../../../design-system/components/Dialog'
import { filmLook } from '../../../design-system/filmLook'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { GalleryPhotoDto } from '../../../lib/api/dto'
import styles from './GalleryViewer.module.css'

/** How far the finger travels before it is a swipe: the photo book's own figure (BookViewer). */
const SWIPE_PX = 50

export interface GalleryViewerProps {
  /** The photograph open in the viewer, or `null` when it is closed. */
  readonly photo: GalleryPhotoDto | null
  /** One-based, as the guest counts. */
  readonly position: number
  readonly total: number
  /** The film look of a disposable-camera evening (spec 23): on the image, never on the download. */
  readonly film?: boolean
  readonly onClose: () => void
  /** Towards the photograph before this one; absent on the first, where the control is disabled. */
  readonly onPrevious?: (() => void) | undefined
  /** Towards the next one; absent on the last of those loaded. */
  readonly onNext?: (() => void) | undefined
}

/**
 * One photograph, larger, with the thing a guest came for: the full-resolution download.
 *
 * The download is a plain link with `download`, not a fetch. The file is a camera's worth
 * of pixels, and the browser's own download manager is the right tool for it — buffering it
 * through JavaScript on a phone is how a tab runs out of memory halfway through. The server
 * sends it as an attachment under a name it chose, so what lands on the phone is the
 * original and never this page.
 *
 * A clip shows its poster here and downloads as its transcode: the gallery is for keeping
 * the evening, not for watching it in a dialog.
 */
export function GalleryViewer({
  photo,
  position,
  total,
  onClose,
  film = false,
  onPrevious,
  onNext,
}: GalleryViewerProps) {
  const t = useTranslations()
  const viewing = photo !== null
  const previousButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)

  // The arrows of the keyboard walk the album, as the two buttons do. On the document and not on
  // the dialog: the focus starts on the close button, in the header, outside the body.
  useEffect(() => {
    if (!viewing) return
    const onKey = (event: KeyboardEvent) => {
      // A key held down repeats: one step per press, not a flood of history writes.
      if (event.repeat || event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key === 'ArrowLeft') onPrevious?.()
      else if (event.key === 'ArrowRight') onNext?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [viewing, onPrevious, onNext])

  // A swipe across the photograph turns it (spec 55, 4.5). One finger, mostly sideways: a vertical drag
  // is the dialog scrolling, two fingers are a zoom, and a zoomed page is panned with one.
  const swipeFrom = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const startSwipe = (event: TouchEvent) => {
    const finger = event.touches[0]
    const zoomed = (window.visualViewport?.scale ?? 1) > 1
    swipeFrom.current =
      event.touches.length === 1 && finger !== undefined && !zoomed
        ? { x: finger.clientX, y: finger.clientY }
        : null
  }
  const endSwipe = (event: TouchEvent) => {
    const from = swipeFrom.current
    const finger = event.changedTouches[0]
    swipeFrom.current = null
    if (from === null || finger === undefined) return
    const dx = finger.clientX - from.x
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= 2 * Math.abs(finger.clientY - from.y)) return
    if (dx < 0) onNext?.()
    else onPrevious?.()
  }

  // Reaching an end disables the button the keyboard was on, and a disabled button drops the
  // focus: hand it to the other one, so the journey goes on instead of falling to the page.
  useEffect(() => {
    const active = document.activeElement
    const lost =
      active === null ||
      active === document.body ||
      (active instanceof HTMLButtonElement && active.disabled)
    if (!viewing || !lost) return
    const other = onNext === undefined ? previousButton.current : nextButton.current
    other?.focus()
  }, [viewing, photo?.id, onPrevious, onNext])

  if (photo === null) return null

  // The caption is printed under the photograph, so a screen reader meets it there. As the
  // alt as well it was read twice, once as the image and once as the figure's caption; with
  // no caption the position in the album is all there is to say.
  const alt = photo.caption === null ? t.gallery.photoAlt(position) : ''

  return (
    <Dialog
      open
      title={t.gallery.viewerTitle(position, total)}
      onClose={onClose}
      footer={
        <a className={styles['download']} href={photo.downloadUrl} download>
          {photo.kind === 'clip' ? t.gallery.downloadClip : t.gallery.download}
        </a>
      }
    >
      <figure
        className={styles['figure']}
        onTouchStart={startSwipe}
        onTouchEnd={endSwipe}
        onTouchCancel={() => {
          swipeFrom.current = null
        }}
      >
        <img
          className={cx(styles['large'], filmLook(film))}
          src={photo.viewUrl}
          alt={alt}
          width={photo.width}
          height={photo.height}
        />
        {/* Content: the guest's own words, as they were on the wall. */}
        {photo.caption === null ? null : (
          <figcaption className={styles['caption']}>{photo.caption}</figcaption>
        )}
      </figure>
      <div className={styles['nav']}>
        <Button
          ref={previousButton}
          variant="secondary"
          onClick={onPrevious}
          disabled={onPrevious === undefined}
        >
          {t.gallery.previousPhoto}
        </Button>
        <Button
          ref={nextButton}
          variant="secondary"
          onClick={onNext}
          disabled={onNext === undefined}
        >
          {t.gallery.nextPhoto}
        </Button>
      </div>
    </Dialog>
  )
}
