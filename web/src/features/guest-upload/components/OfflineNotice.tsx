import { Button } from '../../../design-system/components/Button'
import { StatusIcon } from '../../../design-system/components/StatusIcon'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './OfflineNotice.module.css'

/**
 * What the device is still holding, and the promise that it will be sent.
 *
 * The one place on the guest surface that survives a reload, a closed tab and a flat
 * evening of bad Wi-Fi: it reads the outbox rather than this session's upload rows, so
 * a guest who returns an hour later sees the same count they left behind.
 *
 * Rendered as a status region, not an alert. Nothing has gone wrong — the photos are
 * safe — and an `alert` would interrupt whatever a screen-reader user was doing to say
 * so.
 */

export interface OfflineNoticeProps {
  readonly waiting: number
  readonly draining: boolean
  readonly onSendNow: () => void
  /**
   * Whether this phone can send the photos with the page closed (Background Sync). When it
   * cannot — every iPhone — the sentence tells the guest to keep the page open instead of
   * saying they may close it: see `useBackgroundSync`.
   */
  readonly canCloseSafely: boolean
  /**
   * Voice recordings waiting beside the photos (spec 25). The voice queue is drained by the page alone,
   * so while one waits the sentence is the strictest of the two ("gardez cette page ouverte"), which is
   * true for both.
   */
  readonly voiceWaiting?: number
  /** One line, for the folded bar: the icon and the count, without the hint and the button. */
  readonly compact?: boolean
  /** Said without "Réessayer maintenant", while a guestbook message is written (spec 55, 3.9). */
  readonly quiet?: boolean
}

export function OfflineNotice({
  waiting,
  draining,
  onSendNow,
  canCloseSafely,
  voiceWaiting = 0,
  compact = false,
  quiet = false,
}: OfflineNoticeProps) {
  const t = useTranslations()
  // Rendered only when there is something to say. An empty reassurance sitting above
  // the picker all evening would be noise, and it would push the composer down.
  if (waiting === 0) return null

  return (
    <section
      className={styles[compact ? 'compact' : 'notice']}
      role="status"
      data-testid="offline-notice"
    >
      {/* A span of its own rather than a class on the glyph: it carries the tone's colour and
          keeps the glyph from shrinking in the row. */}
      <span className={styles['icon']}>
        <StatusIcon tone="warning" />
      </span>

      <div className={styles['body']}>
        <p className={styles['title']} data-testid="offline-waiting">
          {t.upload.offlineTitle(waiting)}
        </p>
        {compact ? null : (
          <p className={styles['hint']}>
            {draining
              ? t.upload.offlineSending
              : voiceWaiting > 0
                ? t.guestbookVoice.offlineHintKeepOpen
                : canCloseSafely
                  ? t.upload.offlineHint
                  : t.upload.offlineHintNoSync}
          </p>
        )}
      </div>

      {/* A guest who can see a bar of signal should not have to wait for the browser to
          agree. The drain is idempotent, so pressing it while offline costs nothing. */}
      {compact || quiet ? null : (
        <Button size="sm" variant="secondary" loading={draining} onClick={onSendNow}>
          {t.upload.offlineRetry}
        </Button>
      )}
    </section>
  )
}
