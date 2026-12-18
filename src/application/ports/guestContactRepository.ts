import type { EventId, GuestRsvpId } from '../../domain/shared/ids'

/**
 * The address a guest gave with a reply, to be written to (spec 45, ADR 0030).
 *
 * **Nothing here reaches a host.** No DTO, no export, no audit line carries an address: the host learns only *who
 * gave one* ({@link GuestContactRepository.withContact}) and how many ({@link GuestContactRepository.countFor}).
 * The row goes with its reply (`ON DELETE CASCADE`): the guest's erasure, the host's, the expiry, the purge and the
 * client's erasure all reach it. Every lookup is bound to the event, as the replies' are.
 *
 * An address is **written by `GuestRsvpRepository.admit`** (its `contact` option), in the transaction that decides
 * the reply: a refused admission writes no address, and the three-changes-a-day cap is decided there. This port
 * reads, erases and runs the recovery link's token.
 */
export interface GuestContact {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  /** Normalised (`parseGuestAddress`): trimmed, lower case, one mailbox. */
  readonly email: string
  /** In every mail's "stop receiving" link. In clear: all it can do is erase this one address. */
  readonly stopToken: string
  readonly createdAt: Date
}

export interface GuestContactRepository {
  /** The address of one reply, or `null` (none given, or stopped). */
  findByRsvp(eventId: EventId, rsvpId: GuestRsvpId): Promise<GuestContact | null>

  /** The addresses of the replies given, those that have one; nothing for the others. One read for a whole send. */
  findByRsvps(
    eventId: EventId,
    rsvpIds: readonly GuestRsvpId[],
  ): Promise<ReadonlyMap<GuestRsvpId, GuestContact>>

  /** Every reply of the event that gave this address, oldest first (G2: one link per reply). */
  findByEmail(eventId: EventId, email: string): Promise<readonly GuestContact[]>

  /** Which of these replies gave an address: for the host's "envelope", never the address. */
  withContact(eventId: EventId, rsvpIds: readonly GuestRsvpId[]): Promise<ReadonlySet<GuestRsvpId>>

  /** How many replies of the event gave an address. */
  countFor(eventId: EventId): Promise<number>

  /** Erases the address of a reply, nothing else. Whether there was one. */
  remove(eventId: EventId, rsvpId: GuestRsvpId): Promise<boolean>

  /**
   * "Stop receiving": erases the address whose stop token this is, **whatever the event** (the token alone is the
   * credential, 80 bits, and the link carries no event). `null` when no address has it, which a second click
   * is: the answer is idempotent, the page says "done" either way. The reply stays.
   */
  removeByStopToken(
    token: string,
  ): Promise<{ readonly eventId: EventId; readonly rsvpId: GuestRsvpId } | null>

  /**
   * Arms a recovery link for a reply (G2): the digest of the token about to be mailed and when it stops working. **Adds**
   * to the links the reply holds (a new request never kills a link still valid): expired ones are dropped, and at most
   * `RECOVER_LINKS_PER_REPLY_MAX` (3) stay, the oldest going first. The reply's own token is untouched. `false` (nothing
   * armed) when the reply has no address, or is not the event's.
   */
  armRecover(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
  ): Promise<boolean>

  /** Takes a link back (the relay refused the mail it was armed for): only that one, the earlier links stay. */
  disarmRecover(eventId: EventId, tokenHash: string): Promise<void>
}
