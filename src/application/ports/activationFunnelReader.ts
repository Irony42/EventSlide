import type { ActivationCounts } from '../../domain/site/activationFunnel'

export interface ActivationQuery {
  /** Start of the period, inclusive, applied to the creation instant of the account or the event. `null`: all time. */
  readonly since: Date | null
  /** How many guest photographs make an evening "finished" (`FINISHED_MIN_PHOTOS`). */
  readonly finishedMinPhotos: number
}

/**
 * The operator's activation counts, **aggregate only**: numbers, never a row, an id, a name or an
 * address, so there is nothing in an answer an operator could trace to a client.
 *
 * Properties every implementation has:
 * - the operator's own accounts (`users.site_role = 'operator'`) and the events they own are in
 *   no count;
 * - within a block each count is a subset of the previous one;
 * - a photograph of the rehearsal (`is_test`) or one the operator took down is not a photograph;
 *   only a guest's counts (a host's own upload is not "received");
 * - read only, and it reads nothing it did not have: no table is added for it.
 */
export interface ActivationFunnelReader {
  read(query: ActivationQuery): Promise<ActivationCounts>
}
