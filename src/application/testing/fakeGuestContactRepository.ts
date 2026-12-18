import {
  decideContactChange,
  type AddressCounter,
  type ContactChange,
  type HeldContact,
} from '../../domain/guestMail/guestContactChange'
import { RECOVER_LINKS_PER_REPLY_MAX } from '../../domain/guestMail/guestMailLimits'
import type { EventId, GuestRsvpId } from '../../domain/shared/ids'
import type { GuestContact, GuestContactRepository } from '../ports/guestContactRepository'

interface Row extends HeldContact {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly createdAt: Date
}

interface Link {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly expiresAt: Date
}

const toContact = (row: Row): GuestContact => ({
  rsvpId: row.rsvpId,
  eventId: row.eventId,
  email: row.email,
  stopToken: row.stopToken,
  createdAt: row.createdAt,
})

/**
 * In-memory `GuestContactRepository`. The address is written by the fake `GuestRsvpRepository.admit`, which calls
 * {@link FakeGuestContactRepository.write} and {@link FakeGuestContactRepository.cascade} as the adapter's
 * transaction and its `ON DELETE CASCADE` do. The same unique keys hold: a stop token and a recovery digest
 * belong to one reply.
 */
export class FakeGuestContactRepository implements GuestContactRepository {
  private readonly rows = new Map<GuestRsvpId, Row>()
  /** The recovery links, by digest, oldest first (insertion order); at most three per reply. */
  private readonly links = new Map<string, Link>()
  /** The day's count of address changes: kept apart from the row, which erasing the address deletes. */
  private readonly counters = new Map<GuestRsvpId, AddressCounter>()

  private dropLinksOf(rsvpId: GuestRsvpId): void {
    for (const [hash, link] of this.links) if (link.rsvpId === rsvpId) this.links.delete(hash)
  }

  /** The reply whose live link this digest is, **in this event**, without consuming it (the fake rsvp store's half). */
  linkOf(eventId: EventId, tokenHash: string, now: Date): GuestRsvpId | null {
    const link = this.links.get(tokenHash)
    return link !== undefined && link.eventId === eventId && link.expiresAt > now
      ? link.rsvpId
      : null
  }

  /** Consumes a link. */
  dropLink(tokenHash: string): void {
    this.links.delete(tokenHash)
  }

  /** Whether the change would be refused (a fourth address in a day), writing nothing. */
  judge(rsvpId: GuestRsvpId, change: ContactChange | undefined, day: string): 'ok' | 'refused' {
    return decideContactChange(
      this.rows.get(rsvpId) ?? null,
      this.counters.get(rsvpId) ?? null,
      change,
      day,
    ).kind === 'refused'
      ? 'refused'
      : 'ok'
  }

  /** What `admit` calls inside its decision: judges the change with the domain's rule and applies it. */
  write(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    change: ContactChange | undefined,
    day: string,
    at: Date,
  ): 'written' | 'refused' {
    const held = this.rows.get(rsvpId) ?? null
    const decision = decideContactChange(held, this.counters.get(rsvpId) ?? null, change, day)
    if (decision.kind === 'refused') return 'refused'
    if (decision.kind === 'remove') {
      this.dropLinksOf(rsvpId)
      this.rows.delete(rsvpId)
    }
    if (decision.kind === 'write') {
      if ([...this.rows.values()].some((row) => row.stopToken === decision.stopToken)) {
        throw new Error('UNIQUE constraint failed: guest_rsvp_contacts.stop_token')
      }
      // A link armed for the old address must not open the reply of the new one.
      this.dropLinksOf(rsvpId)
      this.counters.set(rsvpId, {
        addressChanges: decision.addressChanges,
        addressChangesDay: decision.addressChangesDay,
      })
      this.rows.set(rsvpId, {
        rsvpId,
        eventId,
        email: decision.email,
        stopToken: decision.stopToken,
        createdAt: held?.createdAt ?? at,
      })
    }
    return 'written'
  }

  /** Whether the reply has an address: what the ledger's claim checks as the adapter's `EXISTS` does. */
  has(rsvpId: GuestRsvpId): boolean {
    return this.rows.has(rsvpId)
  }

  /** `ON DELETE CASCADE` from the reply. */
  cascade(rsvpId: GuestRsvpId): void {
    this.dropLinksOf(rsvpId)
    this.rows.delete(rsvpId)
    this.counters.delete(rsvpId)
  }

  async findByRsvp(eventId: EventId, rsvpId: GuestRsvpId): Promise<GuestContact | null> {
    const row = this.rows.get(rsvpId)
    return row !== undefined && row.eventId === eventId ? toContact(row) : null
  }

  async findByRsvps(
    eventId: EventId,
    rsvpIds: readonly GuestRsvpId[],
  ): Promise<ReadonlyMap<GuestRsvpId, GuestContact>> {
    const found = new Map<GuestRsvpId, GuestContact>()
    for (const id of rsvpIds) {
      const row = this.rows.get(id)
      if (row !== undefined && row.eventId === eventId) found.set(id, toContact(row))
    }
    return found
  }

  async findByEmail(eventId: EventId, email: string): Promise<readonly GuestContact[]> {
    return [...this.rows.values()]
      .filter((row) => row.eventId === eventId && row.email === email)
      .sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.rsvpId < b.rsvpId ? -1 : 1),
      )
      .map(toContact)
  }

  async withContact(
    eventId: EventId,
    rsvpIds: readonly GuestRsvpId[],
  ): Promise<ReadonlySet<GuestRsvpId>> {
    return new Set(
      rsvpIds.filter((id) => {
        const row = this.rows.get(id)
        return row !== undefined && row.eventId === eventId
      }),
    )
  }

  async countFor(eventId: EventId): Promise<number> {
    return [...this.rows.values()].filter((row) => row.eventId === eventId).length
  }

  async remove(eventId: EventId, rsvpId: GuestRsvpId): Promise<boolean> {
    const row = this.rows.get(rsvpId)
    if (row === undefined || row.eventId !== eventId) return false
    this.dropLinksOf(rsvpId)
    return this.rows.delete(rsvpId)
  }

  async removeByStopToken(
    token: string,
  ): Promise<{ readonly eventId: EventId; readonly rsvpId: GuestRsvpId } | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.stopToken === token)
    if (row === undefined) return null
    this.dropLinksOf(row.rsvpId)
    this.rows.delete(row.rsvpId)
    return { eventId: row.eventId, rsvpId: row.rsvpId }
  }

  async armRecover(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
  ): Promise<boolean> {
    const row = this.rows.get(rsvpId)
    if (row === undefined || row.eventId !== eventId) return false
    if (this.links.has(tokenHash)) {
      throw new Error('UNIQUE constraint failed: guest_recover_links.token_hash')
    }
    for (const [hash, link] of this.links) {
      if (link.rsvpId === rsvpId && link.expiresAt <= now) this.links.delete(hash)
    }
    const mine = [...this.links].filter(([, link]) => link.rsvpId === rsvpId)
    for (const [hash] of mine.slice(
      0,
      Math.max(0, mine.length - (RECOVER_LINKS_PER_REPLY_MAX - 1)),
    )) {
      this.links.delete(hash)
    }
    this.links.set(tokenHash, { rsvpId, eventId, expiresAt })
    return true
  }

  async disarmRecover(eventId: EventId, tokenHash: string): Promise<void> {
    if (this.links.get(tokenHash)?.eventId === eventId) this.links.delete(tokenHash)
  }
}
