import { ok, type Result } from '../../../domain/shared/result'
import type { DomainError } from '../../../domain/shared/errors'
import {
  SITE_SIGNUP_PAGES_LISTED,
  type SiteSignupPageCount,
} from '../../../domain/signups/siteSignupPage'
import type { Clock } from '../../ports/clock'
import type { SignupRepository } from '../../ports/signupRepository'

export interface GetSiteSignupPagesDeps {
  readonly signups: Pick<SignupRepository, 'sitePageCounts'>
  readonly clock: Clock
}

export type GetSiteSignupPages = () => Promise<Result<readonly SiteSignupPageCount[], DomainError>>

/**
 * Which pages of the showcase site the signups start from (`GET /api/site/signups/pages`): the pages that brought at
 * least one request, busiest over the last 30 days first, at most twenty lines, with the requests made and the accounts
 * opened over the last 30 days and since the start. **Numbers only**, from anonymous counters kept apart from the
 * requests, like the origins.
 */
export const makeGetSiteSignupPages =
  ({ signups, clock }: GetSiteSignupPagesDeps): GetSiteSignupPages =>
  async () =>
    ok(await signups.sitePageCounts(clock.now(), SITE_SIGNUP_PAGES_LISTED))
