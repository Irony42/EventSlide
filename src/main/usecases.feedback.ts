import { makeDeleteMyFeedback } from '../application/usecases/feedback/myFeedback'
import {
  makeDecideFeedbackAsk,
  makeGetMyFeedback,
  makeSubmitFeedback,
  makeWithdrawFeedbackPublication,
} from '../application/usecases/feedback/myFeedback'
import {
  makeDeleteSiteFeedback,
  makeListSiteFeedback,
  makeSetSiteFeedbackStatus,
} from '../application/usecases/feedback/siteFeedback'
import { makeSweepFeedbackAsks } from '../application/usecases/feedback/sweepFeedbackAsks'
import type { Adapters, UseCasePolicy } from './usecases'
import type { SharedHooks } from './usecases.shared'

/**
 * The hosts' feedback slice of the use-case bag (spec 43, ADR 0025): composition only, built by `buildUseCases`.
 * Built whatever `HOST_FEEDBACK` says: the routes answer 404 and the sweep sends nothing while it is off.
 */
export const feedbackUseCases = (
  adapters: Adapters,
  policy: UseCasePolicy,
  { feedbackNotice, feedbackErasure }: SharedHooks,
) => ({
  getMyFeedback: makeGetMyFeedback({
    feedback: adapters.hostFeedback,
    enabled: policy.hostFeedback.enabled,
    site: policy.hostFeedback.site,
    clock: adapters.clock,
  }),
  submitFeedback: makeSubmitFeedback({
    feedback: adapters.hostFeedback,
    ids: adapters.ids,
    notice: feedbackNotice,
    clock: adapters.clock,
  }),
  decideFeedbackAsk: makeDecideFeedbackAsk({
    feedback: adapters.hostFeedback,
    clock: adapters.clock,
  }),
  withdrawFeedbackPublication: makeWithdrawFeedbackPublication({
    feedback: adapters.hostFeedback,
    notice: feedbackNotice,
    clock: adapters.clock,
  }),
  deleteMyFeedback: makeDeleteMyFeedback({
    feedback: adapters.hostFeedback,
    erasure: feedbackErasure,
    clock: adapters.clock,
  }),
  listSiteFeedback: makeListSiteFeedback({ feedback: adapters.hostFeedback }),
  setSiteFeedbackStatus: makeSetSiteFeedbackStatus({
    feedback: adapters.hostFeedback,
    audit: adapters.audit,
    clock: adapters.clock,
  }),
  deleteSiteFeedback: makeDeleteSiteFeedback({
    feedback: adapters.hostFeedback,
    clock: adapters.clock,
  }),
  /** The one mail that asks a host for their opinion (no route: the retention sweep calls it). */
  sweepFeedbackAsks: makeSweepFeedbackAsks({
    feedback: adapters.hostFeedback,
    users: adapters.users,
    preferences: adapters.mailPreferences,
    clients: adapters.clients,
    invites: adapters.guestInvites,
    notices: adapters.eventMailNotices,
    budget: adapters.mailBudget,
    mailer: adapters.mailer,
    clock: adapters.clock,
    logger: adapters.logger,
    publicUrl: policy.publicUrl,
    hostMailNotices: policy.hostMailNotices,
    enabled: policy.hostFeedback.enabled,
  }),
})
