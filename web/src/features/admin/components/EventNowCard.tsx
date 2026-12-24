import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../../design-system/components/Notice'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import type { EventDto, EventStatus } from '../../../lib/api/dto'
import { canManageEvent, isAfterEvening } from '../../../lib/eventLifecycle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { UiText } from '../../../lib/i18n/translations'
import { asksForLogo, nowTiles } from '../eventOverview'
import type { PreparationController } from '../hooks/usePreparation'
import { PreparationCard } from '../preparation/PreparationCard'
import { preparationHeading } from '../preparation/preparationView'
import { EventDestinationTile, type PanelDestination } from './EventDestinationTile'
import { TileGroup } from './EventTiles'
import styles from './EventNowCard.module.css'

export interface EventNowCardProps {
  readonly event: Pick<
    EventDto,
    'slug' | 'status' | 'role' | 'pendingCount' | 'guestCount' | 'settings'
  >
  readonly albumUrl: string
  readonly onOpenPanel: (panel: PanelDestination) => void
  /**
   * The owner's list of a draft (spec 38, shown as the short card of spec 41): what the server has seen, line by line. Absent for a
   * moderator, who prepares nothing and keeps the short list of links that are theirs.
   */
  readonly preparation?: PreparationController
  /** What is armed to happen by itself (the opening, the closing) and the way to change it. */
  readonly schedule?: ReactNode
  /** The lifecycle's buttons: the owner's, so absent for a moderator. */
  readonly lifecycle?: ReactNode
  /** Whether the guided tour's "now" stop is this card: after the evening it is the album's. */
  readonly tourNow?: boolean
}

const HEADINGS: Readonly<
  Record<EventStatus, (text: UiText) => { readonly eyebrow: string; readonly title: string }>
> = {
  draft: (text) => ({ eyebrow: text.admin.nowDraftEyebrow, title: text.admin.nowDraftTitle }),
  live: (text) => ({ eyebrow: text.admin.nowLiveEyebrow, title: text.admin.nowLiveTitle }),
  closed: (text) => ({ eyebrow: text.admin.nowClosedEyebrow, title: text.admin.nowClosedTitle }),
  archived: (text) => ({
    eyebrow: text.admin.nowArchivedEyebrow,
    title: text.admin.nowArchivedTitle,
  }),
}

/**
 * The first card of the event page: what the moment asks of the host, and nothing else
 * (surface: the host and the moderator).
 *
 * Before the evening it is the short list of things to get ready, with the button that opens
 * the doors; during it, the queue (with what is waiting) and the screen; after it, what is made of
 * the album (the album itself has a card of its own above, spec 55). The lifecycle's next step sits at the bottom of the card, always in the
 * same place, with what is armed to happen by itself beside it: the host on the day must not
 * have to look for "Terminer la soirée", nor open the doors "to be safe".
 */
export function EventNowCard({
  event,
  albumUrl,
  onOpenPanel,
  preparation,
  schedule,
  lifecycle,
  tourNow = true,
}: EventNowCardProps) {
  const t = useTranslations()
  const titleId = useId()
  // An owner's draft whose checklist has answered is titled by where the host stands (spec 41); the rest by the status.
  const { eyebrow, title } =
    event.status === 'draft' && preparation !== undefined && preparation.data !== null
      ? preparationHeading(preparation.data, t)
      : HEADINGS[event.status](t)
  const tiles = nowTiles({
    status: event.status,
    role: event.role,
    allowGuestbook: event.settings.allowGuestbook,
  })

  // An archived event seen by a moderator: no tile, nothing armed, no lifecycle, so no heading over nothing.
  if (
    event.status !== 'draft' &&
    tiles.length === 0 &&
    schedule === undefined &&
    lifecycle === undefined
  ) {
    return null
  }

  return (
    // `data-tour`: the regions the first visit's guided tour lights (`eventTour.ts`).
    <section
      className={styles['card']}
      aria-labelledby={titleId}
      data-tour={tourNow ? 'now' : undefined}
    >
      <header className={styles['header']}>
        <p className={styles['eyebrow']}>{eyebrow}</p>
        <h2 id={titleId} className={styles['title']}>
          {title}
        </h2>
      </header>

      {event.status === 'draft' ? (
        preparation === undefined ? (
          <DraftSteps event={event} onOpenPanel={onOpenPanel} />
        ) : preparation.data === null && preparation.error !== null ? (
          // The checklist could not be read: the host keeps the links it always had, and is told why.
          <>
            <DraftSteps event={event} onOpenPanel={onOpenPanel} />
            <Notice tone="danger" variant="boxed">
              {preparation.error}
            </Notice>
          </>
        ) : preparation.data === null ? (
          <p className={styles['placeholder']} role="status">
            {t.preparation.loading}
          </p>
        ) : (
          <PreparationCard
            slug={event.slug}
            controller={preparation}
            asksForLogo={asksForLogo({
              role: event.role,
              logoUrl: event.settings.brand?.logoUrl,
            })}
          />
        )
      ) : tiles.length === 0 ? null : (
        <TileGroup size="large" stacked={isAfterEvening(event.status)}>
          {tiles.map((destination) => (
            <EventDestinationTile
              key={destination}
              destination={destination}
              size="large"
              event={event}
              albumUrl={albumUrl}
              onOpenPanel={onOpenPanel}
            />
          ))}
        </TileGroup>
      )}

      {schedule === undefined && lifecycle === undefined ? null : (
        <footer className={styles['footer']}>
          {schedule === undefined ? null : <div className={styles['schedule']}>{schedule}</div>}
          {lifecycle === undefined ? null : (
            <div className={styles['lifecycle']} data-tour="lifecycle">
              {lifecycle}
            </div>
          )}
        </footer>
      )}
    </section>
  )
}

/**
 * What a **moderator** gets before the doors open: the links that are theirs, with no ticks (the page
 * cannot know whether the cards were printed). The owner has the checklist instead (`PreparationCard`,
 * spec 38), whose every line is ticked from a fact the server saw.
 */
function DraftSteps({
  event,
  onOpenPanel,
}: {
  readonly event: EventNowCardProps['event']
  readonly onOpenPanel: (panel: PanelDestination) => void
}) {
  const t = useTranslations()
  const newTabId = useId()
  const owner = canManageEvent(event.role)
  const base = `/admin/events/${event.slug}`

  return (
    <ol className={styles['steps']}>
      {owner ? (
        <li className={styles['step']}>
          <Link to={`${base}/settings`}>{t.admin.nowDraftSettings}</Link>
        </li>
      ) : null}
      {asksForLogo({ role: event.role, logoUrl: event.settings.brand?.logoUrl }) ? (
        <li className={styles['step']}>
          <Link to={`${base}/appearance`}>{t.admin.nowDraftLogo}</Link>
        </li>
      ) : null}
      <li className={styles['step']}>
        <Link to={`${base}/print`}>{t.admin.nowDraftPrint}</Link>
      </li>
      {owner ? (
        <li className={styles['step']}>
          <Link to={`${base}/invitations`}>{t.guestInvite.host.title}</Link>
        </li>
      ) : null}
      <li className={styles['step']}>
        <Link
          to={`/e/${event.slug}/display`}
          target="_blank"
          rel="noopener"
          aria-describedby={newTabId}
        >
          {t.admin.nowDraftWall}
        </Link>
        <VisuallyHidden id={newTabId}>{t.about.opensInNewTab}</VisuallyHidden>
      </li>
      {owner ? (
        <li className={styles['step']}>
          <button
            type="button"
            className={styles['stepButton']}
            onClick={() => onOpenPanel('moderators')}
          >
            {t.admin.nowDraftModerators}
          </button>
        </li>
      ) : null}
    </ol>
  )
}
