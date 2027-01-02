import type { WallOwner, WallOwnersReader } from '../../application/ports/wallOwners'
import { asClientId, type EventId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromNullableIsoText } from './rowMapping'

/**
 * `WallOwnersReader` over SQLite, for the operator's server monitor. **The event's name, slug and join
 * code are not selected** (D-06): the client's name and the event's date are all that leaves this file.
 * One primary-key read per event that has a wall open, every ten seconds while the page is on screen.
 */
const OWNER_SQL = `
SELECT c.id AS client_id, c.name AS client_name, e.starts_at
  FROM events e
  LEFT JOIN clients c ON c.id = e.client_id
 WHERE e.id = ?`

interface OwnerRow {
  readonly client_id: string | null
  readonly client_name: string | null
  readonly starts_at: string | null
}

export class SqliteWallOwners implements WallOwnersReader {
  constructor(private readonly db: Db) {}

  async ownersOf(eventIds: readonly EventId[]): Promise<ReadonlyMap<EventId, WallOwner>> {
    const statement = this.db.prepare<[string], OwnerRow>(OWNER_SQL)
    const owners = new Map<EventId, WallOwner>()
    for (const eventId of eventIds) {
      const row = statement.get(eventId)
      if (row === undefined) continue
      owners.set(eventId, {
        client:
          row.client_id === null || row.client_name === null
            ? null
            : { id: asClientId(row.client_id), name: row.client_name },
        startsAt: fromNullableIsoText(row.starts_at),
      })
    }
    return owners
  }
}
