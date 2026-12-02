import type { WallScreens } from '../ports/wallScreens'
import type { EventId } from '../../domain/shared/ids'

/** A wall screen count a test sets by hand. */
export class FakeWallScreens implements WallScreens {
  private readonly counts = new Map<EventId, number>()

  set(eventId: EventId, count: number): void {
    this.counts.set(eventId, count)
  }

  count(eventId: EventId): number {
    return this.counts.get(eventId) ?? 0
  }
}
