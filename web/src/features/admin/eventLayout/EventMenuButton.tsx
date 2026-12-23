import { useCallback, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import type { EventDto, PreparationDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { unseenLabel } from '../../../lib/rsvp/rsvpList'
import { EventNav } from './EventNav'
import styles from './EventMenuButton.module.css'

/**
 * The workshops' way to the menu (spec 54, point 5.2; surface: the host, laptop and tablet): a
 * button that says « Menu » and opens the whole menu over the page, so the preview keeps the width
 * the column would take. Escape, the close button and a click outside close it, and the focus goes
 * back to the button (the `Dialog` does). Following an entry closes it too.
 *
 * The button carries what waits, as the column's badges did.
 */
export function EventMenuButton({
  event,
  preparation,
  messages,
}: {
  readonly event: Parameters<typeof EventNav>[0]['event'] & Pick<EventDto, 'slug'>
  readonly preparation: PreparationDto | null
  readonly messages: number
}) {
  const t = useTranslations()
  const { pathname } = useLocation()
  // The page the panel was opened on: once the address moves on, it is closed.
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  const open = openedOn === pathname
  const close = useCallback(() => setOpenedOn(null), [])
  const replies = event.unseenRsvps ?? 0
  const waiting = event.pendingCount + messages + replies

  return (
    <div className={styles['wrap']}>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpenedOn(pathname)}
      >
        <span aria-hidden="true">☰ </span>
        {t.eventMenu.open}
        {waiting === 0 ? null : (
          <>
            <span className={styles['count']} aria-hidden="true">
              {waiting}
            </span>
            <VisuallyHidden>
              {[
                event.pendingCount > 0 ? t.moderation.pending(event.pendingCount) : null,
                messages > 0 ? t.moderation.messagesPendingAnnounce(messages) : null,
                replies > 0 ? unseenLabel(replies, t.rsvp.list) : null,
              ]
                .filter((sentence) => sentence !== null)
                .map((sentence) => `, ${sentence}`)
                .join('')}
            </VisuallyHidden>
          </>
        )}
      </Button>
      <Dialog open={open} title={t.eventMenu.label} onClose={close} className={styles['drawer']}>
        {/* A link closes the panel, the page's own included. */}
        <div onClickCapture={(click) => (click.target as Element).closest('a') && close()}>
          <EventNav event={event} preparation={preparation} messages={messages} inDrawer />
        </div>
      </Dialog>
    </div>
  )
}
