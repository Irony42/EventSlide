import type { WallRemoteRepository } from '../../application/ports/wallRemoteRepository'
import { asPhotoId, type EventId, type PhotoId } from '../../domain/shared/ids'
import { isMomentKind } from '../../domain/slideshow/wallMoment'
import { EMPTY_WALL_REMOTE, type WallRemoteState } from '../../domain/slideshow/wallRemote'
import type { Db } from './connection'
import { fromIsoText, toIsoText } from './rowMapping'

interface WallRemoteRow {
  readonly paused_at: string | null
  readonly featured_photo_id: string | null
  readonly featured_until: string | null
  readonly qr_hidden_until: string | null
  readonly moment_kind: string | null
  readonly moment_started_at: string | null
  readonly moment_until: string | null
}

const msOf = (text: string | null): number | null =>
  text === null ? null : fromIsoText(text).getTime()
const textOf = (ms: number | null): string | null => (ms === null ? null : toIsoText(new Date(ms)))

const toState = (row: WallRemoteRow): WallRemoteState => ({
  pausedAtMs: msOf(row.paused_at),
  // The photograph and its deadline are written together and cleared together.
  featured:
    row.featured_photo_id === null || row.featured_until === null
      ? null
      : {
          photoId: asPhotoId(row.featured_photo_id),
          untilMs: fromIsoText(row.featured_until).getTime(),
        },
  qrHiddenUntilMs: msOf(row.qr_hidden_until),
  // Written and cleared together; a kind the catalogue no longer knows reads as no moment.
  moment:
    isMomentKind(row.moment_kind) && row.moment_started_at !== null && row.moment_until !== null
      ? {
          kind: row.moment_kind,
          startedAtMs: fromIsoText(row.moment_started_at).getTime(),
          untilMs: fromIsoText(row.moment_until).getTime(),
        }
      : null,
})

/**
 * `WallRemoteRepository` over `event_wall_remote` (migration 046). **Every statement names
 * `event_id`.** A photograph's erasure clears the featuring through the foreign key
 * (`ON DELETE SET NULL`), which leaves `featured_until` behind: `toState` reads a row with a deadline
 * and no photograph as "nothing featured".
 */
export class SqliteWallRemoteRepository implements WallRemoteRepository {
  constructor(private readonly db: Db) {}

  async find(eventId: EventId): Promise<WallRemoteState> {
    const row = this.db
      .prepare<[string], WallRemoteRow>(
        `SELECT paused_at, featured_photo_id, featured_until, qr_hidden_until,
                moment_kind, moment_started_at, moment_until
           FROM event_wall_remote WHERE event_id = ?`,
      )
      .get(eventId)
    return row === undefined ? EMPTY_WALL_REMOTE : toState(row)
  }

  async save(eventId: EventId, state: WallRemoteState, now: Date): Promise<void> {
    // `SELECT … FROM events`: an event that is not there saves nothing, and never trips the key.
    this.db
      .prepare(
        `INSERT INTO event_wall_remote
                (event_id, paused_at, featured_photo_id, featured_until, qr_hidden_until,
                 moment_kind, moment_started_at, moment_until, updated_at)
              SELECT id, @paused_at, @featured_photo_id, @featured_until, @qr_hidden_until,
                     @moment_kind, @moment_started_at, @moment_until, @updated_at
                FROM events WHERE id = @event_id
         ON CONFLICT (event_id) DO UPDATE SET
                paused_at = excluded.paused_at,
                featured_photo_id = excluded.featured_photo_id,
                featured_until = excluded.featured_until,
                qr_hidden_until = excluded.qr_hidden_until,
                moment_kind = excluded.moment_kind,
                moment_started_at = excluded.moment_started_at,
                moment_until = excluded.moment_until,
                updated_at = excluded.updated_at`,
      )
      .run({
        event_id: eventId,
        paused_at: textOf(state.pausedAtMs),
        featured_photo_id: state.featured?.photoId ?? null,
        featured_until: textOf(state.featured?.untilMs ?? null),
        qr_hidden_until: textOf(state.qrHiddenUntilMs),
        moment_kind: state.moment?.kind ?? null,
        moment_started_at: textOf(state.moment?.startedAtMs ?? null),
        moment_until: textOf(state.moment?.untilMs ?? null),
        updated_at: toIsoText(now),
      })
  }

  async clear(eventId: EventId): Promise<void> {
    this.db.prepare<[string]>(`DELETE FROM event_wall_remote WHERE event_id = ?`).run(eventId)
  }

  async clearFeatured(eventId: EventId, photoIds: readonly PhotoId[], now: Date): Promise<boolean> {
    return this.db
      .transaction((): boolean => {
        const row = this.db
          .prepare<[string], { featured_photo_id: string | null }>(
            `SELECT featured_photo_id FROM event_wall_remote WHERE event_id = ?`,
          )
          .get(eventId)
        const featured = row?.featured_photo_id ?? null
        if (featured === null || !photoIds.some((id) => id === featured)) return false

        this.db
          .prepare(
            `UPDATE event_wall_remote
                SET featured_photo_id = NULL, featured_until = NULL, updated_at = ?
              WHERE event_id = ?`,
          )
          .run(toIsoText(now), eventId)
        return true
      })
      .immediate()
  }
}
