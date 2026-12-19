import type { AlbumBookDraftRepository } from '../../application/ports/albumBookDraftRepository'
import type { BookDraft } from '../../domain/book/bookDraft'
import type { EventId } from '../../domain/shared/ids'
import {
  bookEditsSchema,
  bookNoticesSchema,
  bookOptionsSchema,
  bookPlanSchema,
  bookProofAcksSchema,
} from '../../application/schemas/bookSchemas'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * `AlbumBookDraftRepository` over SQLite (spec 47). Like `album_books`, a row is not trusted: every document is parsed
 * on the way out and validated on the way in, so a draft that does not match the schemas can neither be written nor read.
 * `save` is one conditional `UPDATE ... WHERE revision = ?`: the revision check and the write cannot be separated.
 */

interface DraftRow {
  readonly revision: number
  readonly page_seq: number
  readonly options_json: string
  readonly plan_json: string
  readonly edits_json: string
  readonly acks_json: string
  readonly notices_json: string
  readonly composed_at: string | null
}

const COLUMNS = `revision, page_seq, options_json, plan_json, edits_json, acks_json, notices_json, composed_at`

const corrupt = (field: string): Error =>
  new Error(`album_book_drafts row has an unreadable ${field}`)

const toDraft = (row: DraftRow): BookDraft => {
  const options = bookOptionsSchema.safeParse(JSON.parse(row.options_json))
  if (!options.success) throw corrupt('options_json')
  const plan = bookPlanSchema.safeParse(JSON.parse(row.plan_json))
  if (!plan.success) throw corrupt('plan_json')
  const edits = bookEditsSchema.safeParse(JSON.parse(row.edits_json))
  if (!edits.success) throw corrupt('edits_json')
  const acks = bookProofAcksSchema.safeParse(JSON.parse(row.acks_json))
  if (!acks.success) throw corrupt('acks_json')
  const notices = bookNoticesSchema.safeParse(JSON.parse(row.notices_json))
  if (!notices.success) throw corrupt('notices_json')
  return {
    options: options.data,
    plan: plan.data,
    edits: edits.data,
    acks: acks.data,
    notices: notices.data,
    revision: row.revision,
    pageSeq: row.page_seq,
    composedAt: fromNullableIsoText(row.composed_at),
  }
}

const toParams = (eventId: EventId, draft: BookDraft, now: Date) => ({
  event_id: eventId,
  revision: draft.revision,
  page_seq: draft.pageSeq,
  options_json: JSON.stringify(bookOptionsSchema.parse(draft.options)),
  plan_json: JSON.stringify(bookPlanSchema.parse(draft.plan)),
  edits_json: JSON.stringify(bookEditsSchema.parse(draft.edits)),
  acks_json: JSON.stringify(bookProofAcksSchema.parse(draft.acks)),
  notices_json: JSON.stringify(bookNoticesSchema.parse(draft.notices)),
  composed_at: draft.composedAt === null ? null : toIsoText(draft.composedAt),
  now: toIsoText(now),
})

export class SqliteAlbumBookDraftRepository implements AlbumBookDraftRepository {
  constructor(private readonly db: Db) {}

  async find(eventId: EventId): Promise<BookDraft | null> {
    const row = this.db
      .prepare<[string], DraftRow>(`SELECT ${COLUMNS} FROM album_book_drafts WHERE event_id = ?`)
      .get(eventId)
    return row === undefined ? null : toDraft(row)
  }

  async summary(eventId: EventId): Promise<{ revision: number; updatedAt: Date } | null> {
    const row = this.db
      .prepare<[string], { revision: number; updated_at: string }>(
        `SELECT revision, updated_at FROM album_book_drafts WHERE event_id = ?`,
      )
      .get(eventId)
    return row === undefined
      ? null
      : { revision: row.revision, updatedAt: fromIsoText(row.updated_at) }
  }

  async create(eventId: EventId, draft: BookDraft, now: Date): Promise<boolean> {
    return (
      this.db
        .prepare(
          `INSERT INTO album_book_drafts
             (event_id, ${COLUMNS}, created_at, updated_at)
           VALUES (@event_id, @revision, @page_seq, @options_json, @plan_json, @edits_json,
                   @acks_json, @notices_json, @composed_at, @now, @now)
           ON CONFLICT (event_id) DO NOTHING`,
        )
        .run(toParams(eventId, draft, now)).changes === 1
    )
  }

  async save(
    eventId: EventId,
    draft: BookDraft,
    expectedRevision: number,
    now: Date,
  ): Promise<boolean> {
    return (
      this.db
        .prepare(
          `UPDATE album_book_drafts SET
             revision = @revision, page_seq = @page_seq, options_json = @options_json,
             plan_json = @plan_json, edits_json = @edits_json, acks_json = @acks_json,
             notices_json = @notices_json, composed_at = @composed_at, updated_at = @now
           WHERE event_id = @event_id AND revision = @expected AND @revision > @expected`,
        )
        .run({ ...toParams(eventId, draft, now), expected: expectedRevision }).changes === 1
    )
  }

  async delete(eventId: EventId): Promise<void> {
    this.db.prepare<[string]>(`DELETE FROM album_book_drafts WHERE event_id = ?`).run(eventId)
  }
}
