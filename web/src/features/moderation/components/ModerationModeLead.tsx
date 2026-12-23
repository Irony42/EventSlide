import { Link } from 'react-router-dom'
import { cx } from '../../../design-system/classNames'
import { canManageEvent, isAfterEvening, isMutable } from '../../../lib/eventLifecycle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { EventDto } from '../../../lib/api/dto'
import type { ConsoleTab } from './consoleTabIds'
import styles from './ModerationModeLead.module.css'

export interface ModerationModeLeadProps {
  readonly event: EventDto
  /** What the sentence is about: the photos and their screen, or the guestbook's messages. */
  readonly tab: ConsoleTab
  readonly className?: string | undefined
}

/**
 * The console's sentence under automatic publication (spec 54, 1.2), with the way to the setting.
 *
 * It reads the settings, because a fixed one was false: nothing waits for a validation here. It speaks of
 * the screen for photos only, and not while the disposable camera holds them back (spec 23); messages
 * may never reach a wall, so theirs speaks of publishing. The link is for who may change the setting.
 *
 * Over, the evening takes no photo any more: the line is left blank, so that nothing moves. Messages are
 * still taken after the closing (`acceptsGuestbookEntries`), not once archived.
 */
export function ModerationModeLead({ event, tab, className }: ModerationModeLeadProps) {
  const t = useTranslations()
  const held = event.reveal?.enabled === true && !event.reveal.revealed
  const sentence =
    tab === 'messages'
      ? t.moderation.introAutoMessages
      : held
        ? t.moderation.introAutoHeld
        : t.moderation.introAuto

  if (tab === 'messages' ? event.status === 'archived' : isAfterEvening(event.status)) {
    return <p className={cx(styles['lead'], className)}>{'\u00a0'}</p>
  }

  return (
    <p className={cx(styles['lead'], className)}>
      {sentence}
      {canManageEvent(event.role) && isMutable(event.status) ? (
        <>
          {' '}
          <Link
            className={styles['link']}
            aria-label={t.moderation.modeSettingName}
            to={`/admin/events/${event.slug}/settings#guests`}
          >
            {t.moderation.modeSettingLink}
          </Link>
        </>
      ) : null}
    </p>
  )
}
