import { useEffect, useRef } from 'react'
import { Button } from '../../../design-system/components/Button'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import { IconButton } from '../../../design-system/components/IconButton'
import { cx } from '../../../design-system/classNames'
import type { BookDraftDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookTray.module.css'

/** « ♥ 15 »: drawn small over the photograph, spelled out (« 15 cœurs ») for a screen reader. Nothing for a photograph nobody loved. */
function Hearts({ count, label }: { readonly count: number; readonly label: string }) {
  if (count < 1) return null
  return (
    <span className={styles['hearts']} role="img" aria-label={label}>
      <span aria-hidden="true">♥ {count}</span>
    </span>
  )
}

export interface BookTrayProps {
  readonly tray: BookDraftDto['tray']
  /** The drawer is out. Closed, nothing of it is drawn. */
  readonly open: boolean
  /** The host is choosing the photograph that takes a place: every photograph of the tray is a button. */
  readonly choosing: boolean
  readonly busy: boolean
  readonly onChoose: (photoId: string) => void
  readonly onMore: () => void
  /** The cross, and Escape: pushes the drawer back (and gives up the choice, if one was going on). */
  readonly onClose: () => void
  /** `foot`: a row of photographs along the foot of the stage (the full-screen editor), not a drawer on its right. */
  readonly placement?: 'side' | 'foot' | 'sheet'
}

/**
 * « Photos hors du livre », a drawer over the right edge of the stage (a sheet over the foot of the screen on a
 * phone): the published photographs the plan does not place, most loved first, sixty at a time (the server's
 * order). They are only touchable when the host is replacing one. It takes no room while it is shut.
 */
export function BookTray({
  tray,
  open,
  choosing,
  busy,
  onChoose,
  onMore,
  onClose,
  placement = 'side',
}: BookTrayProps) {
  const t = useTranslations()
  const e = t.bookEditor
  const closeButton = useRef<HTMLButtonElement>(null)
  // Out, the drawer takes the focus (the close button): a keyboard host who asked for it is in it.
  // and gives it back to what had it (the button that asked) when it shuts.
  useEffect(() => {
    if (!open) return undefined
    const before = document.activeElement
    closeButton.current?.focus()
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <aside
      id="book-tray"
      className={cx(
        styles['tray'],
        placement === 'foot' && styles['foot'],
        placement === 'sheet' && styles['inSheet'],
      )}
      aria-labelledby="book-tray-title"
    >
      <div className={styles['head']}>
        <h2 id="book-tray-title" className={styles['title']}>
          {e.trayTitle}
        </h2>
        <IconButton
          ref={closeButton}
          aria-label={e.trayClose}
          icon={<CloseIcon />}
          variant="solid"
          onClick={onClose}
        />
      </div>
      <p className={styles['count']}>{e.trayCount(tray.total)}</p>
      <p className={styles['hint']}>{choosing ? e.trayChoose : e.trayHint}</p>
      {tray.total === 0 ? (
        <p className={styles['empty']}>{e.trayEmpty}</p>
      ) : (
        <ul className={cx(styles['photos'], choosing && styles['choosing'])}>
          {tray.photos.map((photo, index) => (
            <li key={photo.id}>
              {choosing ? (
                <button
                  type="button"
                  className={styles['photo']}
                  disabled={busy}
                  aria-label={e.trayPhotoChoose(index + 1, tray.total)}
                  onClick={() => onChoose(photo.id)}
                >
                  <img src={photo.thumbUrl} alt="" loading="lazy" />
                  <Hearts count={photo.hearts} label={e.photoHearts(photo.hearts)} />
                </button>
              ) : (
                <span className={styles['photo']}>
                  <img src={photo.thumbUrl} alt={e.trayPhotoAlt} loading="lazy" />
                  <Hearts count={photo.hearts} label={e.photoHearts(photo.hearts)} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {tray.photos.length < tray.total ? (
        <Button variant="secondary" size="sm" onClick={onMore}>
          {e.trayMore}
        </Button>
      ) : null}
    </aside>
  )
}
