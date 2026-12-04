import { AuditEntry } from '../../../domain/audit/auditEntry'
import {
  dismissTrace,
  withOperatorStatus,
  type OperatorStatus,
} from '../../../domain/feedback/hostFeedback'
import { DomainError } from '../../../domain/shared/errors'
import type { UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type {
  HostFeedbackRepository,
  OperatorFeedbackRow,
} from '../../ports/hostFeedbackRepository'

/**
 * The operator's side of the hosts' feedback (spec 43, section 4.2), behind the operator's gate (`/api/site`): reading
 * them, deciding what becomes of each, and clearing the traces of the published ones their authors took back.
 */

/** The most rows the operator's page carries. */
export const SITE_FEEDBACK_LIMIT = 200

export type ListSiteFeedback = () => Promise<readonly OperatorFeedbackRow[]>

export const makeListSiteFeedback =
  ({
    feedback,
  }: {
    readonly feedback: Pick<HostFeedbackRepository, 'listForOperator'>
  }): ListSiteFeedback =>
  () =>
    feedback.listForOperator(SITE_FEEDBACK_LIMIT)

/* ------------------------------------------------------------------------------------------------ */

export interface SetSiteFeedbackStatusInput {
  readonly id: string
  readonly status: OperatorStatus
  readonly operatorId: UserId
}

export interface SetSiteFeedbackStatusDeps {
  readonly feedback: Pick<HostFeedbackRepository, 'findById' | 'update' | 'namesOf'>
  readonly audit: AuditRecorder
  readonly clock: Clock
}

export type SetSiteFeedbackStatus = (
  input: SetSiteFeedbackStatusInput,
) => Promise<Result<OperatorFeedbackRow, DomainError>>

/**
 * `404 feedback.notFound`; `409 feedback.notPublishable` for a feedback whose author did not agree to a publication;
 * `409 feedback.withdrawn` for a trace. One audit line, written before the change: which of the three states, never the
 * text or the author.
 */
export const makeSetSiteFeedbackStatus =
  ({ feedback: repository, audit, clock }: SetSiteFeedbackStatusDeps): SetSiteFeedbackStatus =>
  async ({ id, status, operatorId }) => {
    const held = await repository.findById(id)
    if (held === null) return err(DomainError.notFound('feedback.notFound'))
    const now = clock.now()
    const changed = withOperatorStatus(held, status, now)
    if (!changed.ok) return changed

    const entry = AuditEntry.create({
      at: now,
      actor: { kind: 'operator', userId: operatorId },
      action: 'account.feedbackStatusSet',
      subject: { type: 'account', id: operatorId },
      clientId: null,
      details: { published: status === 'published', setAside: status === 'set_aside' },
    })
    if (!entry.ok) return entry
    await audit.record(entry.value)
    await repository.update(changed.value)
    return ok({ feedback: changed.value, ...(await repository.namesOf(changed.value)) })
  }

/* ------------------------------------------------------------------------------------------------ */

export interface DeleteSiteFeedbackDeps {
  readonly feedback: Pick<HostFeedbackRepository, 'findById' | 'update' | 'delete'>
  readonly clock: Clock
}

export type DeleteSiteFeedback = (input: {
  readonly id: string
}) => Promise<Result<void, DomainError>>

/**
 * Clears a trace the operator has taken off the site: `404 feedback.notFound`, `409 feedback.notWithdrawn` for anything
 * else. A trace nobody holds is deleted; a withdrawn feedback its author still holds is only set aside, so the author's
 * own copy stays theirs.
 */
export const makeDeleteSiteFeedback =
  ({ feedback: repository, clock }: DeleteSiteFeedbackDeps): DeleteSiteFeedback =>
  async ({ id }) => {
    const held = await repository.findById(id)
    if (held === null) return err(DomainError.notFound('feedback.notFound'))
    const dismissed = dismissTrace(held, clock.now())
    if (!dismissed.ok) return dismissed
    if (dismissed.value.kind === 'delete') await repository.delete(id)
    else await repository.update(dismissed.value.feedback)
    return ok(undefined)
  }
