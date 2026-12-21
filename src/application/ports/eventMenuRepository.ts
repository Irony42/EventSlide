import type { EventMenu } from '../../domain/events/eventMenu'
import type { EventId } from '../../domain/shared/ids'

/**
 * The menu of an event (spec 52, ADR 0031): one row per event that has one.
 *
 * Reads are lenient (a stored menu a later rule refuses is read with less, never failing); writes
 * take a menu the domain already judged. A menu with no course has no row.
 */
export interface EventMenuRepository {
  /** The menu of an event, or `null` when it has none. Never the row of another event. */
  find(eventId: EventId): Promise<EventMenu | null>

  /**
   * Stores the menu, replacing the one held. A menu with no course removes the row instead. An event
   * that does not exist stores nothing.
   */
  save(eventId: EventId, menu: EventMenu, at: Date): Promise<void>

  /** Removes the menu. Idempotent. */
  delete(eventId: EventId): Promise<void>
}
