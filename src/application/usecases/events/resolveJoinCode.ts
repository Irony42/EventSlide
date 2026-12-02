import { DomainError } from '../../../domain/shared/errors'
import { JoinCode } from '../../../domain/shared/joinCode'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { SecretTokens } from '../../ports/secretTokens'
import { checkTestToken, TEST_TOKEN_INVALID } from '../preparation/testAccess'

/**
 * What `/join/:code` answers to a phone that has not joined yet.
 *
 * Everything a guest needs to decide "yes, this is the wedding I am at" and to reach
 * the upload page — and nothing else. No owner, no quota, no counts, no id: this is the
 * one lookup an attacker can enumerate, so every field here is a field they get too.
 */
export interface JoinTarget {
  /** Where the guest goes next. Only ever an event that is open to them. */
  readonly slug: string
  readonly name: string
  /**
   * True whenever this resolves at all. Stated rather than implied, so the join page
   * shows its form because the server said the doors are open, not because no error
   * came back.
   */
  readonly acceptsGuests: boolean
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
}

export interface ResolveJoinCodeInput {
  readonly code: string
  /** The rehearsal's key (spec 38): with it a draft or a live event names itself, to its own helper. */
  readonly testToken?: string
}

export interface ResolveJoinCodeDeps {
  readonly events: EventRepository
  /** What the rehearsal's key needs (spec 38). Absent: a key is refused as an expired link. */
  readonly rehearsal?: {
    readonly preparation: Pick<PreparationRepository, 'findTestSession'>
    readonly secretTokens: Pick<SecretTokens, 'verify'>
    readonly clock: Clock
  }
}

export type ResolveJoinCode = (
  input: ResolveJoinCodeInput,
) => Promise<Result<JoinTarget, DomainError>>

export const makeResolveJoinCode =
  ({ events, rehearsal }: ResolveJoinCodeDeps): ResolveJoinCode =>
  async ({ code, testToken }) => {
    // Normalising is the value object's job, and it is what lets a guest reading a
    // printed card in a dark room type an `O` for a zero and still get in.
    const parsed = JoinCode.create(code)
    if (!parsed.ok) return parsed

    const event = await events.findByJoinCode(parsed.value)

    if (testToken !== undefined) {
      // The rehearsal's link (spec 38): a draft or a live event, reachable, and a key that is the event's
      // own and still open. A code that names nothing is the usual 404; a bad key is a `410`.
      if (event === null || !event.acceptsTestGuest()) {
        return err(DomainError.notFound('event.notFound'))
      }
      // A draft that refuses the key answers as an unknown code does (so no key can tell a draft from nothing);
      // a live event is public anyway and may say the link is gone.
      const refused = (): Result<never, DomainError> =>
        event.status === 'draft'
          ? err(DomainError.notFound('event.notFound'))
          : err(DomainError.gone(TEST_TOKEN_INVALID))
      if (rehearsal === undefined) return refused()
      const checked = await checkTestToken(rehearsal, event.id, testToken)
      if (!checked.ok) return refused()
      return ok({
        slug: event.slug.value,
        name: event.name.value,
        acceptsGuests: true,
        allowCaptions: false,
        allowReactions: false,
      })
    }
    // One answer for "no such code" and for "that event is not open to guests". A
    // distinguishable "not started yet" would confirm which codes exist, which is
    // exactly the oracle a printed six-character credential cannot afford.
    if (event === null || !event.acceptsGuests()) {
      return err(DomainError.notFound('event.notFound'))
    }

    return ok({
      slug: event.slug.value,
      name: event.name.value,
      acceptsGuests: event.acceptsGuests(),
      allowCaptions: event.settings.allowCaptions,
      allowReactions: event.settings.allowReactions,
    })
  }
