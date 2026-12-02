import type { EventId, PhotoId } from '../../domain/shared/ids'
import { EMPTY_WALL_REMOTE, type WallRemoteState } from '../../domain/slideshow/wallRemote'
import type { WallRemoteRepository } from '../ports/wallRemoteRepository'

/** `WallRemoteRepository` in memory: one state per event, the empty one for an event with none. */
export class FakeWallRemoteRepository implements WallRemoteRepository {
  private readonly rows = new Map<EventId, WallRemoteState>()

  /** Puts a state in without the rules, for a test that needs one the use cases would refuse. */
  seed(eventId: EventId, state: WallRemoteState): this {
    this.rows.set(eventId, state)
    return this
  }

  /** Whether the event has a row at all (an erased one has none). */
  has(eventId: EventId): boolean {
    return this.rows.has(eventId)
  }

  async find(eventId: EventId): Promise<WallRemoteState> {
    return this.rows.get(eventId) ?? EMPTY_WALL_REMOTE
  }

  async save(eventId: EventId, state: WallRemoteState, _now: Date): Promise<void> {
    this.rows.set(eventId, state)
  }

  async clear(eventId: EventId): Promise<void> {
    this.rows.delete(eventId)
  }

  async clearFeatured(
    eventId: EventId,
    photoIds: readonly PhotoId[],
    _now: Date,
  ): Promise<boolean> {
    const state = this.rows.get(eventId)
    if (state?.featured == null || !photoIds.includes(state.featured.photoId)) return false
    this.rows.set(eventId, { ...state, featured: null })
    return true
  }
}
