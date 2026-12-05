import type { ChannelKind } from '../../domain/channels/channelKind'
import type { Guest } from '../../domain/guests/guest'
import type { EventId, GuestId } from '../../domain/shared/ids'

/**
 * Guests are event-scoped by construction: a guest row belongs to exactly one event,
 * so a device token issued for one wedding is meaningless at another. Every lookup
 * therefore takes `eventId`, and `findById` without it does not exist.
 */
export interface GuestRepository {
  /**
   * One guest of the event. **The rehearsal's guest is not found** unless the reader says
   * `includeTest`: the identity its own token names, its arrival and its erasure.
   */
  findById(
    eventId: EventId,
    guestId: GuestId,
    options?: { readonly includeTest?: boolean },
  ): Promise<Guest | null>

  /** The event's rehearsal guest, if one stands: the one a rehearsal's token may bring, once. */
  findTest(eventId: EventId): Promise<Guest | null>

  /** The events that still hold a rehearsal's guest, for the sweep. */
  listEventsHoldingTest(): Promise<readonly EventId[]>

  /**
   * The display names of several guests at once, keyed by guest id.
   *
   * The wall credits every slide it plays, and a playlist is many photos by few guests.
   * Without a batched read the projector would issue one `findById` per slide on the one
   * surface that has to stay smooth for eight hours — the N+1 that 1.0 shipped.
   *
   * A guest is **absent** from the result whenever there is no name to show: they stayed
   * anonymous, the id is unknown, or the row belongs to another event. A caller therefore
   * reads a miss and a deliberate silence identically, which is exactly what a public
   * projector should do — show no credit, never an invented one.
   *
   * Only the name crosses. Presence, revocation and photo counts are a host's view of a
   * guest; this read serves a screen in a room of strangers.
   */
  findNamesByIds(
    eventId: EventId,
    guestIds: readonly GuestId[],
  ): Promise<ReadonlyMap<GuestId, string>>

  /**
   * The messaging channel each of these guests arrived through (spec 27), for the badge "via Telegram" on the host's
   * moderation console. Only the channel crosses: no sender key, no identifier. A guest of the web, an unknown guest and
   * a guest of another event are absent from the answer. Scoped by event, in one read.
   */
  findChannelsByIds(
    eventId: EventId,
    guestIds: readonly GuestId[],
  ): Promise<ReadonlyMap<GuestId, ChannelKind>>

  /**
   * The guest a messaging sender became at this event (spec 27), found by the fingerprint of their
   * channel identity, or `null`. Scoped by event: the same person in two groups of two events is two guests.
   */
  findByChannelSender(
    eventId: EventId,
    channel: ChannelKind,
    senderKey: string,
  ): Promise<Guest | null>

  list(eventId: EventId): Promise<readonly Guest[]>

  /**
   * The guest identities the event holds that the host has not revoked, the rehearsal's test guest excluded
   * (it is not an arrival). What `MAX_GUESTS_PER_EVENT` is compared with. **Revoked guests do not count**: a
   * host flooded through the join code recovers by revoking the flood, which frees the seats. Rows still
   * grow, but only as fast as the per-address creation limiter lets them.
   */
  countActiveByEvent(eventId: EventId): Promise<number>

  /** Guests seen within the window — the host's "who is here right now" count. */
  countActive(eventId: EventId, since: Date): Promise<number>

  save(guest: Guest): Promise<void>

  /**
   * Records that a guest was seen at `at`, and **nothing else**.
   *
   * It moves `lastSeenAt` forward and never back, and leaves the name, the revocation and the
   * acknowledged notice exactly as they are stored. It exists beside `save` because it runs on
   * every guest request, and `save` writes the whole row from one read a moment earlier: a host
   * revoking a guest, or a guest renaming themselves, in between would be written over by the
   * stamp. Scoped by event like every read, and a guest that is not there is not an error.
   */
  touch(eventId: EventId, guestId: GuestId, at: Date): Promise<void>

  delete(eventId: EventId, guestId: GuestId): Promise<void>
}
