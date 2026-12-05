import { erase, type HostFeedback } from '../../../domain/feedback/hostFeedback'
import type { ClientId, UserId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { HostFeedbackRepository } from '../../ports/hostFeedbackRepository'
import type { FeedbackOperatorNotice } from './feedbackOperatorNotice'

/**
 * Applies the withdrawal rule of a feedback (spec 43, section 5.2): one that cannot be on the site is deleted, one that
 * may be (`mayBeOnSite`: leave to publish, not set aside) leaves a trace with no author, text or signature, and the
 * operator is told.
 *
 * One door for the author's own deletion, for the deletion of the author's **account** (`deleteAccount`, and the
 * accounts `finalizeOffboardedClients` deletes) and for the **erasure of a client** (`eraseClient`): none of them
 * decides alone what stays. Run **before** the account row goes, while the rows still name it.
 */
export interface FeedbackErasure {
  /** One feedback. */
  erase(feedback: HostFeedback): Promise<void>
  /** Every feedback an account holds. */
  forUser(userId: UserId): Promise<number>
  /** Every feedback written about a client. */
  forClient(clientId: ClientId): Promise<number>
}

export interface FeedbackErasureDeps {
  readonly feedback: Pick<
    HostFeedbackRepository,
    'update' | 'delete' | 'listByUser' | 'listByClient'
  >
  readonly notice: Pick<FeedbackOperatorNotice, 'withdrawn'>
  readonly clock: Clock
}

export const makeFeedbackErasure = ({
  feedback: repository,
  notice,
  clock,
}: FeedbackErasureDeps): FeedbackErasure => {
  const eraseOne = async (feedback: HostFeedback): Promise<void> => {
    const outcome = erase(feedback, clock.now())
    if (outcome.kind === 'delete') {
      await repository.delete(feedback.id)
      return
    }
    await repository.update(outcome.feedback)
    if (outcome.tellOperator) await notice.withdrawn(feedback.id)
  }

  const eraseAll = async (rows: readonly HostFeedback[]): Promise<number> => {
    for (const row of rows) await eraseOne(row)
    return rows.length
  }

  return {
    erase: eraseOne,
    forUser: async (userId) => eraseAll(await repository.listByUser(userId)),
    // A trace already left holds no author and no text: nothing more to take from it.
    forClient: async (clientId) =>
      eraseAll((await repository.listByClient(clientId)).filter((row) => row.userId !== null)),
  }
}
