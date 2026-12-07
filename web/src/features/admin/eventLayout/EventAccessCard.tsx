import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { useToast } from '../../../design-system/components/useToast'
import type { EventDto } from '../../../lib/api/dto'
import { canManageEvent, isAfterEvening, isMutable } from '../../../lib/eventLifecycle'
import { formatDateTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { bringIntoView } from '../bringIntoView'
import { EventQrCard } from '../components/EventQrCard'
import { useRotateJoinCode } from '../hooks/useEventActions'
import { eventBase, sectionHref } from './eventSections'

/**
 * The way in for the guests: the code, the link, the QR and what is printed or sent from it
 * (surface: the host and the moderator). On the home page beside the "Maintenant" card, and on the
 * « QR code et lien » page of the menu.
 *
 * Changing the code is here and nowhere else, behind a confirmation that says what it costs: the
 * printed cards and the link already sent stop working. The toast that follows takes the host back
 * to this card, the one they print from (revue UX 30/10, HOT-2).
 */
export function EventAccessCard({
  event,
  onChanged,
  summary = false,
}: {
  readonly event: EventDto
  readonly onChanged: (event: EventDto) => void
  /**
   * After the evening the home page demotes the card to a sentence and a link: nobody can join any
   * more, so the QR code and "Changer le code" are not what the host comes for (revue UX 07/12, H9).
   * The menu's "QR code et lien" page keeps the whole card.
   */
  readonly summary?: boolean
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const toast = useToast()
  const rotate = useRotateJoinCode()
  const [rotating, setRotating] = useState(false)
  const qrHeading = useRef<HTMLHeadingElement>(null)
  const isOwner = canManageEvent(event.role)
  const api = useApi()
  // The checklist's line 3 (spec 38): the host launched the printing of the QR code. Best effort, the
  // owner's alone (a moderator has no checklist), and it never gets in the way of the print dialog.
  const notePrinted = () => {
    if (isOwner && event.status === 'draft') {
      api.acknowledgePreparation(event.slug, 'print').catch(() => undefined)
    }
  }

  const opensAt =
    event.scheduledOpenAt === null ? null : formatDateTime(event.scheduledOpenAt, locale)
  const draftNotice = opensAt === null ? t.admin.qrDraftNotice : t.admin.qrDraftNoticeOn(opensAt)

  const confirmRotate = () => {
    void rotate.run('rotate', event.slug).then((result) => {
      setRotating(false)
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      onChanged(result.value)
      toast.show(t.admin.codeRotated, {
        tone: 'success',
        action: {
          label: t.admin.codeRotatedAction,
          onAction: () => bringIntoView(qrHeading.current),
        },
      })
    })
  }

  if (summary && isAfterEvening(event.status)) {
    return (
      <Card as="h2" title={t.admin.accessTitle}>
        <p>{t.admin.accessEndedHint}</p>
        <Link to={sectionHref(event.slug, 'access')}>{t.admin.accessEndedLink}</Link>
      </Card>
    )
  }

  return (
    <>
      <EventQrCard
        eventName={event.name}
        joinCode={event.joinCode}
        joinUrl={event.joinUrl}
        titleRef={qrHeading}
        onPrint={notePrinted}
        // A draft's link and QR code lead to "no open evening" until the doors open (revue UX 07/12, G8a).
        {...(event.status === 'draft' ? { notice: draftNotice } : {})}
        // Both are for an event still in use: an archived one gets no empty row under the card.
        extraActions={
          event.status === 'archived' ? undefined : (
            <>
              <Link to={sectionHref(event.slug, 'print')}>{t.admin.printKitTitle}</Link>
              {isOwner && (event.status === 'draft' || event.status === 'live') ? (
                // The rehearsal (spec 38): a draft, and a live event whose host checks an hour before.
                <Link to={`${eventBase(event.slug)}/test`}>{t.preparation.testLink}</Link>
              ) : null}
              {isOwner ? (
                <Link to={sectionHref(event.slug, 'invitations')}>{t.guestInvite.host.title}</Link>
              ) : null}
              {isOwner && isMutable(event.status) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={rotate.busy}
                  onClick={() => setRotating(true)}
                  aria-haspopup="dialog"
                >
                  {t.admin.rotateJoinCode}
                </Button>
              ) : null}
            </>
          )
        }
      />
      <ConfirmDialog
        open={rotating}
        title={t.admin.rotateJoinCodeTitle}
        // Says what the change costs (the printed QR codes and the link already sent stop
        // working) and what it does not (the guests already joined).
        description={t.admin.rotateJoinCodeHint}
        confirmLabel={t.admin.rotateJoinCode}
        busy={rotate.busy}
        onConfirm={confirmRotate}
        onCancel={() => setRotating(false)}
      />
    </>
  )
}
