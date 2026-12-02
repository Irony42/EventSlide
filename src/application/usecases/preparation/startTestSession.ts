import { testSessionExpiry } from '../../../domain/preparation/testSession'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import type { JoinCode } from '../../../domain/shared/joinCode'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { SecretTokens } from '../../ports/secretTokens'
import type { MembershipRepository } from '../../ports/userRepository'
import type { EraseTestSession } from './eraseTestSession'
import { openPreparation } from './preparationAccess'

/**
 * "Tester mon événement": the host starts a rehearsal (spec 38, section 3.5).
 *
 * The old session is erased first (a new session starts from nothing), then a token is minted,
 * **only its digest is kept**, and it lives twenty minutes. The token itself is answered once, in
 * this response, so the page can draw its QR code and its link: nothing can read it again.
 *
 * Allowed in a draft and in a live event (`409 preparation.testNotAllowed` otherwise): the same
 * door the rehearsal's guest uses, and it does not get round a suspended client (the write is
 * refused as every host write is) or an event the operator took down (a `404`).
 */
export interface StartTestSessionInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface StartedTestSession {
  /** Shown once: the link of the rehearsal is `/join/<joinCode>?test=<token>`. */
  readonly token: string
  readonly joinCode: JoinCode
  readonly expiresAt: Date
}

export interface StartTestSessionDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly preparation: Pick<PreparationRepository, 'startTestSession'>
  readonly secretTokens: Pick<SecretTokens, 'mint'>
  readonly erase: EraseTestSession
  readonly bus: EventBus
  readonly clock: Clock
}

export type StartTestSession = (
  input: StartTestSessionInput,
) => Promise<Result<StartedTestSession, DomainError>>

export const makeStartTestSession =
  ({
    events,
    memberships,
    preparation,
    secretTokens,
    erase,
    bus,
    clock,
  }: StartTestSessionDeps): StartTestSession =>
  async ({ eventId, actorId }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    const event = opened.value
    if (!event.acceptsTestUpload()) {
      return err(DomainError.conflict('preparation.testNotAllowed', { status: event.status }))
    }

    await erase(eventId)

    const minted = secretTokens.mint()
    const expiresAt = testSessionExpiry(clock.now())
    await preparation.startTestSession(eventId, minted.digest, expiresAt)
    bus.publish({ type: 'preparation.testChanged', eventId })

    return ok({ token: minted.token, joinCode: event.joinCode, expiresAt })
  }
