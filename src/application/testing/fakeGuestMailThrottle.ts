import type { GuestMailThrottle } from '../ports/guestMailThrottle'

/** In-memory `GuestMailThrottle`: one conditional increment, like the adapter's upsert. */
export class FakeGuestMailThrottle implements GuestMailThrottle {
  private readonly counts = new Map<string, number>()

  async take(scope: string, kind: string, day: string, max: number): Promise<boolean> {
    if (!(max >= 1)) return false
    const id = JSON.stringify([scope, kind, day])
    const used = this.counts.get(id) ?? 0
    if (used + 1 > max) return false
    this.counts.set(id, used + 1)
    return true
  }

  async release(scope: string, kind: string, day: string): Promise<void> {
    const id = JSON.stringify([scope, kind, day])
    const used = this.counts.get(id) ?? 0
    if (used > 0) this.counts.set(id, used - 1)
  }

  async used(scope: string, kind: string, day: string): Promise<number> {
    return this.counts.get(JSON.stringify([scope, kind, day])) ?? 0
  }

  async deleteBefore(day: string): Promise<number> {
    let erased = 0
    for (const id of [...this.counts.keys()]) {
      if ((JSON.parse(id) as string[])[2]! < day) {
        this.counts.delete(id)
        erased += 1
      }
    }
    return erased
  }
}
