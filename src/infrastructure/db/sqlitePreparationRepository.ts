import type {
  PreparationFact,
  PreparationRecord,
  PreparationRepository,
  TestSessionRecord,
} from '../../application/ports/preparationRepository'
import type { RetractableKey } from '../../domain/preparation/preparationItems'
import { asEventId, asPhotoId, type EventId, type PhotoId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

interface PreparationRow {
  readonly appearance_ack_at: string | null
  readonly moderation_ack_at: string | null
  readonly print_opened_at: string | null
  readonly wall_seen_at: string | null
  readonly dismissed_at: string | null
  readonly test_wall_served_at: string | null
  readonly invitations_declined_at: string | null
}

/** The column a fact is kept in. A closed map: a column name never comes from a caller. */
const COLUMN: Readonly<Record<PreparationFact, string>> = {
  appearance: 'appearance_ack_at',
  moderation: 'moderation_ack_at',
  print: 'print_opened_at',
  wall: 'wall_seen_at',
  invitations: 'invitations_declined_at',
}

/** `PreparationRepository` over `event_preparation` (migration 045). */
export class SqlitePreparationRepository implements PreparationRepository {
  constructor(private readonly db: Db) {}

  async find(eventId: EventId): Promise<PreparationRecord> {
    const row = this.db
      .prepare<[string], PreparationRow>(
        `SELECT appearance_ack_at, moderation_ack_at, print_opened_at, wall_seen_at, dismissed_at,
                test_wall_served_at, invitations_declined_at
           FROM event_preparation WHERE event_id = ?`,
      )
      .get(eventId)
    return {
      appearanceAckAt: fromNullableIsoText(row?.appearance_ack_at ?? null),
      moderationAckAt: fromNullableIsoText(row?.moderation_ack_at ?? null),
      printOpenedAt: fromNullableIsoText(row?.print_opened_at ?? null),
      wallSeenAt: fromNullableIsoText(row?.wall_seen_at ?? null),
      testWallServedAt: fromNullableIsoText(row?.test_wall_served_at ?? null),
      dismissedAt: fromNullableIsoText(row?.dismissed_at ?? null),
      invitationsDeclinedAt: fromNullableIsoText(row?.invitations_declined_at ?? null),
    }
  }

  async acknowledge(eventId: EventId, fact: PreparationFact, at: Date): Promise<void> {
    const column = COLUMN[fact]
    // `SELECT … FROM events` so an event that is not there records nothing (and never trips the
    // foreign key); `COALESCE` keeps the first date.
    this.db
      .prepare(
        `INSERT INTO event_preparation (event_id, ${column})
              SELECT id, ? FROM events WHERE id = ?
         ON CONFLICT (event_id) DO UPDATE SET ${column} = COALESCE(${column}, excluded.${column})`,
      )
      .run(toIsoText(at), eventId)
  }

  async restate(eventId: EventId, fact: 'moderation', instead: Date, at: Date): Promise<void> {
    const column = COLUMN[fact]
    this.db
      .prepare(`UPDATE event_preparation SET ${column} = ? WHERE event_id = ? AND ${column} = ?`)
      .run(toIsoText(at), eventId, toIsoText(instead))
  }

  async retract(eventId: EventId, fact: RetractableKey): Promise<void> {
    const column = COLUMN[fact]
    this.db.prepare(`UPDATE event_preparation SET ${column} = NULL WHERE event_id = ?`).run(eventId)
  }

  async setDismissed(eventId: EventId, at: Date | null): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO event_preparation (event_id, dismissed_at)
              SELECT id, ? FROM events WHERE id = ?
         ON CONFLICT (event_id) DO UPDATE SET dismissed_at = excluded.dismissed_at`,
      )
      .run(at === null ? null : toIsoText(at), eventId)
  }

  async findTestSession(eventId: EventId): Promise<TestSessionRecord | null> {
    const row = this.db
      .prepare<
        [string],
        {
          readonly test_token_hash: string | null
          readonly test_expires_at: string | null
          readonly test_photo_id: string | null
        }
      >(
        `SELECT test_token_hash, test_expires_at, test_photo_id
           FROM event_preparation WHERE event_id = ?`,
      )
      .get(eventId)
    if (row === undefined || row.test_token_hash === null || row.test_expires_at === null) {
      return null
    }
    return {
      tokenHash: row.test_token_hash,
      expiresAt: fromIsoText(row.test_expires_at),
      photoId: row.test_photo_id === null ? null : asPhotoId(row.test_photo_id),
    }
  }

  async startTestSession(eventId: EventId, tokenHash: string, expiresAt: Date): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO event_preparation (event_id, test_token_hash, test_expires_at, test_photo_id)
              SELECT id, ?, ?, NULL FROM events WHERE id = ?
         ON CONFLICT (event_id) DO UPDATE SET test_token_hash = excluded.test_token_hash,
                                              test_expires_at = excluded.test_expires_at,
                                              test_photo_id   = NULL`,
      )
      .run(tokenHash, toIsoText(expiresAt), eventId)
  }

  async attachTestPhoto(eventId: EventId, tokenHash: string, photoId: PhotoId): Promise<boolean> {
    return (
      this.db
        .prepare(
          `UPDATE event_preparation SET test_photo_id = ?
            WHERE event_id = ? AND test_token_hash = ? AND test_photo_id IS NULL`,
        )
        .run(photoId, eventId, tokenHash).changes > 0
    )
  }

  async clearTestSession(eventId: EventId): Promise<void> {
    this.db
      .prepare(
        `UPDATE event_preparation
            SET test_token_hash = NULL, test_expires_at = NULL, test_photo_id = NULL
          WHERE event_id = ?`,
      )
      .run(eventId)
  }

  async markTestWallServed(eventId: EventId, at: Date, photoSentAt: Date): Promise<void> {
    this.db
      .prepare(
        `UPDATE event_preparation SET test_wall_served_at = ?
          WHERE event_id = ?
            AND (test_wall_served_at IS NULL OR test_wall_served_at < ?)`,
      )
      .run(toIsoText(at), eventId, toIsoText(photoSentAt))
  }

  async listTestSessions(): Promise<
    readonly { readonly eventId: EventId; readonly expiresAt: Date }[]
  > {
    return this.db
      .prepare<[], { readonly event_id: string; readonly test_expires_at: string }>(
        `SELECT event_id, test_expires_at FROM event_preparation WHERE test_token_hash IS NOT NULL`,
      )
      .all()
      .map((row) => ({
        eventId: asEventId(row.event_id),
        expiresAt: fromIsoText(row.test_expires_at),
      }))
  }
}
