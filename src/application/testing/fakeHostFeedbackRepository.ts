import type {
  FeedbackCandidate,
  HostFeedbackRepository,
  OperatorFeedbackRow,
} from '../ports/hostFeedbackRepository'
import type { AskDecision } from '../../domain/feedback/feedbackAsk'
import type { HostFeedback } from '../../domain/feedback/hostFeedback'
import type { ClientId, UserId } from '../../domain/shared/ids'

/**
 * `HostFeedbackRepository` in memory (spec 43). Evenings an owner may be asked about are seeded with
 * {@link FakeHostFeedbackRepository.addCandidate}, the names of clients and evenings the operator's page shows with
 * {@link FakeHostFeedbackRepository.nameClient} and {@link FakeHostFeedbackRepository.nameEvent}.
 */
export class FakeHostFeedbackRepository implements HostFeedbackRepository {
  private readonly rows = new Map<string, HostFeedback>()
  private readonly decisions = new Map<string, AskDecision>()
  private readonly mailed = new Map<string, Date>()
  private readonly candidates: FeedbackCandidate[] = []
  private readonly clientNames = new Map<string, string>()
  private readonly eventNames = new Map<string, string>()

  addCandidate(candidate: FeedbackCandidate): void {
    this.candidates.push(candidate)
  }

  nameClient(id: ClientId, name: string): void {
    this.clientNames.set(id, name)
  }

  nameEvent(id: string, name: string): void {
    this.eventNames.set(id, name)
  }

  all(): readonly HostFeedback[] {
    return [...this.rows.values()]
  }

  async insert(feedback: HostFeedback): Promise<boolean> {
    if (feedback.userId !== null && (await this.findByUser(feedback.userId)) !== null) return false
    this.rows.set(feedback.id, feedback)
    return true
  }

  async update(feedback: HostFeedback): Promise<void> {
    const held = this.rows.get(feedback.id)
    if (held === undefined) return
    // What the author and the operator may change: the rest of a row is written once.
    this.rows.set(feedback.id, {
      ...held,
      userId: feedback.userId,
      text: feedback.text,
      publish: feedback.publish,
      signatureName: feedback.signatureName,
      occasion: feedback.occasion,
      status: feedback.status,
      consentedAt: feedback.consentedAt,
      updatedAt: feedback.updatedAt,
    })
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  async findById(id: string): Promise<HostFeedback | null> {
    return this.rows.get(id) ?? null
  }

  async findByUser(userId: UserId): Promise<HostFeedback | null> {
    return [...this.rows.values()].find((row) => row.userId === userId) ?? null
  }

  async listByUser(userId: UserId): Promise<readonly HostFeedback[]> {
    return [...this.rows.values()].filter((row) => row.userId === userId)
  }

  async listByClient(clientId: ClientId): Promise<readonly HostFeedback[]> {
    return [...this.rows.values()].filter((row) => row.clientId === clientId)
  }

  async namesOf(
    feedback: HostFeedback,
  ): Promise<Pick<OperatorFeedbackRow, 'clientName' | 'eventName'>> {
    return {
      clientName: this.clientNames.get(feedback.clientId) ?? null,
      eventName: this.eventNames.get(feedback.eventId) ?? null,
    }
  }

  async listForOperator(limit: number): Promise<readonly OperatorFeedbackRow[]> {
    const rank = (row: HostFeedback): number => (row.status === 'withdrawn' ? 0 : 1)
    return [...this.rows.values()]
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          b.createdAt.getTime() - a.createdAt.getTime() ||
          (a.id < b.id ? -1 : 1),
      )
      .slice(0, limit)
      .map((feedback) => ({
        feedback,
        clientName: this.clientNames.get(feedback.clientId) ?? null,
        eventName: this.eventNames.get(feedback.eventId) ?? null,
      }))
  }

  async decisionOf(userId: UserId): Promise<AskDecision | null> {
    return this.decisions.get(userId) ?? null
  }

  async saveDecision(userId: UserId, decision: AskDecision): Promise<void> {
    this.decisions.set(userId, decision)
  }

  async wasMailed(userId: UserId): Promise<boolean> {
    return this.mailed.has(userId)
  }

  async markMailed(userId: UserId, at: Date): Promise<boolean> {
    if (this.mailed.has(userId)) return false
    this.mailed.set(userId, at)
    return true
  }

  async listCandidates(filter: {
    readonly userId?: UserId
    readonly notBefore: Date
  }): Promise<readonly FeedbackCandidate[]> {
    return this.candidates.filter(
      (candidate) =>
        (filter.userId === undefined || candidate.userId === filter.userId) &&
        Math.max(candidate.closedAt?.getTime() ?? 0, candidate.lastPhotoAt?.getTime() ?? 0) >=
          filter.notBefore.getTime(),
    )
  }
}
