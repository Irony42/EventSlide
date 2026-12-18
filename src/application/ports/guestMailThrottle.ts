/**
 * The counters that keep a public form from being used to write to strangers (spec 45, ADR 0030): per address
 * (5 receipts and 3 recovery mails a day across the whole box) and per event (200 a day).
 *
 * **They depend on no reply**: erasing a reply and giving it again resets nothing. The `scope` is built by the domain
 * (`throttleScopeOfAddress`: a SHA-256 digest of the normalised address, no address in the table, `throttleScopeOfEvent`),
 * the `kind` is a mail kind or `all`, the day is a UTC day `YYYY-MM-DD`.
 */
export interface GuestMailThrottle {
  /**
   * Takes one: `true` and the counter moved when it stays within `max`, `false` and nothing moved when it would
   * pass it. **One conditional statement**, so two callers racing for the last place cannot both have it.
   * `max < 1` takes nothing.
   */
  take(scope: string, kind: string, day: string, max: number): Promise<boolean>

  /** Gives back one place taken, when the mail it was for did not go (never below zero). */
  release(scope: string, kind: string, day: string): Promise<void>

  /** What is counted, for a test or a figure. */
  used(scope: string, kind: string, day: string): Promise<number>

  /** Erases the days before `day`: the table is kept two days. Returns how many counters went. */
  deleteBefore(day: string): Promise<number>
}
