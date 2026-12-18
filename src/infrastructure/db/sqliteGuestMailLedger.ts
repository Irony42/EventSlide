import type {
  ExpiredGuestMail,
  GuestMailLedger,
  GuestMailOutcome,
  PendingGuestMail,
  UnsentGuestMail,
} from '../../application/ports/guestMailLedger'
import { isGuestMailKind, type GuestMailKind } from '../../domain/guestMail/guestMailKind'
import { asEventId, asGuestRsvpId, type EventId, type GuestRsvpId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromIsoText, toIsoText } from './rowMapping'

/**
 * `guest_mail_notices` (migration 052).
 *
 * `note` is one statement and its `changes` is the answer: the `INSERT … SELECT` from `guest_rsvps` (so a reply that
 * does not exist inserts no row, rather than failing on the foreign key) settles a row that is queued and does
 * nothing to one already sent (`ON CONFLICT DO UPDATE … WHERE sent_at IS NULL`). The write that placed or settled the
 * row is the only one that sees `1`, which is what lets the sweep and a request send one mail.
 *
 * The table has no `CHECK` on `kind`: the domain's vocabulary is applied here, before the statement.
 */

const assertKnown = (kind: string): void => {
  if (!isGuestMailKind(kind)) throw new Error(`unknown guest mail kind: ${String(kind)}`)
}

export class SqliteGuestMailLedger implements GuestMailLedger {
  constructor(private readonly db: Db) {}

  async note(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
    outcome: GuestMailOutcome,
  ): Promise<boolean> {
    assertKnown(kind)
    return this.settle(rsvpId, eventId, kind, key, at, outcome, false)
  }

  async claim(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
  ): Promise<boolean> {
    assertKnown(kind)
    return this.settle(rsvpId, eventId, kind, key, at, 'skipped', true)
  }

  async confirmSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    return (
      this.db
        .prepare(
          `UPDATE guest_mail_notices SET outcome = 'sent'
            WHERE rsvp_id = ? AND kind = ? AND key = ? AND sent_at IS NOT NULL AND outcome = 'skipped'`,
        )
        .run(rsvpId, kind, key).changes === 1
    )
  }

  private settle(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
    outcome: GuestMailOutcome,
    needsAddress: boolean,
  ): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key, sent_at, outcome)
              SELECT id, event_id, ?, ?, ?, ? FROM guest_rsvps WHERE id = ? AND event_id = ?
                 AND (? = 0 OR EXISTS (SELECT 1 FROM guest_rsvp_contacts c WHERE c.rsvp_id = guest_rsvps.id))
         ON CONFLICT (rsvp_id, kind, key) DO UPDATE SET sent_at = excluded.sent_at, outcome = excluded.outcome
                                                  WHERE guest_mail_notices.sent_at IS NULL`,
      )
      .run(kind, key, toIsoText(at), outcome, rsvpId, eventId, needsAddress ? 1 : 0)
    return result.changes === 1
  }

  async enqueue(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    dueUntil: Date,
  ): Promise<boolean> {
    assertKnown(kind)
    const result = this.db
      .prepare(
        `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key, due_until)
              SELECT id, event_id, ?, ?, ? FROM guest_rsvps WHERE id = ? AND event_id = ?
         ON CONFLICT (rsvp_id, kind, key) DO NOTHING`,
      )
      .run(kind, key, toIsoText(dueUntil), rsvpId, eventId)
    return result.changes === 1
  }

  async isSettled(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    const row = this.db
      .prepare(
        `SELECT 1 AS found FROM guest_mail_notices
          WHERE rsvp_id = ? AND kind = ? AND key = ? AND sent_at IS NOT NULL`,
      )
      .get(rsvpId, kind, key)
    return row !== undefined
  }

  async hasSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    const row = this.db
      .prepare(
        `SELECT 1 AS found FROM guest_mail_notices
          WHERE rsvp_id = ? AND kind = ? AND key = ? AND sent_at IS NOT NULL AND outcome = 'sent'`,
      )
      .get(rsvpId, kind, key)
    return row !== undefined
  }

  async pending(now: Date, limit: number, offset = 0): Promise<readonly PendingGuestMail[]> {
    return this.db
      .prepare<
        [string, number, number],
        {
          readonly rsvp_id: string
          readonly event_id: string
          readonly kind: string
          readonly key: string
          readonly due_until: string
        }
      >(
        `SELECT rsvp_id, event_id, kind, key, due_until FROM guest_mail_notices
          WHERE sent_at IS NULL AND due_until IS NOT NULL AND due_until >= ?
          ORDER BY due_until, rsvp_id, kind, key
          LIMIT ? OFFSET ?`,
      )
      .all(toIsoText(now), Math.max(0, limit), Math.max(0, offset))
      .flatMap((row) =>
        isGuestMailKind(row.kind)
          ? [
              {
                rsvpId: asGuestRsvpId(row.rsvp_id),
                eventId: asEventId(row.event_id),
                kind: row.kind,
                key: row.key,
                dueUntil: fromIsoText(row.due_until),
              },
            ]
          : [],
      )
  }

  async settleQueued(
    rsvpId: GuestRsvpId,
    kind: GuestMailKind,
    keyPrefix: string,
    exceptKey: string,
    at: Date,
  ): Promise<number> {
    return this.db
      .prepare(
        `UPDATE guest_mail_notices SET sent_at = ?, outcome = 'skipped'
          WHERE rsvp_id = ? AND kind = ? AND sent_at IS NULL AND key <> ?
            AND substr(key, 1, length(?)) = ?`,
      )
      .run(toIsoText(at), rsvpId, kind, exceptKey, keyPrefix, keyPrefix).changes
  }

  async hasSentWithPrefix(
    rsvpId: GuestRsvpId,
    kind: GuestMailKind,
    keyPrefix: string,
  ): Promise<boolean> {
    const row = this.db
      .prepare(
        `SELECT 1 AS found FROM guest_mail_notices
          WHERE rsvp_id = ? AND kind = ? AND sent_at IS NOT NULL AND outcome = 'sent'
            AND substr(key, 1, length(?)) = ? LIMIT 1`,
      )
      .get(rsvpId, kind, keyPrefix, keyPrefix)
    return row !== undefined
  }

  async countByKey(
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
  ): Promise<{ readonly sent: number; readonly skipped: number }> {
    const row = this.db
      .prepare<
        [string, string, string],
        { readonly sent: number | null; readonly skipped: number | null }
      >(
        `SELECT SUM(outcome = 'sent') AS sent, SUM(outcome = 'skipped') AS skipped
           FROM guest_mail_notices
          WHERE event_id = ? AND kind = ? AND key = ? AND sent_at IS NOT NULL`,
      )
      .get(eventId, kind, key)
    return { sent: row?.sent ?? 0, skipped: row?.skipped ?? 0 }
  }

  async settledRsvps(
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
  ): Promise<ReadonlySet<GuestRsvpId>> {
    const rows = this.db
      .prepare<[string, string, string], { readonly rsvp_id: string }>(
        `SELECT rsvp_id FROM guest_mail_notices
          WHERE event_id = ? AND kind = ? AND key = ? AND sent_at IS NOT NULL`,
      )
      .all(eventId, kind, key)
    return new Set(rows.map((row) => row.rsvp_id as GuestRsvpId))
  }

  async expired(now: Date, limit: number): Promise<readonly ExpiredGuestMail[]> {
    return this.db
      .prepare<
        [string, number],
        {
          readonly rsvp_id: string
          readonly event_id: string
          readonly kind: string
          readonly key: string
        }
      >(
        `SELECT rsvp_id, event_id, kind, key FROM guest_mail_notices
          WHERE sent_at IS NULL AND due_until IS NOT NULL AND due_until < ?
          ORDER BY due_until, rsvp_id, kind, key LIMIT ?`,
      )
      .all(toIsoText(now), limit)
      .map((row) => ({
        rsvpId: asGuestRsvpId(row.rsvp_id),
        eventId: asEventId(row.event_id),
        kind: row.kind as GuestMailKind,
        key: row.key,
      }))
  }

  async settleSkipped(mails: readonly UnsentGuestMail[], now: Date): Promise<number> {
    for (const mail of mails) assertKnown(mail.kind)
    return this.db
      .transaction(() => {
        const counts = new Map<EventId, number>()
        let settled = 0
        for (const mail of mails) {
          if (!this.settle(mail.rsvpId, mail.eventId, mail.kind, mail.key, now, 'skipped', false))
            continue
          settled += 1
          if (mail.counted) counts.set(mail.eventId, (counts.get(mail.eventId) ?? 0) + 1)
        }
        for (const [eventId, n] of counts) {
          this.db
            .prepare<[number, string]>(
              `UPDATE guest_invites SET unsent_guest_mails = unsent_guest_mails + ? WHERE event_id = ?`,
            )
            .run(n, eventId)
        }
        return settled
      })
      .immediate()
  }
}
