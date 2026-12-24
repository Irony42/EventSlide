import type { AskDecision } from '../../domain/feedback/feedbackAsk'
import type { HostFeedback } from '../../domain/feedback/hostFeedback'
import type { EventStatus } from '../../domain/events/eventStatus'
import type { ClientId, EventId, UserId } from '../../domain/shared/ids'

/**
 * An evening an owner may be asked about (spec 43): the facts the finished-evening rule reads, with the account they
 * are read for. The repository answers only for **active owners of a client** (`client_members.role = 'owner'`,
 * account not disabled) and for evenings of a client that is neither suspended nor being closed, the evening not taken
 * down; whether the evening is finished is the domain's (`finishedAt`). The rehearsal's photographs are not counted.
 */
export interface FeedbackCandidate {
  readonly userId: UserId
  readonly clientId: ClientId
  readonly eventId: EventId
  readonly eventSlug: string
  readonly eventName: string
  readonly startsAt: Date | null
  /** The zone the day of `startsAt` is read in (spec 54). */
  readonly timeZone: string | null
  readonly status: EventStatus
  readonly openedAt: Date | null
  readonly closedAt: Date | null
  /** The photographs and clips sent by guests, the rehearsal's excluded. */
  readonly guestPhotoCount: number
  readonly lastPhotoAt: Date | null
}

/**
 * A row of the operator's page: the feedback, and the name of its client while it still exists. Not the evening's name:
 * the console shows shapes and sizes, never what a client made (spec 10, section 9).
 */
export interface OperatorFeedbackRow {
  readonly feedback: HostFeedback
  readonly clientName: string | null
}

/**
 * The hosts' feedback and the answers to the ask (spec 43, migration 049).
 *
 * `insert` answers `false` when the account already holds a live feedback (one per account: the unique index decides,
 * so two racing submissions write one). The feedback survives the purge of its evening and the erasure of its client:
 * nothing here cascades from either.
 */
export interface HostFeedbackRepository {
  insert(feedback: HostFeedback): Promise<boolean>
  update(feedback: HostFeedback): Promise<void>
  delete(id: string): Promise<void>
  findById(id: string): Promise<HostFeedback | null>
  /** The live feedback of an account, or `null`. */
  findByUser(userId: UserId): Promise<HostFeedback | null>
  /** Every feedback an account holds (what an account's deletion applies the withdrawal rule to). */
  listByUser(userId: UserId): Promise<readonly HostFeedback[]>
  /** Every feedback written about a client, traces included. */
  listByClient(clientId: ClientId): Promise<readonly HostFeedback[]>
  /** The name of the client a feedback is about, `null` once it is gone. */
  namesOf(feedback: HostFeedback): Promise<Pick<OperatorFeedbackRow, 'clientName'>>
  /** At most `limit` rows, the traces to remove first, then the newest first. */
  listForOperator(limit: number): Promise<readonly OperatorFeedbackRow[]>

  decisionOf(userId: UserId): Promise<AskDecision | null>
  /** Records or replaces the account's answer to the ask. */
  saveDecision(userId: UserId, decision: AskDecision): Promise<void>

  /** Whether the box already wrote to this account about it. */
  wasMailed(userId: UserId): Promise<boolean>
  /** Notes it, once: `false` when it was already noted. */
  markMailed(userId: UserId, at: Date): Promise<boolean>

  /**
   * The evenings of the owners that may be finished and still offered: those that were opened, received at least one
   * guest photograph or ended no earlier than `notBefore` (a loose bound, the domain judges). One account, or every one.
   */
  listCandidates(filter: {
    readonly userId?: UserId
    readonly notBefore: Date
  }): Promise<readonly FeedbackCandidate[]>
}
