import type { EventId, PhotoId } from '../../domain/shared/ids'
import type { WallRemoteState } from '../../domain/slideshow/wallRemote'

/**
 * What the remote control holds of an event's wall (spec 40, ADR 0023): at most one row per event,
 * created at the first order and erased when the event leaves `live`.
 *
 * Every method takes `eventId` first, and the state is a pure value (`WallRemoteState`: instants in
 * milliseconds), so the rules live in the domain and this port only keeps what they produced.
 */
export interface WallRemoteRepository {
  /** The event's state; the empty one (nothing paused, featured or hidden) when it has no row. */
  find(eventId: EventId): Promise<WallRemoteState>

  /**
   * Writes the whole state, creating the row on the first write. `now` is the row's `updated_at`.
   * The featured photograph, when there is one, must belong to the event (the use case checked it).
   */
  save(eventId: EventId, state: WallRemoteState, now: Date): Promise<void>

  /** Erases the row: the wall of an event that left `live` goes back to what it always did. */
  clear(eventId: EventId): Promise<void>

  /**
   * Ends the featuring when the featured photograph is one of `photoIds` (it left `published`, or
   * went), and leaves everything else of the state alone. Whether it did, so the caller announces a
   * change only when there was one.
   */
  clearFeatured(eventId: EventId, photoIds: readonly PhotoId[], now: Date): Promise<boolean>
}
