import { isTestSessionOpen } from '../../../domain/preparation/testSession'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { PreparationRepository, TestSessionRecord } from '../../ports/preparationRepository'
import type { SecretTokens } from '../../ports/secretTokens'

/**
 * The rehearsal's key, checked (spec 38, section 4.1).
 *
 * A token is valid for **the event that issued it**, while its session is open, and it is compared with
 * the stored digest in constant time. It grants an arrival and one photograph, and nothing to read.
 * Every reason to refuse is the same `410 preparation.testTokenInvalid` ("Ce lien de test a expiré.
 * Recommencez depuis la page de votre évènement."): the link is the host's own and carries a secret
 * only they could give, so nothing is enumerated by saying it is gone.
 */
export const TEST_TOKEN_INVALID = 'preparation.testTokenInvalid'

/** More than any token this box mints: a longer value is refused before it is hashed. */
const MAX_TOKEN_LENGTH = 128

export interface TestAccessDeps {
  readonly preparation: Pick<PreparationRepository, 'findTestSession'>
  readonly secretTokens: Pick<SecretTokens, 'verify'>
  readonly clock: Clock
}

export const checkTestToken = async (
  { preparation, secretTokens, clock }: TestAccessDeps,
  eventId: EventId,
  token: unknown,
): Promise<Result<TestSessionRecord, DomainError>> => {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return err(DomainError.gone(TEST_TOKEN_INVALID))
  }
  const session = await preparation.findTestSession(eventId)
  if (session === null || !isTestSessionOpen(session, clock.now())) {
    return err(DomainError.gone(TEST_TOKEN_INVALID))
  }
  return secretTokens.verify(token, session.tokenHash)
    ? ok(session)
    : err(DomainError.gone(TEST_TOKEN_INVALID))
}
