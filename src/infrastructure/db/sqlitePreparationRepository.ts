import type {
  PreparationFact,
  PreparationRecord,
  PreparationRepository,
} from '../../application/ports/preparationRepository'
import type { EventId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromNullableIsoText, toIsoText } from './rowMapping'

interface PreparationRow {
  readonly appearance_ack_at: string | null
  readonly moderation_ack_at: string | null
  readonly print_opened_at: string | null
  readonly wall_seen_at: string | null
  readonly dismissed_at: string | null
}

/** The column a fact is kept in. A closed map: a column name never comes from a caller. */
const COLUMN: Readonly<Record<PreparationFact, string>> = {
  appearance: 'appearance_ack_at',
  moderation: 'moderation_ack_at',
  print: 'print_opened_at',
  wall: 'wall_seen_at',
}

/** `PreparationRepository` over `event_preparation` (migration 045). */
export class SqlitePreparationRepository implements PreparationRepository {
  constructor(private readonly db: Db) {}

  async find(eventId: EventId): Promise<PreparationRecord> {
    const row = this.db
      .prepare<[string], PreparationRow>(
        `SELECT appearance_ack_at, moderation_ack_at, print_opened_at, wall_seen_at, dismissed_at
           FROM event_preparation WHERE event_id = ?`,
      )
      .get(eventId)
    return {
      appearanceAckAt: fromNullableIsoText(row?.appearance_ack_at ?? null),
      moderationAckAt: fromNullableIsoText(row?.moderation_ack_at ?? null),
      printOpenedAt: fromNullableIsoText(row?.print_opened_at ?? null),
      wallSeenAt: fromNullableIsoText(row?.wall_seen_at ?? null),
      dismissedAt: fromNullableIsoText(row?.dismissed_at ?? null),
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

  async setDismissed(eventId: EventId, at: Date | null): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO event_preparation (event_id, dismissed_at)
              SELECT id, ? FROM events WHERE id = ?
         ON CONFLICT (event_id) DO UPDATE SET dismissed_at = excluded.dismissed_at`,
      )
      .run(at === null ? null : toIsoText(at), eventId)
  }
}
