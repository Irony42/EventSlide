import {
  decideContactChange,
  type AddressCounter,
  type ContactChange,
  type HeldContact,
} from '../../domain/guestMail/guestContactChange'
import type { EventId, GuestRsvpId } from '../../domain/shared/ids'
import type { GuestContact, GuestContactRepository } from '../ports/guestContactRepository'

interface Row extends HeldContact {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly createdAt: Date
  readonly recoverHash: string | null
  readonly recoverExpiresAt: Date | null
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
  /** The day's count of address changes: kept apart from the row, which erasing the address deletes. */
  private readonly counters = new Map<GuestRsvpId, AddressCounter>()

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
    if (decision.kind === 'remove') this.rows.delete(rsvpId)
    if (decision.kind === 'write') {
      if ([...this.rows.values()].some((row) => row.stopToken === decision.stopToken)) {
        throw new Error('UNIQUE constraint failed: guest_rsvp_contacts.stop_token')
      }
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
        // A link armed for the old address must not open the reply of the new one.
        recoverHash: null,
        recoverExpiresAt: null,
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
    return this.rows.delete(rsvpId)
  }

  async removeByStopToken(
    token: string,
  ): Promise<{ readonly eventId: EventId; readonly rsvpId: GuestRsvpId } | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.stopToken === token)
    if (row === undefined) return null
    this.rows.delete(row.rsvpId)
    return { eventId: row.eventId, rsvpId: row.rsvpId }
  }

  async startRecover(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    const row = this.rows.get(rsvpId)
    if (row === undefined || row.eventId !== eventId) return false
    if ([...this.rows.values()].some((other) => other !== row && other.recoverHash === tokenHash)) {
      throw new Error('UNIQUE constraint failed: guest_rsvp_contacts.recover_token_hash')
    }
    this.rows.set(rsvpId, { ...row, recoverHash: tokenHash, recoverExpiresAt: expiresAt })
    return true
  }

  async consumeRecover(
    eventId: EventId,
    tokenHash: string,
    now: Date,
  ): Promise<GuestRsvpId | null> {
    const row = [...this.rows.values()].find(
      (candidate) => candidate.eventId === eventId && candidate.recoverHash === tokenHash,
    )
    if (row === undefined || row.recoverExpiresAt === null || row.recoverExpiresAt <= now) {
      return null
    }
    this.rows.set(row.rsvpId, { ...row, recoverHash: null, recoverExpiresAt: null })
    return row.rsvpId
  }
}
