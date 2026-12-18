import { MS_PER_DAY } from '../shared/time'

/**
 * The operator's activation funnel (docs/ROADMAP.md §10.4): where people who signed up stop.
 *
 * **Counts computed from what the database already holds, and nothing more**: no analytics tool,
 * no cookie, no new column. The funnel has two blocks because its steps count two different
 * things and a percentage across them would mean nothing:
 *
 * - **accounts** (cohort: accounts created in the period): created, then owning an event;
 * - **events** (cohort: events created in the period): created, then received a photograph from a
 *   guest, then reached {@link FINISHED_MIN_PHOTOS} of them, then had its album shared or exported.
 *
 * Every count is a subset of the one before it in its block, by construction of the reader's SQL.
 * What a count includes is the reader's contract (`ActivationFunnelReader`); the operator's own
 * accounts and their events are in none of them.
 */

export const ACTIVATION_PERIODS = ['7d', '30d', '90d', 'all'] as const
export type ActivationPeriod = (typeof ACTIVATION_PERIODS)[number]

export const DEFAULT_ACTIVATION_PERIOD: ActivationPeriod = '30d'

const PERIOD_DAYS: Readonly<Record<ActivationPeriod, number | null>> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
}

/** The instant the period starts at, `now` being its end; `null` for all time. */
export const activationSince = (period: ActivationPeriod, now: Date): Date | null => {
  const days = PERIOD_DAYS[period]
  return days === null ? null : new Date(now.getTime() - days * MS_PER_DAY)
}

export interface ActivationAccountCounts {
  /** Accounts that own a client (`client_members.role = 'owner'`) and were created in the period. */
  readonly created: number
  /** Of those, the ones that own at least one event, whenever it was created. */
  readonly withEvent: number
}

export interface ActivationEventCounts {
  /** Events created in the period. */
  readonly created: number
  /** Of those, the ones a guest sent at least one photograph or clip to (rehearsal and takedowns excluded). */
  readonly withGuestPhoto: number
  /** Of those, the ones with at least the finished-evening threshold of them. */
  readonly finished: number
  /** Of those, the ones whose album has a shared link or a sealed archive. */
  readonly shared: number
}

export interface ActivationCounts {
  readonly accounts: ActivationAccountCounts
  readonly events: ActivationEventCounts
}
