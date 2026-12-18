import type { MailBudget, MailTakeOptions } from '../../application/ports/mailBudget'
import type { Db } from './connection'

/**
 * `mail_daily_counts` (migration 042): a UTC day and the number of mails the box sent on it.
 *
 * `take` is **one conditional statement**, so two callers racing for the last places cannot both have
 * them: the upsert's `DO UPDATE … WHERE` leaves the row alone when the new total would pass the ceiling,
 * and `changes` says which happened. A request larger than the ceiling by itself is refused before the
 * statement, because the first insert of a day has no row to compare with.
 */
export class SqliteMailBudget implements MailBudget {
  /**
   * `maxPerDay` is `MAIL_FOLLOWUP_MAX_PER_DAY`, or `null` for no ceiling; `guestMaxPerDay` is
   * `GUEST_MAIL_MAX_PER_DAY` (spec 45), the second ceiling a mail to a guest must also fit under.
   */
  constructor(
    private readonly db: Db,
    private readonly maxPerDay: number | null,
    private readonly guestMaxPerDay: number | null = null,
  ) {}

  async take(day: string, n: number, options: MailTakeOptions = {}): Promise<boolean> {
    // Nothing to take is not a success: no row is written for it.
    if (!(n >= 1)) return false
    const guest = options.guest === true
    // A ceiling of null is a ceiling no count reaches: one statement serves both cases.
    const ceiling = this.maxPerDay ?? Number.MAX_SAFE_INTEGER
    const guestCeiling = guest
      ? (this.guestMaxPerDay ?? Number.MAX_SAFE_INTEGER)
      : Number.MAX_SAFE_INTEGER
    if (n > ceiling || n > guestCeiling) return false
    const result = this.db
      .prepare(
        `INSERT INTO mail_daily_counts (day, count, guest_count) VALUES (?, ?, ?)
         ON CONFLICT (day) DO UPDATE SET count = count + excluded.count,
                                         guest_count = guest_count + excluded.guest_count
                                   WHERE count + excluded.count <= ?
                                     AND guest_count + excluded.guest_count <= ?`,
      )
      .run(day, n, guest ? n : 0, ceiling, guestCeiling)
    return result.changes === 1
  }

  async usedByGuests(day: string): Promise<number> {
    const row = this.db
      .prepare(`SELECT guest_count FROM mail_daily_counts WHERE day = ?`)
      .get(day) as { guest_count: number } | undefined
    return row?.guest_count ?? 0
  }

  async count(day: string, n: number): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO mail_daily_counts (day, count) VALUES (?, ?)
         ON CONFLICT (day) DO UPDATE SET count = count + excluded.count`,
      )
      .run(day, n)
  }

  async used(day: string): Promise<number> {
    const row = this.db.prepare(`SELECT count FROM mail_daily_counts WHERE day = ?`).get(day) as
      { count: number } | undefined
    return row?.count ?? 0
  }

  async deleteBefore(day: string): Promise<number> {
    return this.db.prepare(`DELETE FROM mail_daily_counts WHERE day < ?`).run(day).changes
  }
}
