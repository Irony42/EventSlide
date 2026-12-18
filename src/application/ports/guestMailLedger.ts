import type { GuestMailKind } from '../../domain/guestMail/guestMailKind'
import type { EventId, GuestRsvpId } from '../../domain/shared/ids'

/** A mail that waits to be sent: noted by `enqueue`, replayed by the sweep until `dueUntil`. */
export interface PendingGuestMail {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly kind: GuestMailKind
  readonly key: string
  /** The last instant the mail is still worth sending. */
  readonly dueUntil: Date
}

/** A queued mail past its deadline: the sweep settles it, and tells the host when it never left. */
export type ExpiredGuestMail = Omit<PendingGuestMail, 'dueUntil'>

/** A mail settled without being sent, and whether the host is to be told it could not leave. */
export interface UnsentGuestMail {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly kind: GuestMailKind
  readonly key: string
  /** Counted in the invitation's `unsentGuestMails`: the mail was wanted and did not leave in time. */
  readonly counted: boolean
}

/**
 * Which mails to guests the box has served, one row per `(reply, kind, key)` (spec 45, ADR 0030): the key makes one
 * mail of its kind unique (`once` for a receipt of a reply, `eve@2027-05-13` for the evening before, `freed@2/3` ...).
 *
 * **`note` is the decision, not a record of it**, as `EventMailNoticeLedger.note` is: conditional, `true` to the one
 * call that placed (or settled) the row, called **before** the mail is handed to the relay, so a crash in between loses
 * a mail and never sends two. A mail that is stale, or whose reply is no longer a recipient, is noted without being
 * sent. A row that waits (`enqueue`) has no `sent_at`; the sweep takes what is still worth sending (`pending`) and
 * `note` settles it.
 *
 * Nothing personal: a reply id, a kind, a key. It goes with its reply and its event (`ON DELETE CASCADE`), and
 * nothing here is an authority.
 */
/** What settled a row: the relay took the mail (`sent`), or it was settled without one (`skipped`). */
export type GuestMailOutcome = 'sent' | 'skipped'

export interface GuestMailLedger {
  /**
   * Settles the mail **without sending it** (or records that it was sent, when `outcome` says so): `true` when
   * **this call** moved it from "to send" (or from nothing) to settled; `false` when it was already settled, or when
   * the reply does not exist (nothing is recorded for one). Rejects a `kind` the domain does not know: the table has
   * no `CHECK` on it. Used for a stale mail, a reply gone or no longer a recipient, a relay that refused.
   */
  note(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
    outcome: GuestMailOutcome,
  ): Promise<boolean>

  /**
   * The claim **before** a mail goes to the relay: settles the row as `skipped` for now (a crash between this and the
   * relay loses a mail and never sends two) and answers `true` to the one call that got it. `false` when the row was
   * already settled, the reply does not exist, **or its address is gone**: a guest who stops between the read and the
   * claim must not be written to. Followed by {@link GuestMailLedger.confirmSent} once the relay accepted.
   */
  claim(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
  ): Promise<boolean>

  /** Turns a claimed row into `sent`: the relay accepted the mail. `true` when a claimed row was turned. */
  confirmSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean>

  /**
   * Queues the mail until `dueUntil`: `true` when a row was placed, `false` when one already stands (queued or sent:
   * a mail is queued once) or the reply does not exist.
   */
  enqueue(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    dueUntil: Date,
  ): Promise<boolean>

  /** Whether the relay **accepted** the mail. A queued, skipped, refused or merely claimed one has not been sent. */
  hasSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean>

  /** The queued mails still worth sending at `now`, the nearest deadline first, `limit` of them after the first `offset`. */
  pending(now: Date, limit: number, offset?: number): Promise<readonly PendingGuestMail[]>

  /**
   * Settles, as `skipped`, the queued mails of this reply and kind whose key starts with `keyPrefix`, except `exceptKey`
   * (an earlier round of the same thing). How many.
   */
  settleQueued(
    rsvpId: GuestRsvpId,
    kind: GuestMailKind,
    keyPrefix: string,
    exceptKey: string,
    at: Date,
  ): Promise<number>

  /** Whether the relay accepted a mail of this reply and kind whose key starts with `keyPrefix`. */
  hasSentWithPrefix(rsvpId: GuestRsvpId, kind: GuestMailKind, keyPrefix: string): Promise<boolean>

  /**
   * Whether the mail was **settled one way or the other** (sent, refused, skipped): a round of a grouped mail does not
   * ask the budget again for a guest it has already dealt with. A queued row is not settled.
   */
  isSettled(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean>

  /** How many rows of this event, kind and exact key the relay accepted (`sent`) and how many were settled without a mail (`skipped`). Queued rows are in neither. */
  countByKey(
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
  ): Promise<{ readonly sent: number; readonly skipped: number }>

  /**
   * The replies of this event the mail of this kind and exact key was **settled** for (sent, refused or skipped; a queued
   * row is not settled): one read for a whole round, in place of one `isSettled` per reply.
   */
  settledRsvps(
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
  ): Promise<ReadonlySet<GuestRsvpId>>

  /** The queued mails whose deadline passed before `now` and that nothing settled yet, at most `limit`, the oldest first. */
  expired(now: Date, limit: number): Promise<readonly ExpiredGuestMail[]>

  /**
   * Settles, as `skipped`, mails that are no longer worth sending: a queued row is settled, a mail never noted is noted
   * settled, one already settled is left alone. **Those that were wanted (`counted`) are added to their invitation's
   * `unsentGuestMails` in the same transaction**, so a crash never loses nor doubles the count. How many were newly settled.
   */
  settleSkipped(mails: readonly UnsentGuestMail[], now: Date): Promise<number>
}
