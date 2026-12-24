import type { GuestRsvp } from '../../domain/guestRsvps/rsvp'
import { isRsvpExpired } from '../../domain/guestRsvps/rsvpExpiry'
import { rsvpAdmissionFor } from '../../domain/guestRsvps/rsvpLimits'
import { namesToShow } from '../../domain/guestRsvps/rsvpStats'
import type { EventId, GuestRsvpId, UserId } from '../../domain/shared/ids'
import type { MailPreferenceRepository } from '../ports/mailPreferenceRepository'
import type { FakeGuestContactRepository } from './fakeGuestContactRepository'
import type { FakeGuestMailLedger } from './fakeGuestMailLedger'
import type {
  DigestCandidate,
  GuestRsvpAdmission,
  GuestRsvpAdmitLimits,
  GuestRsvpRepository,
} from '../ports/guestRsvpRepository'

/**
 * In-memory `GuestRsvpRepository`, held to the same contract suite as the SQLite adapter.
 *
 * - **Every lookup is scoped by the event**, a token digest included.
 * - **`admit` runs the same decision** (`rsvpAdmissionFor`, the change-or-add rule) the adapter runs
 *   inside its transaction.
 * - **Expiry needs the event's dates**, which live in other tables in SQLite: a test gives them
 *   with {@link FakeGuestRsvpRepository.setEventDates}.
 */

export interface EventDates {
  readonly closedAt: Date | null
  readonly startsAt: Date | null
  readonly dateSavedAt?: Date | null
}

const key = (eventId: EventId, id: GuestRsvpId): string => `${eventId}:${id}`

/** Most recently changed first; the greater id first on a tie, as the adapter's ORDER BY does. */
const newestFirst = (a: GuestRsvp, b: GuestRsvp): number =>
  b.updatedAt.getTime() - a.updatedAt.getTime() || (a.id < b.id ? 1 : -1)

export class FakeGuestRsvpRepository implements GuestRsvpRepository {
  private readonly rows = new Map<string, GuestRsvp>()
  private readonly dates = new Map<string, EventDates>()
  /** `event:user` of every member, with the instant they last saw the replies (or `null`). */
  private readonly members = new Map<string, Date | null>()
  /** The `guests` rows the adapter deletes with a reply's note, for a use-case test to read. */
  readonly deletedNoteGuests: string[] = []

  /**
   * `mailPreferences` is where the digest state of a member lives (`event_memberships.rsvp_digest*` in SQLite), linked so
   * that {@link FakeGuestRsvpRepository.digestCandidates} reads what the adapter joins.
   */
  constructor(
    private readonly links: {
      readonly mailPreferences?: MailPreferenceRepository
      /** Where an address given with `admit` is kept, and erased with its reply (spec 45). */
      readonly contacts?: FakeGuestContactRepository
      /** Erased with a reply, as `ON DELETE CASCADE` does. */
      readonly mailLedger?: FakeGuestMailLedger
    } = {},
  ) {}

  private cascade(id: GuestRsvpId): void {
    this.links.contacts?.cascade(id)
    this.links.mailLedger?.cascade(id)
  }

  /** Puts rows in without any check, for a test that needs a state the rules would refuse. */
  seed(...rsvps: readonly GuestRsvp[]): this {
    for (const rsvp of rsvps) this.rows.set(key(rsvp.eventId, rsvp.id), rsvp)
    return this
  }

  /** What `events.closed_at`, `starts_at` and `date_saved_at` say, for {@link deleteExpired}. */
  setEventDates(eventId: EventId, dates: EventDates): this {
    this.dates.set(eventId, dates)
    return this
  }

  /** The membership row that `event_memberships` holds in SQLite: only a member has a "seen" instant. */
  addMember(eventId: EventId, userId: UserId): this {
    this.members.set(`${eventId}:${userId}`, null)
    return this
  }

  private inEvent(eventId: EventId): GuestRsvp[] {
    return [...this.rows.values()].filter((row) => row.eventId === eventId)
  }

  async listByEvent(eventId: EventId): Promise<readonly GuestRsvp[]> {
    return this.inEvent(eventId).sort(newestFirst)
  }

  async findById(eventId: EventId, id: GuestRsvpId): Promise<GuestRsvp | null> {
    return this.rows.get(key(eventId, id)) ?? null
  }

  async findByEditTokenHash(eventId: EventId, hash: string): Promise<GuestRsvp | null> {
    return this.inEvent(eventId).find((row) => row.editTokenHash === hash) ?? null
  }

  async findByHousehold(eventId: EventId, householdId: string): Promise<GuestRsvp | null> {
    return this.inEvent(eventId).find((row) => row.householdId === householdId) ?? null
  }

  async admit(rsvp: GuestRsvp, limits: GuestRsvpAdmitLimits): Promise<GuestRsvpAdmission> {
    const held = this.inEvent(rsvp.eventId)
    const existing =
      held.find((row) => row.id === rsvp.id) ??
      (rsvp.householdId === null
        ? undefined
        : held.find((row) => row.householdId === rsvp.householdId))

    if (existing === undefined && limits.changeOnly === true) return { kind: 'gone' }

    const decision = rsvpAdmissionFor({
      isNew: existing === undefined,
      heldInEvent: held.length,
      answer: rsvp.answer,
      heldAnswer: existing?.answer ?? null,
      heldPeople: existing?.answer === 'yes' ? existing.people : 0,
      people: rsvp.people,
      yesPeopleElsewhere: held
        .filter((row) => row !== existing && row.answer === 'yes')
        .reduce((sum, row) => sum + row.people, 0),
      capacity: limits.capacity,
    })
    if (decision === 'tooMany' || decision === 'full') {
      return { kind: 'refused', refusal: decision }
    }
    // A yes the places cannot hold is stored as a waiting-list entry: it takes no place.
    const stored = decision === 'waitlist' ? rsvp.withAnswer('waitlist') : rsvp

    // The address is judged **after** the ceilings and **before** anything is written: a refused or gone admission
    // writes none, and an address refused writes nothing, not even the reply.
    const contactId = existing?.id ?? rsvp.id
    const contactDay = rsvp.updatedAt.toISOString().slice(0, 10)
    if (limits.contact !== undefined) {
      if (this.links.contacts === undefined) throw new Error('no contact store linked')
      if (this.links.contacts.judge(contactId, limits.contact, contactDay) === 'refused') {
        return { kind: 'addressRefused' }
      }
    }
    const writeContact = (): void => {
      if (limits.contact !== undefined) {
        this.links.contacts?.write(
          rsvp.eventId,
          contactId,
          limits.contact,
          contactDay,
          rsvp.updatedAt,
        )
      }
    }

    if (existing !== undefined) {
      writeContact()
      this.links.mailLedger?.withReplies({ rsvpId: existing.id, eventId: existing.eventId })
      const changed = existing.withContentOf(stored)
      this.rows.set(key(changed.eventId, changed.id), changed)
      return { kind: 'updated', rsvp: changed }
    }
    // The adapter's unique index on the digest holds across events.
    if (
      rsvp.editTokenHash !== null &&
      [...this.rows.values()].some((row) => row.editTokenHash === rsvp.editTokenHash)
    ) {
      throw new Error('UNIQUE constraint failed: guest_rsvps.edit_token_hash')
    }
    this.rows.set(key(stored.eventId, stored.id), stored)
    writeContact()
    this.links.mailLedger?.withReplies({ rsvpId: stored.id, eventId: stored.eventId })
    return { kind: 'added', rsvp: stored }
  }

  async update(rsvp: GuestRsvp): Promise<boolean> {
    const stored = this.rows.get(key(rsvp.eventId, rsvp.id))
    if (stored === undefined) return false
    if (
      rsvp.householdId !== null &&
      this.inEvent(rsvp.eventId).some(
        (row) => row.id !== rsvp.id && row.householdId === rsvp.householdId,
      )
    ) {
      throw new Error('UNIQUE constraint failed: guest_rsvps.event_id, guest_rsvps.household_id')
    }
    // Everything a host may change: the content, and the household. Identity stays, and so does the guest's own
    // timestamp (`guest_updated_at`: only a guest's write moves it, as the SQLite statement does not name it).
    const kept = stored.guestUpdatedAt
    const changed = stored.withContentOf(rsvp).withHousehold(rsvp.householdId)
    this.rows.set(key(rsvp.eventId, rsvp.id), changed.withGuestUpdatedAt(kept))
    return true
  }

  async consumeRecoverAndRotate(
    eventId: EventId,
    tokenHash: string,
    now: Date,
    editTokenHash: string,
  ): Promise<GuestRsvpId | null> {
    const contacts = this.links.contacts
    if (contacts === undefined) throw new Error('no contact store linked')
    const id = contacts.linkOf(eventId, tokenHash, now)
    if (id === null) return null
    const stored = this.rows.get(key(eventId, id))
    if (stored === undefined) return null
    contacts.dropLink(tokenHash)
    this.rows.set(key(eventId, id), stored.withEditTokenHash(editTokenHash))
    return id
  }

  async setHousehold(
    eventId: EventId,
    id: GuestRsvpId,
    householdId: string | null,
  ): Promise<'set' | 'taken' | 'gone'> {
    const stored = this.rows.get(key(eventId, id))
    if (stored === undefined) return 'gone'
    if (
      householdId !== null &&
      this.inEvent(eventId).some((row) => row.id !== id && row.householdId === householdId)
    ) {
      return 'taken'
    }
    this.rows.set(key(eventId, id), stored.withHousehold(householdId))
    return 'set'
  }

  /** Not on the port: the households' `delete` does this in its own transaction (the fake's household repository calls it). */
  async detachHousehold(eventId: EventId, householdId: string): Promise<number> {
    const attached = this.inEvent(eventId).filter((row) => row.householdId === householdId)
    for (const row of attached) this.rows.set(key(eventId, row.id), row.withHousehold(null))
    return attached.length
  }

  async count(eventId: EventId): Promise<number> {
    return this.inEvent(eventId).length
  }

  async yesPeople(eventId: EventId): Promise<number> {
    return this.inEvent(eventId)
      .filter((row) => row.answer === 'yes')
      .reduce((sum, row) => sum + row.people, 0)
  }

  async showNames(eventId: EventId, limit: number): Promise<readonly string[]> {
    return namesToShow(this.inEvent(eventId)).slice(0, limit)
  }

  async clearShownNames(eventId: EventId): Promise<number> {
    const ticked = this.inEvent(eventId).filter((row) => row.details.showName)
    for (const row of ticked) this.rows.set(key(eventId, row.id), row.withShownNameCleared())
    return ticked.length
  }

  async unseenCount(eventId: EventId, userId: UserId): Promise<number> {
    const seen = this.members.get(`${eventId}:${userId}`)
    if (seen === undefined) return 0
    return this.inEvent(eventId).filter(
      (row) => seen === null || row.updatedAt.getTime() > seen.getTime(),
    ).length
  }

  async markSeen(eventId: EventId, userId: UserId, at: Date): Promise<void> {
    const memberKey = `${eventId}:${userId}`
    if (this.members.has(memberKey)) this.members.set(memberKey, at)
  }

  async delete(eventId: EventId, id: GuestRsvpId): Promise<boolean> {
    const held = this.rows.get(key(eventId, id))
    if (held?.absentNoteGuestId != null) this.deletedNoteGuests.push(held.absentNoteGuestId)
    const deleted = this.rows.delete(key(eventId, id))
    if (deleted) this.cascade(id)
    return deleted
  }

  async claimAbsentNote(eventId: EventId, id: GuestRsvpId, guestId: string): Promise<boolean> {
    const held = this.rows.get(key(eventId, id))
    if (held === undefined || held.answer !== 'no' || held.absentNoteGuestId !== null) return false
    this.rows.set(key(eventId, id), held.withAbsentNoteGuest(guestId))
    return true
  }

  async releaseAbsentNote(eventId: EventId, id: GuestRsvpId, guestId: string): Promise<void> {
    const held = this.rows.get(key(eventId, id))
    if (held?.absentNoteGuestId === guestId)
      this.rows.set(key(eventId, id), held.withAbsentNoteGuest(null))
  }

  async eventsWithExpiredNotes(now: Date): Promise<readonly EventId[]> {
    const events = new Set<EventId>()
    for (const row of this.rows.values()) {
      const dates = this.dates.get(row.eventId) ?? { closedAt: null, startsAt: null }
      if (row.absentNoteGuestId !== null && isRsvpExpired(dates, now)) events.add(row.eventId)
    }
    return [...events].sort()
  }

  async eventsWithRepliesExpiringBefore(horizon: Date): Promise<readonly EventId[]> {
    const events = new Set<EventId>()
    for (const row of this.rows.values()) {
      const dates = this.dates.get(row.eventId) ?? { closedAt: null, startsAt: null }
      if (isRsvpExpired(dates, horizon)) events.add(row.eventId)
    }
    return [...events].sort()
  }

  async eventsWithGuestRepliesSince(since: Date): Promise<readonly EventId[]> {
    const events = new Set<EventId>()
    for (const row of this.rows.values()) {
      if (row.source !== 'host' && row.createdAt.getTime() >= since.getTime())
        events.add(row.eventId)
    }
    return [...events].sort()
  }

  async digestCandidates(): Promise<readonly DigestCandidate[]> {
    const found: DigestCandidate[] = []
    for (const [memberKey, seenAt] of this.members) {
      const [eventId, userId] = memberKey.split(':') as [EventId, UserId]
      const digest = await this.links.mailPreferences?.digestFor(eventId, userId)
      if (digest === undefined || !digest.on) continue
      const latest = this.inEvent(eventId).reduce<Date | null>(
        (best, row) => (best === null || row.updatedAt > best ? row.updatedAt : best),
        null,
      )
      if (latest === null) continue
      const since = [seenAt, digest.lastAt]
        .filter((at): at is Date => at !== null)
        .reduce<Date | null>((best, at) => (best === null || at > best ? at : best), null)
      if (since !== null && latest.getTime() <= since.getTime()) continue
      found.push({ eventId, userId, seenAt, digestAt: digest.lastAt, lastChangeAt: latest })
    }
    return found.sort((a, b) => (a.eventId + a.userId < b.eventId + b.userId ? -1 : 1))
  }

  async deleteExpired(now: Date): Promise<number> {
    let deleted = 0
    for (const [rowKey, row] of this.rows) {
      const dates = this.dates.get(row.eventId) ?? { closedAt: null, startsAt: null }
      if (isRsvpExpired(dates, now)) {
        if (row.absentNoteGuestId !== null) this.deletedNoteGuests.push(row.absentNoteGuestId)
        this.rows.delete(rowKey)
        this.cascade(row.id)
        deleted += 1
      }
    }
    return deleted
  }
}
