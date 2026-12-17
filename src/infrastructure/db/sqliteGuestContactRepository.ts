import type {
  GuestContact,
  GuestContactRepository,
} from '../../application/ports/guestContactRepository'
import { asEventId, asGuestRsvpId, type EventId, type GuestRsvpId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromIsoText, toIsoText } from './rowMapping'

/**
 * `guest_rsvp_contacts` (migration 051). The address is **written by `SqliteGuestRsvpRepository.admit`**, in the
 * transaction that decides the reply; this adapter reads it, erases it and runs the recovery link.
 *
 * Every statement is bound to the event but the stop link's (the token alone is the credential). The row goes with
 * its reply (`ON DELETE CASCADE`). `consumeRecover` is one `UPDATE … RETURNING`, so two taps on the link cannot both
 * succeed. Instants are ISO text of fixed width, compared as text.
 */

interface ContactRow {
  readonly rsvp_id: string
  readonly event_id: string
  readonly email: string
  readonly stop_token: string
  readonly created_at: string
}

const COLUMNS = 'rsvp_id, event_id, email, stop_token, created_at'

const toContact = (row: ContactRow): GuestContact => ({
  rsvpId: asGuestRsvpId(row.rsvp_id),
  eventId: asEventId(row.event_id),
  email: row.email,
  stopToken: row.stop_token,
  createdAt: fromIsoText(row.created_at),
})

export class SqliteGuestContactRepository implements GuestContactRepository {
  constructor(private readonly db: Db) {}

  async findByRsvp(eventId: EventId, rsvpId: GuestRsvpId): Promise<GuestContact | null> {
    const row = this.db
      .prepare<[string, string], ContactRow>(
        `SELECT ${COLUMNS} FROM guest_rsvp_contacts WHERE event_id = ? AND rsvp_id = ?`,
      )
      .get(eventId, rsvpId)
    return row === undefined ? null : toContact(row)
  }

  async findByRsvps(
    eventId: EventId,
    rsvpIds: readonly GuestRsvpId[],
  ): Promise<ReadonlyMap<GuestRsvpId, GuestContact>> {
    const found = new Map<GuestRsvpId, GuestContact>()
    if (rsvpIds.length === 0) return found
    // One statement per 500 ids: SQLite's variable limit is not in the way of a whole event's replies.
    for (let from = 0; from < rsvpIds.length; from += 500) {
      const chunk = rsvpIds.slice(from, from + 500)
      const rows = this.db
        .prepare<unknown[], ContactRow>(
          `SELECT ${COLUMNS} FROM guest_rsvp_contacts
            WHERE event_id = ? AND rsvp_id IN (${chunk.map(() => '?').join(', ')})`,
        )
        .all(eventId, ...chunk)
      for (const row of rows) found.set(asGuestRsvpId(row.rsvp_id), toContact(row))
    }
    return found
  }

  async findByEmail(eventId: EventId, email: string): Promise<readonly GuestContact[]> {
    return this.db
      .prepare<[string, string], ContactRow>(
        `SELECT ${COLUMNS} FROM guest_rsvp_contacts WHERE event_id = ? AND email = ?
          ORDER BY created_at, rsvp_id`,
      )
      .all(eventId, email)
      .map(toContact)
  }

  async withContact(
    eventId: EventId,
    rsvpIds: readonly GuestRsvpId[],
  ): Promise<ReadonlySet<GuestRsvpId>> {
    return new Set((await this.findByRsvps(eventId, rsvpIds)).keys())
  }

  async countFor(eventId: EventId): Promise<number> {
    const row = this.db
      .prepare<[string], { readonly n: number }>(
        `SELECT COUNT(*) AS n FROM guest_rsvp_contacts WHERE event_id = ?`,
      )
      .get(eventId)
    return row?.n ?? 0
  }

  async remove(eventId: EventId, rsvpId: GuestRsvpId): Promise<boolean> {
    return (
      this.db
        .prepare<[string, string]>(
          `DELETE FROM guest_rsvp_contacts WHERE event_id = ? AND rsvp_id = ?`,
        )
        .run(eventId, rsvpId).changes > 0
    )
  }

  async removeByStopToken(
    token: string,
  ): Promise<{ readonly eventId: EventId; readonly rsvpId: GuestRsvpId } | null> {
    const row = this.db
      .prepare<[string], { readonly event_id: string; readonly rsvp_id: string }>(
        `DELETE FROM guest_rsvp_contacts WHERE stop_token = ? RETURNING event_id, rsvp_id`,
      )
      .get(token)
    return row === undefined
      ? null
      : { eventId: asEventId(row.event_id), rsvpId: asGuestRsvpId(row.rsvp_id) }
  }

  async startRecover(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    return (
      this.db
        .prepare<[string, string, string, string]>(
          `UPDATE guest_rsvp_contacts SET recover_token_hash = ?, recover_expires_at = ?
            WHERE event_id = ? AND rsvp_id = ?`,
        )
        .run(tokenHash, toIsoText(expiresAt), eventId, rsvpId).changes > 0
    )
  }

  async consumeRecover(
    eventId: EventId,
    tokenHash: string,
    now: Date,
  ): Promise<GuestRsvpId | null> {
    const row = this.db
      .prepare<[string, string, string], { readonly rsvp_id: string }>(
        `UPDATE guest_rsvp_contacts SET recover_token_hash = NULL, recover_expires_at = NULL
          WHERE event_id = ? AND recover_token_hash = ? AND recover_expires_at > ?
          RETURNING rsvp_id`,
      )
      .get(eventId, tokenHash, toIsoText(now))
    return row === undefined ? null : asGuestRsvpId(row.rsvp_id)
  }
}
