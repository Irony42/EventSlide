import type {
  FeedbackCandidate,
  HostFeedbackRepository,
  OperatorFeedbackRow,
} from '../../application/ports/hostFeedbackRepository'
import { isAskChoice, type AskDecision } from '../../domain/feedback/feedbackAsk'
import { isFeedbackOccasion } from '../../domain/feedback/feedbackOccasion'
import type {
  FeedbackRating,
  FeedbackStatus,
  HostFeedback,
} from '../../domain/feedback/hostFeedback'
import { isClientLocale } from '../../domain/clients/clientLocale'
import { isEventStatus } from '../../domain/events/eventStatus'
import {
  asClientId,
  asEventId,
  asUserId,
  type ClientId,
  type UserId,
} from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * `host_feedback`, `host_feedback_asks` and `host_feedback_mailed` (migration 049, spec 43).
 *
 * **The candidates** are read in one statement, with the counts of the guests' photographs of each evening (a guest's
 * photograph is one with an author guest; the rehearsal's, `is_test = 1`, is not counted, nor a taken-down one):
 * active owners of a client (the client neither suspended nor being closed) joined to the client's opened evenings that
 * are not taken down. The bound is loose on purpose, the domain decides who is finished.
 */

interface FeedbackRow {
  readonly id: string
  readonly user_id: string | null
  readonly client_id: string
  readonly event_id: string
  readonly event_photo_count: number
  readonly rating: number
  readonly text: string
  readonly locale: string
  readonly publish: number
  readonly signature_name: string | null
  readonly occasion: string | null
  readonly status: string
  readonly consent_version: number
  readonly consented_at: string | null
  readonly created_at: string
  readonly updated_at: string
}

const COLUMNS = `id, user_id, client_id, event_id, event_photo_count, rating, text, locale, publish, signature_name,
  occasion, status, consent_version, consented_at, created_at, updated_at`

const toFeedback = (row: FeedbackRow): HostFeedback => {
  if (!isClientLocale(row.locale)) throw new Error(`host_feedback ${row.id}: unknown locale`)
  return {
    id: row.id,
    userId: row.user_id === null ? null : asUserId(row.user_id),
    clientId: asClientId(row.client_id),
    eventId: asEventId(row.event_id),
    eventPhotoCount: row.event_photo_count,
    rating: row.rating as FeedbackRating,
    text: row.text,
    locale: row.locale,
    publish: row.publish === 1,
    signatureName: row.signature_name,
    occasion: isFeedbackOccasion(row.occasion) ? row.occasion : null,
    status: row.status as FeedbackStatus,
    consentVersion: row.consent_version,
    consentedAt: fromNullableIsoText(row.consented_at),
    createdAt: fromIsoText(row.created_at),
    updatedAt: fromIsoText(row.updated_at),
  }
}

const toParams = (feedback: HostFeedback) => ({
  id: feedback.id,
  user_id: feedback.userId,
  client_id: feedback.clientId,
  event_id: feedback.eventId,
  event_photo_count: feedback.eventPhotoCount,
  rating: feedback.rating,
  text: feedback.text,
  locale: feedback.locale,
  publish: feedback.publish ? 1 : 0,
  signature_name: feedback.signatureName,
  occasion: feedback.occasion,
  status: feedback.status,
  consent_version: feedback.consentVersion,
  consented_at: feedback.consentedAt === null ? null : toIsoText(feedback.consentedAt),
  created_at: toIsoText(feedback.createdAt),
  updated_at: toIsoText(feedback.updatedAt),
})

interface CandidateRow {
  readonly user_id: string
  readonly client_id: string
  readonly event_id: string
  readonly slug: string
  readonly name: string
  readonly starts_at: string | null
  readonly status: string
  readonly opened_at: string | null
  readonly closed_at: string | null
  readonly photo_count: number
  readonly last_photo_at: string | null
}

export class SqliteHostFeedbackRepository implements HostFeedbackRepository {
  constructor(private readonly db: Db) {}

  async insert(feedback: HostFeedback): Promise<boolean> {
    const result = this.db
      .prepare(
        `INSERT INTO host_feedback (${COLUMNS})
         VALUES (@id, @user_id, @client_id, @event_id, @event_photo_count, @rating, @text, @locale, @publish,
                 @signature_name, @occasion, @status, @consent_version, @consented_at, @created_at, @updated_at)
         ON CONFLICT DO NOTHING`,
      )
      .run(toParams(feedback))
    return result.changes === 1
  }

  async update(feedback: HostFeedback): Promise<void> {
    this.db
      .prepare(
        `UPDATE host_feedback
            SET user_id = @user_id, text = @text, publish = @publish, signature_name = @signature_name,
                occasion = @occasion, status = @status, consented_at = @consented_at, updated_at = @updated_at
          WHERE id = @id`,
      )
      .run(toParams(feedback))
  }

  async delete(id: string): Promise<void> {
    this.db.prepare(`DELETE FROM host_feedback WHERE id = ?`).run(id)
  }

  async findById(id: string): Promise<HostFeedback | null> {
    const row = this.db
      .prepare<[string], FeedbackRow>(`SELECT ${COLUMNS} FROM host_feedback WHERE id = ?`)
      .get(id)
    return row === undefined ? null : toFeedback(row)
  }

  async findByUser(userId: UserId): Promise<HostFeedback | null> {
    const row = this.db
      .prepare<[string], FeedbackRow>(`SELECT ${COLUMNS} FROM host_feedback WHERE user_id = ?`)
      .get(userId)
    return row === undefined ? null : toFeedback(row)
  }

  async listByUser(userId: UserId): Promise<readonly HostFeedback[]> {
    return this.db
      .prepare<[string], FeedbackRow>(`SELECT ${COLUMNS} FROM host_feedback WHERE user_id = ?`)
      .all(userId)
      .map(toFeedback)
  }

  async listByClient(clientId: ClientId): Promise<readonly HostFeedback[]> {
    return this.db
      .prepare<[string], FeedbackRow>(
        `SELECT ${COLUMNS} FROM host_feedback WHERE client_id = ? ORDER BY created_at, id`,
      )
      .all(clientId)
      .map(toFeedback)
  }

  async namesOf(
    feedback: HostFeedback,
  ): Promise<Pick<OperatorFeedbackRow, 'clientName' | 'eventName'>> {
    const row = this.db
      .prepare<[string, string], { client_name: string | null; event_name: string | null }>(
        `SELECT (SELECT name FROM clients WHERE id = ?) AS client_name,
                (SELECT name FROM events WHERE id = ?) AS event_name`,
      )
      .get(feedback.clientId, feedback.eventId)
    return { clientName: row?.client_name ?? null, eventName: row?.event_name ?? null }
  }

  async listForOperator(limit: number): Promise<readonly OperatorFeedbackRow[]> {
    const rows = this.db
      .prepare<
        [number],
        FeedbackRow & { readonly client_name: string | null; readonly event_name: string | null }
      >(
        `SELECT f.id, f.user_id, f.client_id, f.event_id, f.event_photo_count, f.rating, f.text, f.locale, f.publish,
                f.signature_name, f.occasion, f.status, f.consent_version, f.consented_at, f.created_at, f.updated_at, c.name AS client_name, e.name AS event_name
           FROM host_feedback f
           LEFT JOIN clients c ON c.id = f.client_id
           LEFT JOIN events e ON e.id = f.event_id
          ORDER BY (f.status = 'withdrawn') DESC, f.created_at DESC, f.id
          LIMIT ?`,
      )
      .all(limit)
    return rows.map((row) => ({
      feedback: toFeedback(row),
      clientName: row.client_name,
      eventName: row.event_name,
    }))
  }

  async decisionOf(userId: UserId): Promise<AskDecision | null> {
    const row = this.db
      .prepare<[string], { choice: string; event_id: string; decided_at: string }>(
        `SELECT choice, event_id, decided_at FROM host_feedback_asks WHERE user_id = ?`,
      )
      .get(userId)
    if (row === undefined || !isAskChoice(row.choice)) return null
    return {
      choice: row.choice,
      eventId: asEventId(row.event_id),
      decidedAt: fromIsoText(row.decided_at),
    }
  }

  async saveDecision(userId: UserId, decision: AskDecision): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO host_feedback_asks (user_id, choice, event_id, decided_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE
            SET choice = excluded.choice, event_id = excluded.event_id, decided_at = excluded.decided_at`,
      )
      .run(userId, decision.choice, decision.eventId, toIsoText(decision.decidedAt))
  }

  async wasMailed(userId: UserId): Promise<boolean> {
    return (
      this.db
        .prepare(`SELECT 1 AS found FROM host_feedback_mailed WHERE user_id = ?`)
        .get(userId) !== undefined
    )
  }

  async markMailed(userId: UserId, at: Date): Promise<boolean> {
    const result = this.db
      .prepare(
        `INSERT INTO host_feedback_mailed (user_id, mailed_at)
              SELECT id, ? FROM users WHERE id = ?
         ON CONFLICT (user_id) DO NOTHING`,
      )
      .run(toIsoText(at), userId)
    return result.changes === 1
  }

  async listCandidates(filter: {
    readonly userId?: UserId
    readonly notBefore: Date
  }): Promise<readonly FeedbackCandidate[]> {
    const bound = toIsoText(filter.notBefore)
    const rows = this.db
      .prepare<(string | null)[], CandidateRow>(
        `SELECT m.user_id AS user_id, e.client_id AS client_id, e.id AS event_id, e.slug AS slug, e.name AS name,
                e.starts_at AS starts_at, e.status AS status, e.opened_at AS opened_at, e.closed_at AS closed_at,
                COUNT(p.id) AS photo_count, MAX(p.created_at) AS last_photo_at
           FROM events e
           JOIN clients c ON c.id = e.client_id AND c.suspended_at IS NULL AND c.purge_after IS NULL
           JOIN client_members m ON m.client_id = c.id AND m.role = 'owner'
           JOIN users u ON u.id = m.user_id AND u.disabled_at IS NULL
           LEFT JOIN photos p ON p.event_id = e.id AND p.author_guest_id IS NOT NULL AND p.is_test = 0
                             AND p.taken_down_at IS NULL
          WHERE e.opened_at IS NOT NULL AND e.taken_down_at IS NULL
            AND e.status IN ('live', 'closed', 'archived')
            AND (? IS NULL OR m.user_id = ?)
          GROUP BY m.user_id, e.id
         HAVING COUNT(p.id) > 0
            AND (MAX(p.created_at) >= ? OR e.closed_at >= ?)
          ORDER BY m.user_id, e.id`,
      )
      .all(filter.userId ?? null, filter.userId ?? null, bound, bound)
    return rows.map((row) => {
      if (!isEventStatus(row.status)) throw new Error(`event ${row.event_id}: unknown status`)
      return {
        userId: asUserId(row.user_id),
        clientId: asClientId(row.client_id),
        eventId: asEventId(row.event_id),
        eventSlug: row.slug,
        eventName: row.name,
        startsAt: fromNullableIsoText(row.starts_at),
        status: row.status,
        openedAt: fromNullableIsoText(row.opened_at),
        closedAt: fromNullableIsoText(row.closed_at),
        guestPhotoCount: row.photo_count,
        lastPhotoAt: fromNullableIsoText(row.last_photo_at),
      }
    })
  }
}
