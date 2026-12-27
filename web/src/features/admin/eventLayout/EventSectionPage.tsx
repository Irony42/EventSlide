import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Notice } from '../../../design-system/components/Notice'
import {
  allowsAnnouncementWrites,
  allowsModeration,
  canManageEvent,
  isMutable,
} from '../../../lib/eventLifecycle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { messageForCode } from '../../../lib/i18n/translations'
import { AnnouncementsPanel } from '../AnnouncementsPanel'
import { BestOfPanel } from '../BestOfPanel'
import { ChallengePanel } from '../ChallengePanel'
import { ChannelsPanel } from '../ChannelsPanel'
import { GuestListPanel } from '../GuestListPanel'
import { MissionsPanel } from '../MissionsPanel'
import { ModeratorsPanel } from '../ModeratorsPanel'
import { RevealPanel } from '../RevealPanel'
import { ShareLinkPanel } from '../ShareLinkPanel'
import { EventAccessCard } from './EventAccessCard'
import { EventAlbumSection } from './EventAlbumSection'
import {
  eventBase,
  offersSection,
  SECTION_MOMENT,
  sectionHref,
  type EventSection,
} from './eventSections'
import { sectionFactsOf, useEventPage, type EventPageContext } from './useEventPage'
import styles from './EventSectionPage.module.css'

/** The sections that are one of the event page's former panels, drawn on a page of their own. */
export type PanelSection = Extract<
  EventSection,
  | 'access'
  | 'missions'
  | 'moderators'
  | 'announcements'
  | 'challenge'
  | 'guestbook'
  | 'reveal'
  | 'telegram'
  | 'guests'
  | 'album'
  | 'bestOf'
  | 'share'
>

/**
 * Each panel with what it is allowed to do. The rules are the ones the single page applied (and the
 * routes behind each one enforce): deciding is moderation, so any moderator decides on a guestbook
 * message or stars a photo while the event is not archived; the challenge and the announcements are
 * the evening's; unlinking a Telegram group and the shared link are the owner's.
 */
const PANELS: Readonly<Record<PanelSection, (context: EventPageContext) => ReactNode>> = {
  access: ({ event, replace }) => <EventAccessCard event={event} onChanged={replace} />,
  missions: ({ event }) => <MissionsPanel event={event} />,
  moderators: ({ event }) => (
    <ModeratorsPanel
      slug={event.slug}
      role={event.role}
      canInvite={isMutable(event.status)}
      frozen={event.suspended === true}
    />
  ),
  announcements: ({ event }) => (
    <AnnouncementsPanel
      slug={event.slug}
      live={event.status === 'live'}
      opensAt={event.scheduledOpenAt}
      closedBy={
        allowsAnnouncementWrites(event.status)
          ? null
          : isMutable(event.status)
            ? 'closed'
            : 'archived'
      }
    />
  ),
  challenge: ({ event }) => <ChallengePanel slug={event.slug} live={event.status === 'live'} />,
  // The old address, still in bookmarks: the messages are the console's (spec 54).
  guestbook: ({ event }) => <Navigate to={sectionHref(event.slug, 'guestbook')} replace />,
  reveal: ({ event, revealControl }) => (
    <RevealPanel
      control={revealControl}
      frozen={event.suspended === true}
      settingsPath={canManageEvent(event.role) ? sectionHref(event.slug, 'settings') : null}
    />
  ),
  telegram: ({ event }) => (
    <ChannelsPanel
      slug={event.slug}
      joinCode={event.joinCode}
      canUnlink={canManageEvent(event.role)}
      canBind={event.status === 'live'}
      frozen={event.suspended === true}
    />
  ),
  guests: ({ event }) => (
    <GuestListPanel
      slug={event.slug}
      canRevoke={allowsModeration(event.status) && event.suspended !== true}
    />
  ),
  album: () => <EventAlbumSection />,
  bestOf: ({ event }) => <BestOfPanel slug={event.slug} canStar={allowsModeration(event.status)} />,
  share: ({ event }) => <ShareLinkPanel slug={event.slug} eventName={event.name} />,
}

/**
 * One subject of the event on a page of its own (surface: the host and the moderator).
 *
 * The page's heading is the event's name, said to a screen reader (on screen the menu beside it
 * says it): the panel's own title, a level below, names the subject, so the outline reads « Camille &
 * Sacha › Invités » and the subject is not named twice. Above the panel, the moment the section
 * belongs to, which is where the menu has it. A section this viewer does not have (a moderator at the shared
 * link's address, a guestbook switched off) says so and leads back to the event's home, rather
 * than drawing a panel whose every request would be refused.
 */
export function EventSectionPage({ section }: { readonly section: PanelSection }) {
  const t = useTranslations()
  const context = useEventPage()
  const { event } = context

  const facts = sectionFactsOf(event)
  if (!offersSection(facts, section)) {
    // Withheld for the role, or absent for the event? An owner would have it: it is a question of right.
    const ownerOnly = offersSection({ ...facts, role: 'owner' }, section)
    const frozen = offersSection({ ...facts, role: 'owner', suspended: false }, section)
    return (
      <div className={styles['page']}>
        <h1 className={styles['missingTitle']}>{t.eventMenu.sections[section]}</h1>
        <Notice tone="neutral" role="status" variant="boxed">
          {ownerOnly
            ? t.eventMenu.ownerOnly
            : facts.suspended === true && frozen
              ? messageForCode('client.suspended', t)
              : t.eventMenu.notHere}
        </Notice>
        <Link to={eventBase(event.slug)}>{t.eventMenu.backHome}</Link>
      </div>
    )
  }

  return (
    <div className={styles['page']}>
      <p className={styles['eyebrow']}>{t.eventMenu.moments[SECTION_MOMENT[section]]}</p>
      <h1 className="visually-hidden">{event.name}</h1>
      {/* Said once, above whatever the panel still shows to read. */}
      {facts.suspended === true ? (
        <Notice tone="warning" role="status" variant="boxed">
          {messageForCode('client.suspended', t)}
        </Notice>
      ) : null}
      {PANELS[section](context)}
    </div>
  )
}
