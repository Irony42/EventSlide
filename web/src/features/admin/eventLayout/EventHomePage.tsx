import { useRef, type ReactNode, useLayoutEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { GuidedTour } from '../../../design-system/components/GuidedTour'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Medallion } from '../../../design-system/components/Medallion'
import { Notice } from '../../../design-system/components/Notice'
import { initialsOf } from '../../../lib/initials'
import { cx } from '../../../design-system/classNames'
import { removerFacts } from '../../../lib/removerFacts'
import { revealBandOf } from '../revealBand'
import { useAbout } from '../../../lib/useAbout'
import { useClientLimits } from '../../../lib/useClientLimits'
import { messageForCode } from '../../../lib/i18n/translations'
import { useServerNow } from '../../../lib/useServerNow'
import { formatDateTime, formatDay } from '../../../lib/format'
import { eveningZone } from '../../../lib/invite/timeZones'
import { daysUntil } from '../preparation/preparationView'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import {
  allowsModeration,
  canDuplicateEvent,
  canManageEvent,
  isAfterEvening,
  lifecycleActions,
  offersSupport,
} from '../../../lib/eventLifecycle'
import type { PanelDestination } from '../components/EventDestinationTile'
import { EventNowCard } from '../components/EventNowCard'
import { EventStatusBadge } from '../components/EventStatusBadge'
import { LifecycleConfirmDialog } from '../components/LifecycleConfirmDialog'
import { RemoveFromScreenBlock } from '../components/RemoveFromScreenBlock'
import { SuspensionScreen } from '../components/SuspensionScreen'
import { StorageMeter } from '../components/StorageMeter'
import { SupportCard } from '../components/SupportCard'
import { RevealBanner } from '../RevealBanner'
import { AlbumDeletionBand } from '../AlbumDeletionBand'
import { deletionMoment } from '../albumDeletion'
import { scheduleMoment, upcomingMoves } from '../eventSchedule'
import { useAlbumExport } from '../hooks/useAlbumExport'
import { useEventTour } from '../hooks/useEventTour'
import { eventTourSteps } from '../eventTour'
import { useLifecycleTransition } from '../hooks/useLifecycleTransition'
import { EventAccessCard } from './EventAccessCard'
import { sectionHref } from './eventSections'
import { useEventPage } from './useEventPage'
import { FeedbackCard } from '../feedback/FeedbackCard'
import { AlbumCard } from '../albumCard/AlbumCard'
import { isAlbumCardCandidate } from '../albumCard/albumCardRule'
import styles from './EventHomePage.module.css'

/** Where each tile of the "Maintenant" card that used to scroll to a panel now leads. */
const PANEL_SECTION = {
  guestbook: 'guestbook',
  challenge: 'challenge',
  missions: 'missions',
  guests: 'guests',
  moderators: 'moderators',
  bestOf: 'bestOf',
  book: 'book',
} as const satisfies Record<PanelDestination, string>

/**
 * The event's home page: what the moment asks for, and the way in for the guests (surface: the
 * host and the moderator; the screen they come back to during the evening).
 *
 * It holds the **"Maintenant" card**, which changes with the status (getting ready, the queue and
 * the screen, the album), beside the **access card** (code, link, a small QR that prints large),
 * and what must not be missed above them: the disposable camera's reveal, a schedule that was
 * thrown away, the album's deletion date. Everything else is a page of its own in the menu, so
 * this page stays one screen high instead of the seven the event page used to be.
 */
export function EventHomePage() {
  const t = useTranslations()
  const { locale } = useLocale()
  const { event, replace, offsetMs, albumUrl, revealControl, preparation, setTouring } =
    useEventPage()
  const transition = useLifecycleTransition(replace)
  const navigate = useNavigate()
  const { links } = useAbout()
  // A suspended client's event is read and nothing else (`403 client.suspended`): the page says so
  // and leaves out what the server would refuse.
  const suspended = event.suspended === true
  const { clients, contact } = useClientLimits()
  /** The reader is of the frozen account, and not only invited to one of its events. */
  const ownAccount = clients.some((client) => client.suspended)

  // When the album goes, on the server's clock (spec 22): the band is on the page from 30 days before.
  const nowMs = useServerNow(offsetMs)
  const purgeAt = event.purge?.at ?? null
  const moment = deletionMoment(purgeAt, nowMs, event.purge?.offboarding === true)
  const archive = useAlbumExport(event.slug, moment !== null)

  const tour = useEventTour({ status: event.status, pendingCount: event.pendingCount })
  const tourButton = useRef<HTMLButtonElement>(null)
  // Before the paint, so the tour's first measure finds the menu's entries on screen.
  const touring = tour.open && !suspended
  useLayoutEffect(() => {
    setTouring(touring)
    return () => setTouring(false)
  }, [touring, setTouring])

  const remover = removerFacts({
    status: event.status,
    moderation: event.settings.moderation,
    revealHeld: revealBandOf(event, nowMs)?.kind === 'waiting',
  })
  const isOwner = canManageEvent(event.role)
  // The owner's checklist of a draft (spec 38); nothing is asked for a moderator or once the doors are open.
  const settingsPath = sectionHref(event.slug, 'settings')
  const openPanel = (panel: PanelDestination) =>
    void navigate(sectionHref(event.slug, PANEL_SECTION[panel]))

  // How far the evening is: it orders the whole preparation (spec 41). The day itself is the carton's
  // eyebrow above the name (spec 42), so the facts do not print it a second time. A draft alone counts
  // down: once the doors have opened, or closed again, "in 10 days" would be false (spec 54, 1.10).
  const startDays =
    event.startsAt === null || event.status !== 'draft'
      ? null
      : daysUntil(event.startsAt, nowMs, eveningZone(event.timeZone))
  const startFacts = startDays === null || startDays < 0 ? null : t.preparation.daysUntil(startDays)

  const discardedAt =
    event.scheduleDiscardedAt === null
      ? null
      : (formatDateTime(event.scheduleDiscardedAt, locale) ?? event.scheduleDiscardedAt)
  const actions = lifecycleActions(event.status, t, event.role)
  // The printed start, when the host gave one (spec 42): the carton says the day, never the place.
  const startDay =
    event.startsAt === null
      ? null
      : (formatDay(event.startsAt, locale, eveningZone(event.timeZone)) ?? null)

  // What is armed to happen by itself, so the host on the day does not open the doors "to be
  // safe" (revue UX 30/10, HOT-10). Editing it is the settings page's, which is the owner's.
  const scheduleTexts = upcomingMoves(event.status, event).flatMap((move) => {
    const at = scheduleMoment(move.at, new Date(), locale)
    if (at === null) return []
    const text =
      move.kind === 'open'
        ? at.today
          ? t.admin.autoOpenAt(at.text)
          : t.admin.autoOpenOn(at.text)
        : at.today
          ? t.admin.autoCloseAt(at.text)
          : t.admin.autoCloseOn(at.text)
    return [<span key={move.kind}>{text}</span>]
  })
  const schedule: ReactNode | undefined =
    scheduleTexts.length === 0 ? undefined : (
      <p className={styles['schedule']}>
        {scheduleTexts}
        {isOwner ? <Link to={settingsPath}>{t.admin.autoEdit}</Link> : null}
      </p>
    )

  const lifecycle: ReactNode | undefined = !isOwner ? undefined : actions.length === 0 ? (
    <p className={styles['archived']}>{t.admin.settingsReadOnly}</p>
  ) : (
    <>
      {actions.map((action) => (
        <Button
          key={action.to}
          variant={action.primary ? 'primary' : 'secondary'}
          loading={transition.isPending(`${event.slug}:${action.to}`)}
          disabled={transition.busy}
          onClick={() =>
            transition.request({
              slug: event.slug,
              eventName: event.name,
              from: event.status,
              to: action.to,
              heldReveal: event.reveal?.enabled === true && !event.reveal.revealed,
              pendingCount: event.pendingCount,
            })
          }
        >
          {action.label}
        </Button>
      ))}
    </>
  )

  return (
    <div className={styles['page']}>
      <header className={cx(styles['header'], styles['screenOnly'])}>
        <div className={styles['identity']}>
          <Medallion size="sm" initials={initialsOf(event.name)} />
          {startDay === null ? null : <Eyebrow id="event-day">{startDay}</Eyebrow>}
          <h1 className={styles['title']}>{event.name}</h1>
        </div>
        <div className={styles['facts']}>
          <EventStatusBadge status={event.status} />
          {startFacts === null ? null : <span data-testid="event-start">{startFacts}</span>}
          <span>{t.admin.photos(event.photoCount)}</span>
          <span>{t.admin.guests(event.guestCount)}</span>
          {event.pendingCount > 0 ? (
            <Badge tone="warning">{t.moderation.pending(event.pendingCount)}</Badge>
          ) : null}
          {/* The next evening from this one ("Repartir d'une de vos soirées"): the owner's. */}
          {canDuplicateEvent(event.role) && !suspended ? (
            <Link
              className={styles['duplicateLink']}
              to={`/admin/events/new?from=${encodeURIComponent(event.slug)}`}
            >
              {t.admin.duplicate.link}
            </Link>
          ) : null}
          {suspended ? null : (
            <Button
              ref={tourButton}
              size="sm"
              variant="ghost"
              onClick={tour.replay}
              aria-haspopup="dialog"
              data-tour="tourButton"
              className={styles['tourButton']}
            >
              {t.admin.tourButton}
            </Button>
          )}
        </div>
        {isAfterEvening(event.status) &&
        !suspended &&
        event.pendingCount > 0 &&
        allowsModeration(event.status) ? (
          // The queue is not for the screen any more: what is not approved is not in the album (revue UX 07/12, H9).
          <Notice tone="warning" variant="boxed">
            {t.admin.afterPendingNotice}{' '}
            <Link to={sectionHref(event.slug, 'moderation')}>{t.admin.afterPendingAction}</Link>
          </Notice>
        ) : null}
        {discardedAt === null ? null : (
          <Notice tone="warning" role="status" variant="boxed">
            {t.admin.scheduleDiscarded(discardedAt)}{' '}
            {isOwner && !suspended ? (
              <Link to={settingsPath}>{t.admin.scheduleDiscardedAction}</Link>
            ) : null}
          </Notice>
        )}
      </header>

      {!suspended ? null : ownAccount ? (
        <SuspensionScreen contact={contact} />
      ) : (
        <Notice tone="warning" role="status" variant="boxed">
          {messageForCode('client.suspended', t)}
        </Notice>
      )}

      {/* The disposable camera's reveal, where the host looks first (spec 23b): nothing while the
          mode is off or once the evening is revealed. */}
      {suspended ? null : (
        <div className={styles['screenOnly']}>
          <RevealBanner control={revealControl} />
        </div>
      )}

      {/* The day after: the album to take and to share, with its date (specs 22 and 55). Any
          moderator takes it; the share is the owner's. Also on any event with a date in reach. */}
      {(!suspended || event.purge?.offboarding === true) &&
      (isAfterEvening(event.status) || moment !== null) ? (
        // The tour's "now" card after the evening: it is the card that follows the evening.
        <div className={styles['screenOnly']} data-tour="now">
          <AlbumDeletionBand
            slug={event.slug}
            at={purgeAt}
            moment={moment}
            archive={archive}
            albumUrl={albumUrl}
            shareHref={isOwner && !suspended ? sectionHref(event.slug, 'share') : undefined}
            {...(event.purge === undefined ? {} : { voices: event.purge.voices })}
          />
        </div>
      ) : null}

      {/* Send the album to the guests, before the favour asked of the host below. Only for an owner of
          a finished event with something to show, so the link is read for no one else. */}
      {!suspended && isAlbumCardCandidate(event) ? (
        <div className={styles['screenOnly']}>
          <AlbumCard event={event} />
        </div>
      ) : null}

      {/* After the party (spec 43): only when this is the event the account is asked about. */}
      {isOwner ? (
        <div className={styles['screenOnly']}>
          <FeedbackCard eventSlug={event.slug} />
        </div>
      ) : null}

      {/* No queue, no screen, no next step, and no code to hand out: all of it is refused. */}
      {suspended ? null : (
        <div className={styles['leadContainer']}>
          <div className={styles['lead']}>
            <div className={styles['screenOnly']}>
              <EventNowCard
                event={event}
                onOpenPanel={openPanel}
                tourNow={!isAfterEvening(event.status) && moment === null}
                {...(isOwner && event.status === 'draft' ? { preparation } : {})}
                schedule={schedule}
                lifecycle={lifecycle}
              />
            </div>
            {/* Wrapped for the guided tour: the card is the grid's second track, and takes the whole row when
              there is no "Maintenant" card to draw. */}
            <div className={styles['access']} data-tour="access">
              <EventAccessCard event={event} onChanged={replace} summary />
            </div>
          </div>
        </div>
      )}

      {remover.shown && !suspended ? (
        <div className={styles['screenOnly']}>
          <RemoveFromScreenBlock slug={event.slug} facts={remover} />
        </div>
      ) : null}

      {/* The room the album takes against the event's quota, where the host looks during the evening
          (a full quota stops the uploads), and when a client's live window ends. The album's page
          says it again, beside the download. */}
      <div className={cx(styles['storage'], styles['screenOnly'])}>
        <StorageMeter usedBytes={event.usedBytes} quotaBytes={event.quotaBytes} />
        {/* The end of the opening time is news of a running evening only (spec 54, 1.10). */}
        {event.liveWindowEnd === undefined || event.status !== 'live' ? null : (
          <p className={styles['liveWindow']}>
            {t.clientSpace.liveWindowEnd(
              formatDateTime(event.liveWindowEnd, locale) ?? event.liveWindowEnd,
            )}
          </p>
        )}
      </div>

      {/* Once the event is closed, and only where the operator set `DONATION_URL` (roadmap G4-02). */}
      {offersSupport(event.status) && links.donate !== undefined ? (
        <div className={styles['screenOnly']}>
          <SupportCard eventId={event.id} donateUrl={links.donate} budgetUrl={links.budget} />
        </div>
      ) : null}

      <LifecycleConfirmDialog
        request={transition.asking}
        busy={transition.busy}
        onConfirm={transition.confirm}
        onCancel={transition.cancel}
      />

      <GuidedTour
        open={touring}
        steps={eventTourSteps(
          {
            name: event.name,
            status: event.status,
            role: event.role,
            moderation: event.settings.moderation,
          },
          t,
        )}
        onFinish={tour.close}
        onDismiss={tour.close}
        returnFocusRef={tourButton}
      />
    </div>
  )
}
