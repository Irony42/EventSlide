import { ok, type Result } from '../../../domain/shared/result'
import type { DomainError } from '../../../domain/shared/errors'
import type { SignupOriginCount } from '../../../domain/signups/signupOrigin'
import type { Clock } from '../../ports/clock'
import type { SignupRepository } from '../../ports/signupRepository'

export interface GetSignupOriginsDeps {
  readonly signups: Pick<SignupRepository, 'originCounts'>
  readonly clock: Clock
}

export type GetSignupOrigins = () => Promise<Result<readonly SignupOriginCount[], DomainError>>

/**
 * Where the signups come from (`GET /api/site/signups/origins`, the "Create your wall" line): per origin, the
 * requests made and the accounts opened over the last 30 days and since the start. Always the four buckets,
 * zeros included. **Numbers only**: the counters hold no address, no id and no event, and outlive the 60 days
 * the requests themselves are kept (they are counted on the way in, not read from the rows).
 */
export const makeGetSignupOrigins =
  ({ signups, clock }: GetSignupOriginsDeps): GetSignupOrigins =>
  async () =>
    ok(await signups.originCounts(clock.now()))
