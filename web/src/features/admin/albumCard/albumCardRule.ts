import type { EventRole, EventStatus, RevealDto, ShareLinkDto } from '../../../lib/api/dto'
import { canManageEvent, isAfterEvening } from '../../../lib/eventLifecycle'

/**
 * Whether the home page of an event offers to send the album to the guests.
 *
 * The rule is in two halves, because the second one costs a request. {@link isAlbumCardCandidate} is what the
 * event itself says (who is looking, how far the evening is, what a gallery would show); only a candidate mounts the
 * card, and only the card asks the server for the gallery link. {@link shouldOfferAlbumCard} then adds the link and
 * the host's two ways of saying "not now".
 *
 * **"Finished" here is the status, on purpose** (closed or archived), and lighter than spec 43's
 * (`finishedAt`: ten guest photographs and four quiet hours, which the DTO could not answer without a new read).
 * The host's "End the evening" button and the scheduled close are the natural moment to send an album, and a
 * family dinner with six photographs wants it as much as a wedding.
 *
 * **A presentation of the rule, not the rule.** The server accepts a gallery link in any state; this only decides
 * when the console suggests one. The permission is `canManageEvent`, the one predicate for who may create a link, so
 * widening it to another role is a change there and not here.
 */

export interface AlbumCardFacts {
  readonly role: EventRole
  readonly status: EventStatus
  /** The photographs a gallery shows (`EventDto.publishedCount`), not `photoCount`, which holds the pending and the rejected. */
  readonly publishedCount: number
  /** Absent from an older server: read as nothing held back. */
  readonly reveal?: Pick<RevealDto, 'enabled' | 'revealed'> | undefined
}

/** A disposable-camera evening still held back shows an empty gallery to the guests: nothing to send yet. */
const isHeldBack = (reveal: AlbumCardFacts['reveal']): boolean =>
  reveal !== undefined && reveal.enabled && !reveal.revealed

export const isAlbumCardCandidate = (facts: AlbumCardFacts): boolean =>
  canManageEvent(facts.role) &&
  isAfterEvening(facts.status) &&
  facts.publishedCount > 0 &&
  !isHeldBack(facts.reveal)

export interface AlbumCardState {
  /** The answer of `GET /share-link`: `null` is no link at all. */
  readonly link: Pick<ShareLinkDto, 'available'> | null
  /** "Non merci": this device, for good. */
  readonly dismissedForGood: boolean
  /** "Plus tard": this tab session. */
  readonly later: boolean
}

export const shouldOfferAlbumCard = (facts: AlbumCardFacts, state: AlbumCardState): boolean =>
  isAlbumCardCandidate(facts) &&
  // A link that opens nothing (expired, or its maker no longer owns the event) is no link.
  (state.link === null || !state.link.available) &&
  !state.dismissedForGood &&
  !state.later
