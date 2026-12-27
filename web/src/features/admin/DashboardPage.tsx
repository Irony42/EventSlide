import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { EventSummaryDto } from '../../lib/api/dto'
import { dashboardOrder } from './dashboardOrder'
import { Badge } from '../../design-system/components/Badge'
import { Button } from '../../design-system/components/Button'
import { Card } from '../../design-system/components/Card'
import { Eyebrow } from '../../design-system/components/Eyebrow'
import { Medallion } from '../../design-system/components/Medallion'
import { themeSurfaceProps } from '../../design-system/eventTheme'
import { EmptyState } from '../../design-system/components/EmptyState'
import { VisuallyHidden } from '../../design-system/components/VisuallyHidden'
import { formatDay } from '../../lib/format'
import { eveningZone } from '../../lib/invite/timeZones'
import type { Locale } from '../../lib/i18n/locale'
import { initialsOf } from '../../lib/initials'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { Async } from '../../design-system/components/Async'
import { EventStatusBadge } from './components/EventStatusBadge'
import { CeilingBanner } from './components/CeilingBanner'
import { LifecycleConfirmDialog } from './components/LifecycleConfirmDialog'
import { StorageMeter } from './components/StorageMeter'
import { SuspensionScreen } from './components/SuspensionScreen'
import {
  allowsModeration,
  canDuplicateEvent,
  canManageEvent,
  lifecycleActions,
  linksToWall,
} from '../../lib/eventLifecycle'
import { useEvent, useEventList } from './hooks/useEventData'
import { AmbianceMarker } from '../../design-system/components/AmbianceMarker'
import { useLifecycleTransition } from './hooks/useLifecycleTransition'
import { useClientLimits } from '../../lib/useClientLimits'
import { FeedbackCard } from './feedback/FeedbackCard'
import styles from './DashboardPage.module.css'

const NEW_EVENT_PATH = '/admin/events/new'
const CLIENT_SPACE_PATH = '/admin/client'

/** Surface: the host's laptop. The first screen a new host sees after signing in. */
export function DashboardPage() {
  const t = useTranslations()
  const { locale } = useLocale()
  const events = useEventList()
  // The caller's own clients and their ceilings; empty on a box with no client space, in which
  // case nothing below renders and the page is what it always was.
  const { clients, contact } = useClientLimits()
  const suspended = clients.some((client) => client.suspended)

  // Refetched rather than patched in place: closing an event changes counts the summary
  // carries, and a card showing stale figures next to a fresh status is worse than a second
  // request on a list this size.
  const transition = useLifecycleTransition(events.reload)

  const card = (event: EventSummaryDto) => (
    <li key={event.id}>
      <Card
        {...themeSurfaceProps(event.theme, 'guest', { preview: true })}
        data-template-preview="guest"
        className={styles['eventCard']}
        role="region"
        aria-labelledby={`event-name-${event.id}`}
        // Nothing for a suspended client's event: the queue, the wall and every change are refused.
        footer={
          event.suspended === true ? undefined : (
            <>
              {/* A draft has nothing to moderate and no wall to open: its card offers only what works
                          (the rehearsal, going live, archiving), revue UX 07/12, H14. */}
              {allowsModeration(event.status) && event.status !== 'draft' ? (
                <Link
                  className={styles['actionLink']}
                  to={`/admin/events/${event.slug}/moderation`}
                >
                  {t.admin.openModeration}
                </Link>
              ) : null}
              {event.status === 'draft' ? (
                /* The owner of a draft: its wall exists only while a rehearsal runs, so the way in
                            is the rehearsal. */
                canManageEvent(event.role) ? (
                  <Link className={styles['actionLink']} to={`/admin/events/${event.slug}/test`}>
                    {t.preparation.testLink}
                  </Link>
                ) : null
              ) : linksToWall(event.status) ? (
                <>
                  {/* A tab of its own, like the event page's tile: the wall has no way back to
                              the console. The hint describes the link without joining its name. */}
                  <Link
                    className={styles['actionLink']}
                    to={`/e/${event.slug}/display`}
                    target="_blank"
                    rel="noopener"
                    aria-describedby={`wall-hint-${event.id}`}
                  >
                    {t.admin.openWall}
                  </Link>
                  <VisuallyHidden id={`wall-hint-${event.id}`}>
                    {t.about.opensInNewTab}
                  </VisuallyHidden>
                </>
              ) : null}
              {/* Starting the next evening from this one: the owner's, and not offered to a frozen
                          account, whose new-event page would only tell it so. The server decides. */}
              {canDuplicateEvent(event.role) && !suspended ? (
                <Link
                  className={styles['actionLink']}
                  to={`${NEW_EVENT_PATH}?from=${encodeURIComponent(event.slug)}`}
                  aria-describedby={`event-name-${event.id}`}
                >
                  {t.admin.duplicate.link}
                </Link>
              ) : null}
              {/* Last, and after the ways in: the thumb that aims at "Moderate" must not land on
                          a button that closes the evening (revue UX 30/10, NAV-1). The owner's: a
                          moderator's request to change the lifecycle is answered 403, so the buttons
                          are not offered to them. The server still decides. */}
              {(canManageEvent(event.role)
                ? lifecycleActions(event.status, t, event.role)
                : []
              ).map((action) => (
                <Button
                  key={action.to}
                  variant={action.primary ? 'primary' : 'secondary'}
                  size="sm"
                  loading={transition.isPending(`${event.slug}:${action.to}`)}
                  disabled={transition.busy}
                  onClick={() =>
                    transition.request({
                      slug: event.slug,
                      eventName: event.name,
                      from: event.status,
                      to: action.to,
                      pendingCount: event.pendingCount,
                    })
                  }
                >
                  {action.label}
                </Button>
              ))}
            </>
          )
        }
      >
        <div className={styles['identity']}>
          <Medallion size="sm" initials={initialsOf(event.name)} />
          {startOf(event, locale) === null ? null : (
            <Eyebrow id={`event-day-${event.id}`}>{startOf(event, locale)}</Eyebrow>
          )}
          {/* The card itself is never clickable — 1.0's tile was a `div role="button"` with a
                        nested button inside it. The name is the link, so it has an address and answers
                        the keyboard. */}
          <h2 id={`event-name-${event.id}`} className={styles['eventName']}>
            <Link className={styles['eventLink']} to={`/admin/events/${event.slug}`}>
              {event.name}
            </Link>
          </h2>
        </div>
        <div className={styles['facts']}>
          <EventStatusBadge status={event.status} />
          <span>{t.admin.photos(event.photoCount)}</span>
          <span>{t.admin.guests(event.guestCount)}</span>
          {event.pendingCount > 0 && allowsModeration(event.status) ? (
            <Badge tone="warning">{t.moderation.pending(event.pendingCount)}</Badge>
          ) : null}
        </div>
        {/*
                  No bar here: `GET /api/events` answers with summaries that carry no
                  quota, and a bar drawn against a ceiling the client invented would be
                  a number a host makes decisions on. The event page has the quota.
                */}
        {/* Nothing stored yet: "0 o utilisés" says nothing a host needs (revue UX 07/12, H14). */}
        {event.usedBytes > 0 ? (
          <StorageMeter usedBytes={event.usedBytes} quotaBytes={null} />
        ) : null}
      </Card>
    </li>
  )

  return (
    <div className={styles['page']}>
      {/* No logo of its own: the page's top bar already carries it (revue UX 07/12, H14). */}
      <div className={styles['header']}>
        <h1 className={styles['title']}>{t.admin.events}</h1>
        {clients.length > 0 ? (
          <Link className={styles['actionLink']} to={CLIENT_SPACE_PATH}>
            {t.clientSpace.spaceLink}
          </Link>
        ) : null}
        {suspended ? null : (
          <Link className={styles['newEvent']} to={NEW_EVENT_PATH}>
            {t.admin.newEvent}
          </Link>
        )}
      </div>

      {suspended ? <SuspensionScreen contact={contact} /> : null}
      {clients
        .filter((client) => !client.suspended)
        .map((client) => (
          <CeilingBanner key={client.id} limits={client} contact={contact} />
        ))}

      {/* After a party (spec 43): the server says whether, and about which event, to ask. */}
      <FeedbackCard />

      <Async
        state={events}
        label={t.admin.loading}
        empty={
          <EmptyState
            title={t.admin.eventsEmpty}
            description={t.preparation.firstEvent.hint}
            action={
              suspended ? undefined : (
                <Link className={styles['newEvent']} to={NEW_EVENT_PATH}>
                  {t.admin.newEvent}
                </Link>
              )
            }
          >
            {/* What a first event takes, in the order it is done: generic, so it is the same for a
              self-hoster and for a client of a box. The rehearsal is the last of the three. */}
            <ol className={styles['steps']}>
              <li>{t.preparation.firstEvent.essentials}</li>
              <li>{t.preparation.firstEvent.invite}</li>
              <li>{t.preparation.firstEvent.dayOf}</li>
            </ol>
          </EmptyState>
        }
      >
        {(list) => (
          <>
            {/* A host with one evening sees the dashboard in its ambiance too (ADR 0010, 28/10). */}
            {list.length === 1 && list[0] !== undefined ? (
              <SingleEventAmbiance slug={list[0].slug} />
            ) : null}
            <EventList events={dashboardOrder(list)} card={card} />
            <LifecycleConfirmDialog
              request={transition.asking}
              busy={transition.busy}
              onConfirm={transition.confirm}
              onCancel={transition.cancel}
            />
          </>
        )}
      </Async>
    </div>
  )
}

/** The events under way or to come as cards, then the archived ones, folded (spec 54, 5.3). */
function EventList({
  events,
  card,
}: {
  readonly events: ReturnType<typeof dashboardOrder>
  readonly card: (event: EventSummaryDto) => ReactNode
}) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const listId = useId()
  const { current, archived } = events
  return (
    <>
      {current.length === 0 ? null : <ul className={styles['list']}>{current.map(card)}</ul>}
      {archived.length === 0 ? null : (
        <div className={styles['archived']}>
          <Button
            variant="secondary"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((was) => !was)}
          >
            {t.admin.archivedEvents(archived.length)}
          </Button>
          <ul id={listId} className={styles['list']} hidden={!open}>
            {archived.map(card)}
          </ul>
        </div>
      )}
    </>
  )
}

/**
 * The ambiance of the host's only event, read with the event itself: the summaries the list
 * carries hold no theme, and one more read on a one-event dashboard is cheaper than widening
 * every summary on the wire. Nothing renders while it loads or if it fails.
 */
function SingleEventAmbiance({ slug }: { readonly slug: string }) {
  const event = useEvent(slug)
  return (
    <AmbianceMarker
      ambiance={event.data?.settings.theme.ambiance}
      custom={event.data?.settings.theme.custom}
      groundUrl={event.data?.settings.theme.groundUrl}
    />
  )
}

/** The printed day of an evening, or `null` when the host gave no start (the carton never says the place). */
const startOf = (event: EventSummaryDto, locale: Locale): string | null =>
  event.startsAt === undefined
    ? null
    : formatDay(event.startsAt, locale, eveningZone(event.timeZone))
