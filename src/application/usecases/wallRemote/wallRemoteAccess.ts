import type { Event } from '../../../domain/events/event'
import { visibleStatuses } from '../../../domain/events/eventRevealSettings'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, PhotoId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { momentOfferOf, type MomentOffer } from '../../../domain/slideshow/wallMoment'
import {
  momentShownFor,
  wallRemoteAt,
  type WallRemoteState,
  type WallRemoteView,
} from '../../../domain/slideshow/wallRemote'
import type { WallScreens } from '../../ports/wallScreens'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { EventRepository } from '../../ports/eventRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { DEFAULT_WALL_WINDOW_SIZE } from '../slideshow/getWallPlaylist'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * What every wall remote use case asks first, in the order the rest of the application keeps (spec 40):
 * the event exists, the actor moderates it (a stranger is told `event.notFound`), the client is not
 * frozen, and **then** the event is `live` (`409 wallRemote.eventNotOpen`): the state of the event is
 * asked last, never before the role, so a refusal naming it is never given to somebody with no part in it.
 *
 * **Any moderator**, the owner included, like the announcements and the removal of a photograph: the
 * person at the evening with a phone is usually the moderator.
 */

export interface WallRemoteAccessDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
}

export const openWallRemote = async (
  { events, memberships }: WallRemoteAccessDeps,
  eventId: EventId,
  actorId: UserId,
): Promise<Result<Event, DomainError>> => {
  const event = await events.findById(eventId)
  if (event === null) return err(DomainError.notFound('event.notFound'))

  const allowed = await requireEventRole(memberships, eventId, actorId, 'moderate')
  if (!allowed.ok) return allowed

  const reachable = requireWritable(event)
  if (!reachable.ok) return reachable

  if (!event.allowsWallRemote()) {
    return err(DomainError.conflict('wallRemote.eventNotOpen', { status: event.status }))
  }
  return ok(event)
}

/** What a caller is answered after reading or changing the state: it as of `serverNowMs`. */
export interface WallRemoteReading {
  readonly view: WallRemoteView
  /** The server's clock at this reading, the anchor of every deadline in `view`. */
  readonly serverNowMs: number
  /** How many walls of the event are open now (spec 40, 2.8): an indication, nothing stored. */
  readonly screens: number
  /** The remote's moment button (kind, seconds), or `null`: moments off, or no moment of the host's here. */
  readonly momentOffer: MomentOffer | null
}

/**
 * Whether a photograph may be on the wall **right now**: published, not a rehearsal or a taken-down
 * one (`findById` hides both unless asked), and the evening revealed at `now` (spec 23). The same
 * question the wall's read asks, window included; a photograph that fails it is "not on the wall" to the remote.
 */
export const isOnWall = async (
  photos: Pick<PhotoRepository, 'findById' | 'list'>,
  event: Event,
  photoId: PhotoId,
  now: Date,
): Promise<boolean> => {
  const photo = await photos.findById(event.id, photoId)
  const statuses = visibleStatuses(event.settings.reveal, now)
  if (photo === null || !statuses.includes(photo.status)) return false
  // And inside the window of the playlist the wall builds by default: a photograph older than the
  // newest ones is not in what a screen reads, so featuring it would be an order nobody obeys.
  const newest = await photos.list(event.id, {
    statuses,
    limit: DEFAULT_WALL_WINDOW_SIZE,
    tests: 'exclude',
  })
  return newest.items.some((candidate) => candidate.id === photoId)
}

/**
 * The state as the host's remote is shown it at `now`: the featuring is kept only while the
 * photograph is still on the wall (a reveal moved back, a photograph gone by another path), so the
 * banner never says a photograph is on screen when the wall would not show it.
 */
export const readingOf = async (
  photos: Pick<PhotoRepository, 'findById' | 'list'>,
  event: Event,
  state: WallRemoteState,
  now: Date,
  screens: WallScreens,
): Promise<WallRemoteReading> => {
  const view = wallRemoteAt(state, now.getTime())
  const stillOnWall =
    view.featured !== null && (await isOnWall(photos, event, view.featured.photoId, now))
  const momentsOn = event.settings.wall.momentEnabled
  return {
    // A moment the host has since switched off, or of an ambiance the event no longer wears, is not
    // playing any more, on any wall.
    view: {
      ...view,
      featured: stillOnWall ? view.featured : null,
      moment: momentShownFor(view.moment, event.settings.theme.ambiance, momentsOn),
    },
    serverNowMs: now.getTime(),
    screens: screens.count(event.id),
    momentOffer: momentsOn ? momentOfferOf(event.settings.theme.ambiance) : null,
  }
}
