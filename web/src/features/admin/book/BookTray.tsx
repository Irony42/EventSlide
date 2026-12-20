import { Button } from '../../../design-system/components/Button'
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
  /** The host is choosing the photograph that takes a place: every photograph of the tray is a button. */
  readonly choosing: boolean
  readonly busy: boolean
  readonly onChoose: (photoId: string) => void
  readonly onMore: () => void
  readonly onCancel: () => void
}

/**
 * « Photos hors du livre »: the published photographs the plan does not place, most loved first, sixty
 * at a time (the server's order). They are only touchable when the host is replacing one.
 */
export function BookTray({ tray, choosing, busy, onChoose, onMore, onCancel }: BookTrayProps) {
  const t = useTranslations()
  const e = t.bookEditor
  return (
    <section className={styles['tray']} aria-labelledby="book-tray-title">
      <div className={styles['head']}>
        <h2 id="book-tray-title" className={styles['title']}>
          {e.trayTitle}
        </h2>
        <span className={styles['count']}>{e.trayCount(tray.total)}</span>
        <span className={styles['hint']}>{choosing ? e.trayChoose : e.trayHint}</span>
        {choosing ? (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            {e.cancel}
          </Button>
        ) : null}
      </div>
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
    </section>
  )
}
