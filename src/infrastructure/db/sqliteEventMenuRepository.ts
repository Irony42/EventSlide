import type { EventMenuRepository } from '../../application/ports/eventMenuRepository'
import { isEmptyEventMenu, restoreEventMenu, type EventMenu } from '../../domain/events/eventMenu'
import type { EventId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { toIsoText } from './rowMapping'

interface MenuRow {
  readonly menu: string
  readonly show_on_invite: number
}

/** The stored JSON, or `null` (read as no menu) if it cannot be parsed. */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

/** `EventMenuRepository` over `event_menus` (migration 060). */
export class SqliteEventMenuRepository implements EventMenuRepository {
  constructor(private readonly db: Db) {}

  async find(eventId: EventId): Promise<EventMenu | null> {
    const row = this.db
      .prepare<[string], MenuRow>(`SELECT menu, show_on_invite FROM event_menus WHERE event_id = ?`)
      .get(eventId)
    if (row === undefined) return null
    const restored = restoreEventMenu({
      ...(parsed(row.menu) as object | null),
      showOnInvite: row.show_on_invite === 1,
    })
    return isEmptyEventMenu(restored) ? null : restored
  }

  async save(eventId: EventId, menu: EventMenu, at: Date): Promise<void> {
    if (isEmptyEventMenu(menu)) {
      await this.delete(eventId)
      return
    }
    // `SELECT … FROM events` so an event that is not there stores nothing (and never trips the
    // foreign key).
    this.db
      .prepare(
        `INSERT INTO event_menus (event_id, menu, show_on_invite, updated_at)
              SELECT id, ?, ?, ? FROM events WHERE id = ?
         ON CONFLICT (event_id) DO UPDATE SET menu = excluded.menu,
                                              show_on_invite = excluded.show_on_invite,
                                              updated_at = excluded.updated_at`,
      )
      .run(
        JSON.stringify({ courses: menu.courses }),
        menu.showOnInvite ? 1 : 0,
        toIsoText(at),
        eventId,
      )
  }

  async delete(eventId: EventId): Promise<void> {
    this.db.prepare(`DELETE FROM event_menus WHERE event_id = ?`).run(eventId)
  }
}
