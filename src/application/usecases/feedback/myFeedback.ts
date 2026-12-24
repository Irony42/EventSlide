import { DomainError } from '../../../domain/shared/errors'
import type { UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import {
  newFeedback,
  parseFeedback,
  withPublicationWithdrawn,
  type FeedbackSubmissionInput,
  type HostFeedback,
} from '../../../domain/feedback/hostFeedback'
import type { AskChoice } from '../../../domain/feedback/feedbackAsk'
import type { Clock } from '../../ports/clock'
import type { HostFeedbackRepository } from '../../ports/hostFeedbackRepository'
import type { IdGenerator } from '../../ports/idGenerator'
import { currentAsk, type CurrentAskReader } from './currentAsk'
import type { FeedbackErasure } from './feedbackErasure'
import type { FeedbackOperatorNotice } from './feedbackOperatorNotice'

/**
 * What a host does with the opinion the box asks of them (spec 43, ADR 0025), for **the signed-in account only**:
 * nothing here takes an account id from a request, and the evening asked about is the one the domain chooses for the
 * account (the most recent finished one of the clients it owns), never one the caller names.
 */

export interface AskedEveningView {
  readonly eventSlug: string
  readonly eventName: string
  readonly photoCount: number
  readonly startsAt: Date | null
  /** The zone the evening's day is read in (spec 54). */
  readonly timeZone: string | null
}

export interface MyFeedbackState {
  readonly enabled: boolean
  readonly site: string | null
  readonly ask: AskedEveningView | null
  readonly feedback: HostFeedback | null
}

const DISABLED: MyFeedbackState = { enabled: false, site: null, ask: null, feedback: null }

export interface GetMyFeedbackDeps {
  readonly feedback: CurrentAskReader
  /** `HOST_FEEDBACK=on`. */
  readonly enabled: boolean
  /** `HOST_FEEDBACK_SITE`. */
  readonly site: string | null
  readonly clock: Clock
}

export type GetMyFeedback = (input: { readonly userId: UserId }) => Promise<MyFeedbackState>

export const makeGetMyFeedback =
  ({ feedback, enabled, site, clock }: GetMyFeedbackDeps): GetMyFeedback =>
  async ({ userId }) => {
    // Off, nothing is asked, but a feedback already given is still its author's to see, take back and delete.
    if (!enabled) return { ...DISABLED, feedback: await feedback.findByUser(userId) }
    const asked = await currentAsk(feedback, userId, clock.now())
    return {
      enabled: true,
      site,
      ask:
        asked === null
          ? null
          : {
              eventSlug: asked.candidate.eventSlug,
              eventName: asked.candidate.eventName,
              photoCount: asked.candidate.guestPhotoCount,
              startsAt: asked.candidate.startsAt,
              timeZone: asked.candidate.timeZone,
            },
      feedback: await feedback.findByUser(userId),
    }
  }

/* ------------------------------------------------------------------------------------------------ */

export interface SubmitFeedbackInput extends FeedbackSubmissionInput {
  readonly userId: UserId
  readonly eventSlug: string
}

export interface SubmitFeedbackDeps {
  readonly feedback: Pick<
    HostFeedbackRepository,
    'listCandidates' | 'findByUser' | 'decisionOf' | 'insert'
  >
  readonly ids: Pick<IdGenerator, 'hostFeedbackId'>
  readonly notice: Pick<FeedbackOperatorNotice, 'received'>
  readonly clock: Clock
}

export type SubmitFeedback = (
  input: SubmitFeedbackInput,
) => Promise<Result<HostFeedback, DomainError>>

/**
 * Gives the feedback. In this order: `409 feedback.alreadyGiven` (one per account, whatever the evening),
 * `404 feedback.notAsked` when the evening is not the one the account is asked about now, then the validation
 * (`400 feedback.*`). The operator is told once it is stored.
 */
export const makeSubmitFeedback =
  ({ feedback: repository, ids, notice, clock }: SubmitFeedbackDeps): SubmitFeedback =>
  async ({ userId, eventSlug, ...submission }) => {
    if ((await repository.findByUser(userId)) !== null) {
      return err(DomainError.conflict('feedback.alreadyGiven'))
    }
    const now = clock.now()
    const asked = await currentAsk(repository, userId, now)
    if (asked === null || asked.candidate.eventSlug !== eventSlug) {
      return err(DomainError.notFound('feedback.notAsked'))
    }
    const valid = parseFeedback(submission)
    if (!valid.ok) return valid

    const made = newFeedback({
      id: ids.hostFeedbackId(),
      userId,
      clientId: asked.candidate.clientId,
      eventId: asked.candidate.eventId,
      eventPhotoCount: asked.candidate.guestPhotoCount,
      feedback: valid.value,
      now,
    })
    // The unique index decides when two submissions race.
    if (!(await repository.insert(made))) return err(DomainError.conflict('feedback.alreadyGiven'))
    await notice.received(made)
    return ok(made)
  }

/* ------------------------------------------------------------------------------------------------ */

export interface DecideFeedbackAskDeps {
  readonly feedback: Pick<
    HostFeedbackRepository,
    'listCandidates' | 'findByUser' | 'decisionOf' | 'saveDecision'
  >
  readonly clock: Clock
}

export type DecideFeedbackAsk = (input: {
  readonly userId: UserId
  readonly eventSlug: string
  readonly choice: AskChoice
}) => Promise<Result<void, DomainError>>

/** "Later" or "never", about the evening the account is asked about now (`404 feedback.notAsked` for another). */
export const makeDecideFeedbackAsk =
  ({ feedback: repository, clock }: DecideFeedbackAskDeps): DecideFeedbackAsk =>
  async ({ userId, eventSlug, choice }) => {
    const now = clock.now()
    const asked = await currentAsk(repository, userId, now)
    if (asked === null || asked.candidate.eventSlug !== eventSlug) {
      return err(DomainError.notFound('feedback.notAsked'))
    }
    await repository.saveDecision(userId, { choice, eventId: asked.eventId, decidedAt: now })
    return ok(undefined)
  }

/* ------------------------------------------------------------------------------------------------ */

export interface WithdrawFeedbackPublicationDeps {
  readonly feedback: Pick<HostFeedbackRepository, 'findByUser' | 'update'>
  readonly notice: Pick<FeedbackOperatorNotice, 'withdrawn'>
  readonly clock: Clock
}

export type WithdrawFeedbackPublication = (input: {
  readonly userId: UserId
}) => Promise<Result<HostFeedback, DomainError>>

/**
 * "Stop publishing": the author keeps their feedback and takes back the leave to publish it. A feedback the operator may
 * already have put on the site (`mayBeOnSite`) becomes a trace to remove from it, and the operator is told. `404 feedback.notFound` without a feedback.
 */
export const makeWithdrawFeedbackPublication =
  ({
    feedback: repository,
    notice,
    clock,
  }: WithdrawFeedbackPublicationDeps): WithdrawFeedbackPublication =>
  async ({ userId }) => {
    const held = await repository.findByUser(userId)
    if (held === null) return err(DomainError.notFound('feedback.notFound'))
    const out = withPublicationWithdrawn(held, clock.now())
    if (out.feedback !== held) await repository.update(out.feedback)
    if (out.tellOperator) await notice.withdrawn(held.id)
    return ok(out.feedback)
  }

/* ------------------------------------------------------------------------------------------------ */

export type DeleteMyFeedback = (input: {
  readonly userId: UserId
}) => Promise<Result<void, DomainError>>

/**
 * The author deletes their feedback. The account is not asked again afterwards: the deleted row was what said it had
 * answered, so a "never" about the same evening is written in its place (spec 43, section 2.2).
 */
export const makeDeleteMyFeedback =
  ({
    feedback: repository,
    erasure,
    clock,
  }: {
    readonly feedback: Pick<HostFeedbackRepository, 'findByUser' | 'saveDecision'>
    readonly erasure: Pick<FeedbackErasure, 'erase'>
    readonly clock: Clock
  }): DeleteMyFeedback =>
  async ({ userId }) => {
    const held = await repository.findByUser(userId)
    if (held === null) return err(DomainError.notFound('feedback.notFound'))
    await erasure.erase(held)
    await repository.saveDecision(userId, {
      choice: 'never',
      eventId: held.eventId,
      decidedAt: clock.now(),
    })
    return ok(undefined)
  }
