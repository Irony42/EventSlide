import type { GuestMailThrottle } from '../../application/ports/guestMailThrottle'
import type { Db } from './connection'

/**
 * `guest_mail_throttle` (migration 052): a scope, a kind, a UTC day and a count. **No address**: the scope of an
 * address is its digest. The counters depend on no reply.
 *
 * `take` is **one conditional statement**, like `SqliteMailBudget.take`: the upsert's `DO UPDATE … WHERE` leaves
 * the row alone when the new total would pass `max`, and `changes` says which happened.
 */
export class SqliteGuestMailThrottle implements GuestMailThrottle {
  constructor(private readonly db: Db) {}

  async take(scope: string, kind: string, day: string, max: number): Promise<boolean> {
    if (!(max >= 1)) return false
    const result = this.db
      .prepare(
        `INSERT INTO guest_mail_throttle (scope, kind, day, count) VALUES (?, ?, ?, 1)
         ON CONFLICT (scope, kind, day) DO UPDATE SET count = count + 1 WHERE count + 1 <= ?`,
      )
      .run(scope, kind, day, max)
    return result.changes === 1
  }

  async release(scope: string, kind: string, day: string): Promise<void> {
    this.db
      .prepare(
        `UPDATE guest_mail_throttle SET count = count - 1 WHERE scope = ? AND kind = ? AND day = ? AND count > 0`,
      )
      .run(scope, kind, day)
  }

  async used(scope: string, kind: string, day: string): Promise<number> {
    const row = this.db
      .prepare<[string, string, string], { readonly count: number }>(
        `SELECT count FROM guest_mail_throttle WHERE scope = ? AND kind = ? AND day = ?`,
      )
      .get(scope, kind, day)
    return row?.count ?? 0
  }

  async deleteBefore(day: string): Promise<number> {
    return this.db.prepare(`DELETE FROM guest_mail_throttle WHERE day < ?`).run(day).changes
  }
}
