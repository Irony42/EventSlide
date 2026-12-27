import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { useToast } from '../../../design-system/components/useToast'
import type { EventDto } from '../../../lib/api/dto'
import {
  canManageEvent,
  canRotateJoinCode,
  isAfterEvening,
  isMutable,
} from '../../../lib/eventLifecycle'
import { formatDateTime } from '../../../lib/format'
import { parseLocale } from '../../../lib/i18n/locale'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { EventQrCard } from '../components/EventQrCard'
import { useRotateJoinCode } from '../hooks/useEventActions'
import { eventBase, sectionHref } from './eventSections'

/**
 * The way in for the guests: the code, the link, the QR and what is printed or sent from it
 * (surface: the host and the moderator). On the home page beside the "Maintenant" card, and on the
 * « QR code et lien » page of the menu.
 *
 * Changing the code is here and nowhere else, behind a confirmation that says what it costs: the
 * printed cards and the link already sent stop working. The toast that follows takes the host to the
 * « Cartes et affiche » workshop, where the new cards are printed (revue UX 30/10, HOT-2; 08/12).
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
  const navigate = useNavigate()
  const isOwner = canManageEvent(event.role)
  // Printing is the « Cartes et affiche » workshop's, which an archived event no longer has. The
  // workshop also ticks the checklist's print line (spec 38) when the host prints there.
  const printTo = event.status === 'archived' ? undefined : sectionHref(event.slug, 'print')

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
      // The printed cards are out of date: the toast leads to the workshop that prints new ones. A
      // code changes only before the archive, so the event still has one.
      toast.show(t.admin.codeRotated, {
        tone: 'success',
        action: {
          label: t.admin.codeRotatedAction,
          onAction: () => navigate(sectionHref(event.slug, 'print')),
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
        {...(printTo === undefined ? {} : { printTo })}
        // The link leads nowhere once the evening is over (spec 51): no snippet to paste on a site.
        {...(isAfterEvening(event.status)
          ? {}
          : {
              siteSnippet: {
                slug: event.slug,
                language: parseLocale(event.settings.wallLanguage) ?? 'fr',
              },
            })}
        // A draft's link and QR code lead to "no open evening" until the doors open (revue UX 07/12, G8a).
        {...(event.status === 'draft' ? { notice: draftNotice } : {})}
        // All the owner's, and for an event still in use: a moderator, or an archived event, gets no
        // empty row under the card.
        extraActions={
          event.status === 'archived' || !isOwner || event.suspended === true ? undefined : (
            <>
              {event.status === 'draft' || event.status === 'live' ? (
                // The rehearsal (spec 38): a draft, and a live event whose host checks an hour before.
                <Link to={`${eventBase(event.slug)}/test`}>{t.preparation.testLink}</Link>
              ) : null}
              <Link to={sectionHref(event.slug, 'invitations')}>{t.guestInvite.host.title}</Link>
              {isMutable(event.status) && canRotateJoinCode(event.role) ? (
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
