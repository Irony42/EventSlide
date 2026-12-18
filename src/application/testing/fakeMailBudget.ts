import type { MailBudget, MailTakeOptions } from '../ports/mailBudget'

/**
 * In-memory `MailBudget`. `maxPerDay` is `MAIL_FOLLOWUP_MAX_PER_DAY` (`null` for no ceiling): `take` is
 * all or nothing, like the adapter's conditional update.
 */
export class FakeMailBudget implements MailBudget {
  private readonly days = new Map<string, number>()
  private readonly guestDays = new Map<string, number>()

  /** `guestMaxPerDay` is `GUEST_MAIL_MAX_PER_DAY` (spec 45), `null` for none. */
  constructor(
    private readonly maxPerDay: number | null = null,
    private readonly guestMaxPerDay: number | null = null,
  ) {}

  async take(day: string, n: number, options: MailTakeOptions = {}): Promise<boolean> {
    if (!(n >= 1)) return false
    const used = this.days.get(day) ?? 0
    if (this.maxPerDay !== null && used + n > this.maxPerDay) return false
    if (options.guest === true) {
      const guests = this.guestDays.get(day) ?? 0
      if (this.guestMaxPerDay !== null && guests + n > this.guestMaxPerDay) return false
      this.guestDays.set(day, guests + n)
    }
    this.days.set(day, used + n)
    return true
  }

  async usedByGuests(day: string): Promise<number> {
    return this.guestDays.get(day) ?? 0
  }

  async count(day: string, n: number): Promise<void> {
    this.days.set(day, (this.days.get(day) ?? 0) + n)
  }

  async used(day: string): Promise<number> {
    return this.days.get(day) ?? 0
  }

  async deleteBefore(day: string): Promise<number> {
    for (const known of [...this.guestDays.keys()]) if (known < day) this.guestDays.delete(known)
    let erased = 0
    for (const known of [...this.days.keys()]) {
      if (known < day) {
        this.days.delete(known)
        erased += 1
      }
    }
    return erased
  }
}
