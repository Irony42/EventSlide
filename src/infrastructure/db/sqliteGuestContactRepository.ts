import type {
  GuestContact,
  GuestContactRepository,
} from '../../application/ports/guestContactRepository'
import { RECOVER_LINKS_PER_REPLY_MAX } from '../../domain/guestMail/guestMailLimits'
import { asEventId, asGuestRsvpId, type EventId, type GuestRsvpId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromIsoText, toIsoText } from './rowMapping'

/**
 * `guest_rsvp_contacts` (migration 052). The address is **written by `SqliteGuestRsvpRepository.admit`**, in the
 * transaction that decides the reply; this adapter reads it, erases it and runs the recovery link.
 *
 * Every statement is bound to the event but the stop link's (the token alone is the credential). The row goes with
 * its reply (`ON DELETE CASCADE`). The recovery links live in `guest_recover_links` (migration 053), up to three per reply;
 * an address erased, stopped or changed takes them with it (opening one is `SqliteGuestRsvpRepository.consumeRecoverAndRotate`). Instants are ISO text of fixed width, compared as text.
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
    return this.db.transaction((): boolean => {
      this.db.prepare<[string]>(`DELETE FROM guest_recover_links WHERE rsvp_id = ?`).run(rsvpId)
      return (
        this.db
          .prepare<[string, string]>(
            `DELETE FROM guest_rsvp_contacts WHERE event_id = ? AND rsvp_id = ?`,
          )
          .run(eventId, rsvpId).changes > 0
      )
    })()
  }

  async removeByStopToken(
    token: string,
  ): Promise<{ readonly eventId: EventId; readonly rsvpId: GuestRsvpId } | null> {
    const row = this.db.transaction(() => {
      const erased = this.db
        .prepare<[string], { readonly event_id: string; readonly rsvp_id: string }>(
          `DELETE FROM guest_rsvp_contacts WHERE stop_token = ? RETURNING event_id, rsvp_id`,
        )
        .get(token)
      if (erased !== undefined) {
        this.db
          .prepare<[string]>(`DELETE FROM guest_recover_links WHERE rsvp_id = ?`)
          .run(erased.rsvp_id)
      }
      return erased
    })()
    return row === undefined
      ? null
      : { eventId: asEventId(row.event_id), rsvpId: asGuestRsvpId(row.rsvp_id) }
  }

  async armRecover(
    eventId: EventId,
    rsvpId: GuestRsvpId,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
  ): Promise<boolean> {
    return this.db.transaction((): boolean => {
      const held = this.db
        .prepare<[string, string], { readonly one: number }>(
          `SELECT 1 AS one FROM guest_rsvp_contacts WHERE event_id = ? AND rsvp_id = ?`,
        )
        .get(eventId, rsvpId)
      if (held === undefined) return false
      this.db
        .prepare<[string, string]>(
          `DELETE FROM guest_recover_links WHERE rsvp_id = ? AND expires_at <= ?`,
        )
        .run(rsvpId, toIsoText(now))
      // Room for the new one: keep the newest (max - 1), by insertion order.
      this.db
        .prepare<[string, string, number]>(
          `DELETE FROM guest_recover_links
            WHERE rsvp_id = ? AND rowid NOT IN (
              SELECT rowid FROM guest_recover_links WHERE rsvp_id = ? ORDER BY rowid DESC LIMIT ?)`,
        )
        .run(rsvpId, rsvpId, RECOVER_LINKS_PER_REPLY_MAX - 1)
      this.db
        .prepare<[string, string, string, string]>(
          `INSERT INTO guest_recover_links (token_hash, rsvp_id, event_id, expires_at) VALUES (?, ?, ?, ?)`,
        )
        .run(tokenHash, rsvpId, eventId, toIsoText(expiresAt))
      return true
    })()
  }

  async disarmRecover(eventId: EventId, tokenHash: string): Promise<void> {
    this.db
      .prepare<[string, string]>(
        `DELETE FROM guest_recover_links WHERE event_id = ? AND token_hash = ?`,
      )
      .run(eventId, tokenHash)
  }
}
