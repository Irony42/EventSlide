import type { GuestInvite } from '../../domain/guestInvites/guestInvite'
import type { ChangeTracking, TrackedDetails } from '../../domain/guestMail/trackedDetails'
import type { GuestInviteToken } from '../../domain/guestInvites/guestInviteToken'
import type { RsvpSettings } from '../../domain/guestRsvps/rsvpSettings'
import type { EventId } from '../../domain/shared/ids'

/**
 * The guest invitation of an event (spec 29): at most one per event.
 *
 * `findByEvent` takes the event first, like every event-scoped port. `findByToken` is the public
 * page's read and is the one lookup that starts from a secret: it answers the invitation and
 * **nothing else** of the event but its date (spec 54), so the suspension and take-down facts (which only
 * `EventRepository.findById` fills) are read by the caller, in a second step.
 *
 * **The date in `content` is the event's** (`startsAt`, `startTimeKnown`, `endsAt`, `timeZone`): every
 * read joins it, and no write here ever touches it.
 *
 * **Each write changes one thing**, so a use case that read the row a moment ago cannot put back
 * what it read over what somebody else wrote since: a save of the text never touches the switch
 * or the token, and a switch or a new token never touches the text.
 */
/** What an invitation says about writing to its guests (spec 45). */
export interface GuestMailSettings {
  readonly guestMails: boolean
  readonly cancelled: boolean
  /** Mails to guests that could not leave before they stopped being worth sending (the day's limit, a ceiling): a count, nothing more. */
  readonly unsentGuestMails: number
}

/** What G4 reads about an invitation (spec 45): the details last mailed, when they last changed, and what was already mailed. */
export interface ChangeState {
  /** `null` until the first save after the feature: the next save seeds it from the content it replaces. */
  readonly mailedDetails: TrackedDetails | null
  readonly detailsChangedAt: Date | null
  readonly changeMailsSent: number
  readonly lastChangeMailAt: Date | null
  /**
   * When the first change mail of the round in progress left: the **instant that keys the round's ledger rows**, set once
   * (and counted once in `changeMailsSent`) at the first mail, and cleared when the round is settled. A host who saves
   * again while a round is half sent continues that round: whoever was told is settled, the rest is told, nothing is counted twice.
   */
  readonly changeRoundAt: Date | null
}

export interface GuestInviteRepository {
  findByEvent(eventId: EventId): Promise<GuestInvite | null>

  /** The invitation a link names, whether or not it is switched on (the caller decides). */
  findByToken(token: GuestInviteToken): Promise<GuestInvite | null>

  /**
   * Inserts the event's first invitation, with its token and switch. An event that already has
   * one, or a token another event holds, is a bug (a race, or 80 random bits colliding), not a
   * case: the adapter rejects.
   */
  create(invite: GuestInvite): Promise<void>

  /**
   * Writes the **text and `updatedAt`** of the event's invitation and nothing else: the date, the token
   * and the switch of `invite` are ignored, whatever it read. No row is a no-op.
   *
   * With `track`, the change tracking (spec 45, G4) is written **in the same transaction**, from the state read in it: a
   * sweep that settled a round a moment ago cannot be overwritten by a save that read the state before. `resetUnsent`
   * clears the count of mails that could not leave (the day or the hour moved: that count was about another date).
   */
  saveContent(invite: GuestInvite, track?: (state: ChangeState) => ChangeTracking): Promise<void>

  /** Switches the link on or off. The text and the token are not touched. No row is a no-op. */
  setEnabled(eventId: EventId, enabled: boolean, at: Date): Promise<void>

  /**
   * Replaces the token: the old one stops answering at once. A token another event holds is
   * rejected, as in {@link GuestInviteRepository.create}. No row is a no-op.
   */
  rotateToken(eventId: EventId, token: GuestInviteToken, at: Date): Promise<void>

  /**
   * What the host decided about replies (spec 30): the switch, the deadline, the manual closing and
   * the form, read with the invitation's row. `null` when the event has no invitation; a row that
   * never saved any setting answers the defaults (switched off, no deadline, not closed).
   */
  findRsvpSettings(eventId: EventId): Promise<RsvpSettings | null>

  /**
   * Writes the switch, the deadline and the form, and **not** the closing, which a save of the form
   * must not put back or lift (`setRsvpClosedAt` is the one door for it). The invitation's text,
   * token, switch and `updatedAt` are not touched. No row is a no-op.
   */
  saveRsvpSettings(eventId: EventId, settings: RsvpSettings): Promise<void>

  /**
   * The events whose replies are asked and **not closed by hand**, with a deadline day between `fromDay` and `toDay`
   * (both included, `YYYY-MM-DD`): the candidates of the deadline reminder (R3) and of the summary after the stop (R4),
   * which judge the exact instant themselves (a day is read in the invitation's zone). **The earliest deadline first**, so the
   * day's budget goes to the most pressed party. One bounded read.
   */
  eventsWithRsvpDeadlineBetween(fromDay: string, toDay: string): Promise<readonly EventId[]>

  /**
   * The events whose replies are asked and not closed by hand, and whose form limits the places: the candidates of the
   * "full" notice (R5), which compares the people who come with the capacity, **and whose party has not started** (`startingAfter`: an
   * invitation with no start is left out, a party gone by has nothing to fill). One bounded read.
   */
  eventsWithRsvpCapacity(startingAfter: Date): Promise<readonly EventId[]>

  /**
   * What the host decided about mails to the guests (spec 45): the invitation's own switch (`guest_mails`, on by
   * default) and whether it was cancelled (`cancelled_at`). `null` when the event has no invitation.
   */
  findMailSettings(eventId: EventId): Promise<GuestMailSettings | null>

  /**
   * Cancels the party (spec 45): `cancelled_at` is set **and the replies are closed** (`rsvp_closed_at`, unless the host had closed
   * them already), in one statement. `true` when the invitation was not cancelled before (this call did it), `false` when it already
   * was or has no row. The text, the token and the switch are not touched.
   */
  cancel(eventId: EventId, at: Date): Promise<boolean>

  /**
   * Reinstates a cancelled party: `cancelled_at` is cleared and the replies **stay closed** (the host reopens them if they want).
   * Answers the instant of the cancellation it lifted, or `null` when the invitation was not cancelled (or has no row).
   */
  restore(eventId: EventId): Promise<Date | null>

  /** Turns the mails to the guests on or off for this invitation. Nothing else is touched. No row is a no-op. */
  setGuestMails(eventId: EventId, on: boolean): Promise<void>

  /** The change tracking of the invitation, or `null` when the event has none. */
  findChangeState(eventId: EventId): Promise<ChangeState | null>

  /** Writes the baseline and the moment of the last change (`null` clears it). Nothing else is touched. No row is a no-op. */
  setChangeTracking(eventId: EventId, tracking: ChangeTracking): Promise<void>

  /**
   * A change mail of this round left: the count of change mails grows by one and `at` is kept as the last one, **once per
   * round** (`changeRoundAt` says it, and keys the round's ledger rows from now on). `false` when the round was already
   * counted. Written even when some guests are still held back, and whatever a host saved meanwhile.
   */
  markChangeRound(eventId: EventId, roundAt: Date, at: Date): Promise<boolean>

  /**
   * Settles a round of changes **only if it is still the one the sweep read** (`details_changed_at` equals
   * `expectedChangedAt`; a host who saved again in the meantime keeps their newer change): the baseline becomes
   * `mailed`, the change and the round are cleared and `unsent` mails that could not leave are added to the count, **in
   * the same statement**. `true` when the round was settled.
   */
  completeChange(
    eventId: EventId,
    expectedChangedAt: Date,
    mailed: TrackedDetails,
    unsent: number,
  ): Promise<boolean>

  /** The events with a change not yet mailed or settled, **the oldest change first**: the candidates of the sweep's G4. One bounded read. */
  eventsWithPendingChange(): Promise<readonly EventId[]>

  /**
   * The events whose invitation starts after `after` and not after `until`: the candidates of the sweep's G5 (the eve), which
   * judges the day and the hour itself. An invitation with no start is left out. **The soonest start first** (then by id), so
   * the day's budget goes to the most pressed party. The bounds are compared as ISO text (`toISOString`, fixed width, so
   * the text order is the time order), which a partial index on `events.starts_at` serves. One bounded read.
   */
  eventsStartingBetween(after: Date, until: Date): Promise<readonly EventId[]>

  /** Adds `n` to the mails that could not leave in time (`unsentGuestMails`). No row is a no-op. */
  addUnsentGuestMails(eventId: EventId, n: number): Promise<void>

  /** Closes the replies at `closedAt`, or reopens them with `null`. Nothing else is touched. No row is a no-op. */
  setRsvpClosedAt(eventId: EventId, closedAt: Date | null): Promise<void>
}
