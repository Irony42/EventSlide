/**
 * The counts of the server monitor that only the database knows (spec 44, sections 3.3 and 3.4):
 * the clip queue, the evenings in progress, the push subscriptions and the Telegram groups.
 *
 * **Counts only**: no row, no id, no name, no title of a group. The operator's own accounts' events
 * are left out, as in every figure of the console.
 */
export interface ServerFacts {
  readonly clips: {
    /** `clip_jobs` being converted now. */
    readonly converting: number
    /** `clip_jobs` waiting for the converter. */
    readonly queued: number
    /** Mean seconds from the clip's arrival to its end, over the clips that ended in the last day. */
    readonly averageSeconds: number | null
    /** Clips that failed in the last day. */
    readonly failed24h: number
  }
  /** Events whose status is `live`. */
  readonly liveEvents: number
  readonly pushSubscriptions: number
  /** Telegram conversations bound to an evening and not unbound. */
  readonly telegramGroups: number
  /** Media of those conversations queued for more than five minutes: the sends that are late. */
  readonly telegramLate: number
}

export interface ServerFactsReader {
  read(now: Date): Promise<ServerFacts>
}
