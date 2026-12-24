import type { GuestRsvp } from '../../domain/guestRsvps/rsvp'
import type { RsvpRefusal } from '../../domain/guestRsvps/rsvpLimits'
import type { EventId, GuestRsvpId, UserId } from '../../domain/shared/ids'

/**
 * The replies guests give to an invitation (spec 30).
 *
 * Every method takes `eventId` first and no query answers with another event's reply: a reply id
 * arrives in a host's URL and a token digest arrives from the public, so a lookup by either alone
 * would be a way across events (CLAUDE.md section 3, rule 5). There is deliberately no
 * `findById(id)` and no `findByEditTokenHash(hash)`.
 *
 * `edit_token_hash` is the SHA-256 of the guest's token. The token itself is never stored.
 */

/** What {@link GuestRsvpRepository.admit} decided, in one transaction. */
export type GuestRsvpAdmission =
  /** A new reply, stored. */
  | { readonly kind: 'added'; readonly rsvp: GuestRsvp }
  /** A change to a reply that existed: this is the row as it now stands. */
  | { readonly kind: 'updated'; readonly rsvp: GuestRsvp }
  /** The thousand-reply ceiling is reached; nothing was written. */
  | { readonly kind: 'refused'; readonly refusal: RsvpRefusal }
  /** `changeOnly` was asked and the reply is not there (deleted meanwhile): nothing was written. */
  | { readonly kind: 'gone' }
  /**
   * The address would change a fourth time today (`ADDRESS_CHANGES_PER_REPLY_PER_DAY`, spec 45): **nothing was
   * written**, neither the reply nor the address. Only answered to a call that carried a `contact`.
   */
  | { readonly kind: 'addressRefused' }

/** What `admit` judges against, besides the thousand-reply ceiling it always applies. */
/** An owner who ticked the daily summary and has something new to be told (spec 32, R2). */
export interface DigestCandidate {
  readonly eventId: EventId
  readonly userId: UserId
  /** When this owner last opened the replies page (`rsvp_seen_at`), or `null`. */
  readonly seenAt: Date | null
  /** When the last summary was claimed for this owner and event, or `null`. */
  readonly digestAt: Date | null
  /** The latest reply created or changed in the event. */
  readonly lastChangeAt: Date
}

/**
 * What a reply says about its address (spec 45), written by `admit` **in its own `.immediate()` transaction**, with the
 * reply: a refused or gone admission writes no address, and the cap on changes is decided where the row is.
 *
 * - `{ email, stopToken }` sets the address (`email` already normalised by `parseGuestAddress`). The same address as the
 *   one held changes nothing (and costs no change). A different one, or the first, **counts as a change** (three a day
 *   and per reply, `addressRefused` beyond), takes the new `stopToken` (the old link stops with the old address) and
 *   disarms a recovery link armed for the old one.
 * - `{ remove: true }` erases the address and keeps the reply; it counts for nothing.
 * - absent: the address is left as it is.
 */
export type GuestContactChange =
  { readonly email: string; readonly stopToken: string } | { readonly remove: true }

export interface GuestRsvpAdmitLimits {
  /** What the reply says about its address, written in the same transaction (spec 45). */
  readonly contact?: GuestContactChange
  /** Places in people, or `null` for none (lot 4). */
  readonly capacity: number | null
  /**
   * The call is a **change** to a reply the caller read: if it is no longer there (a delete came
   * in between), nothing is added, the answer is `gone`. Without it a change whose reply vanished
   * would store it again, a guest's own deletion undone by their other tab.
   */
  readonly changeOnly?: boolean
}

export interface GuestRsvpRepository {
  /** An event's replies, the most recently changed first (ties: the greater id first). */
  listByEvent(eventId: EventId): Promise<readonly GuestRsvp[]>

  /**
   * How many replies the event holds, and how many people its `yes` replies stand for, and the names
   * of those who agreed to be shown: **narrow reads** for the public page and the guests' writes,
   * which run hot and must not read every reply's diet and word (up to a thousand rows, parsed).
   */
  count(eventId: EventId): Promise<number>
  yesPeople(eventId: EventId): Promise<number>
  /** Full names of the `yes` replies whose guest ticked "show my first name", oldest first (`namesToShow`). */
  showNames(eventId: EventId, limit: number): Promise<readonly string[]>

  /**
   * Withdraws every tick of "show my first name" in the event, in **one write**: the host stopped
   * showing first names, and a tick a guest could no longer withdraw must not come back with the
   * display. Changes no reply's `updatedAt`. Answers how many ticks were withdrawn.
   */
  clearShownNames(eventId: EventId): Promise<number>

  findById(eventId: EventId, id: GuestRsvpId): Promise<GuestRsvp | null>

  /** The reply of the event whose token digest this is. A digest valid elsewhere finds nothing. */
  findByEditTokenHash(eventId: EventId, hash: string): Promise<GuestRsvp | null>

  /** The reply of a household (at most one). */
  findByHousehold(eventId: EventId, householdId: string): Promise<GuestRsvp | null>

  /**
   * Stores a reply (and, with `limits.contact`, its address), or changes one, or says why not, deciding **inside one write transaction**
   * (`rsvpAdmissionFor`, the same function the fake runs):
   *
   * - a reply whose id the event already holds, or whose household already has one, is a **change**:
   *   the content (name, answer, counts, details, diet, message) and `updatedAt` are replaced, and
   *   the id, token digest, source, household and creation instant stay as stored;
   * - otherwise it is added, unless the event already holds 1 000 replies (`tooMany`);
   * - a `yes` that the places cannot hold (the people of the other `yes` replies plus its own pass
   *   `limits.capacity`: the old value of the reply being changed does not count) is **stored as
   *   `waitlist`**, which takes no place, and the answer's `rsvp` says so; a reply already on the
   *   waiting list whose guest says `yes` again stays there (the host promotes by hand).
   */
  admit(rsvp: GuestRsvp, limits: GuestRsvpAdmitLimits): Promise<GuestRsvpAdmission>

  /**
   * Replaces everything about a reply that a host may change: the content, the household and
   * `updatedAt`. Not subject to any ceiling (the host decides). Says whether such a reply existed
   * and was changed: `false` for one that is gone or another event's, nothing written.
   */
  update(rsvp: GuestRsvp): Promise<boolean>

  /**
   * Opens a recovery link (spec 45, G2) **in one write transaction**: the link whose digest this is, **in this event**, if
   * it has not expired, is consumed (single use) **and** its reply's edit token is replaced by `editTokenHash` (the old
   * token stops working). Answers the reply, or `null` for a link that is unknown, expired, already used or another
   * event's, or whose reply is gone: **then nothing is consumed and nothing written**. Two concurrent calls with the
   * same link: one wins. Nothing else changes, not `updatedAt`.
   */
  consumeRecoverAndRotate(
    eventId: EventId,
    tokenHash: string,
    now: Date,
    editTokenHash: string,
  ): Promise<GuestRsvpId | null>

  /**
   * Attaches a reply to a household, or detaches it with `null`, **in one write transaction** that
   * keeps "one reply per household": `taken` (nothing written) when another reply of the event
   * already answers for it, `gone` for a reply that is not the event's. Changes nothing else, and
   * not `updatedAt` (the badge counts guests' words, not the host's filing).
   */
  setHousehold(
    eventId: EventId,
    id: GuestRsvpId,
    householdId: string | null,
  ): Promise<'set' | 'taken' | 'gone'>

  /**
   * How many replies were written or changed after this member's last visit to the replies page
   * (`event_memberships.rsvp_seen_at`): the badge. A member who never visited, or who has no
   * membership of the event, has seen none.
   */
  unseenCount(eventId: EventId, userId: UserId): Promise<number>

  /** Notes that this member has seen the replies up to `at`. No membership is a no-op. */
  markSeen(eventId: EventId, userId: UserId, at: Date): Promise<void>

  /**
   * Whether a reply was deleted. **The `guests` row made for its note to the guestbook goes with it**, in
   * the same write (and the entry with that row): erasing a reply erases the note.
   */
  delete(eventId: EventId, id: GuestRsvpId): Promise<boolean>

  /**
   * Claims the one note of a reply for `guestId`: true when the reply is there, answers "no" and had no
   * note yet, false otherwise (a second note, a reply changed or gone meanwhile). Decided in the write.
   */
  claimAbsentNote(eventId: EventId, id: GuestRsvpId, guestId: string): Promise<boolean>

  /** Gives the claim back (the note could not be written): only if it is still `guestId`'s. */
  releaseAbsentNote(eventId: EventId, id: GuestRsvpId, guestId: string): Promise<void>

  /**
   * Deletes the replies whose event has expired (`isRsvpExpired`: 30 days after it closed, or 60
   * after the evening's start or the last save of its date if later, the earlier winning) and says
   * how many. The purge hold does not keep them.
   */
  deleteExpired(now: Date): Promise<number>

  /**
   * The events with an expired reply that holds a note to the guestbook (lot 4): read **before**
   * {@link GuestRsvpRepository.deleteExpired}, which erases those notes with the replies, so that the
   * photo book and the archive that print the guestbook are retired first.
   */
  eventsWithExpiredNotes(now: Date): Promise<readonly EventId[]>

  /**
   * The owners with the daily summary ticked for an event that has a reply **created or changed after the later of
   * their last visit and their last summary** (spec 32, R2): one row per owner and event, the figures not computed.
   * A new query on purpose: `unseenCount` knows nothing of the last summary, a deletion leaves no change to find (the
   * next summary's totals are right), and a reply a co-owner added counts as it does for the badge. One bounded read,
   * never every reply of every event.
   */
  digestCandidates(): Promise<readonly DigestCandidate[]>

  /**
   * The events that hold at least one reply and whose replies' own retention (`rsvpExpiryOf`) ends at or
   * before `horizon`, whether or not that has already happened: the candidates of the warning before the
   * erasure (spec 32, R1). One bounded read, in the cutoffs of the domain rule. An event whose **purge** comes
   * sooner than this retention is not found here (its replies' date is later): the caller asks the events
   * for those.
   */
  eventsWithRepliesExpiringBefore(horizon: Date): Promise<readonly EventId[]>

  /**
   * The events with at least one reply **a guest gave** (`source` is not `host`) created at or after `since`: the candidates of
   * H2, the first reply (spec 45). One bounded read.
   */
  eventsWithGuestRepliesSince(since: Date): Promise<readonly EventId[]>
}
