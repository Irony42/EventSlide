import type { AlbumBookRepository } from '../../application/ports/albumBookRepository'
import {
  finishOf,
  invalidateBook,
  recordPlan,
  refundsRequest,
  settleBook,
  startBook,
  type AlbumBook,
  type BookFinish,
  type BookVerdict,
} from '../../domain/book/albumBook'
import {
  isAlbumBookStatus,
  isBookFailureCode,
  isBookPrintSkipped,
  isBookStaleReason,
  type BookStaleReason,
} from '../../domain/book/albumBookStatus'
import type { BookEdits } from '../../domain/book/bookDraft'
import type { BookPlan } from '../../domain/book/bookPlan'
import { asEventId, type EventId } from '../../domain/shared/ids'
import {
  bookEditsSchema,
  bookOptionsSchema,
  bookPlanSchema,
} from '../../application/schemas/bookSchemas'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * `AlbumBookRepository` over SQLite.
 *
 * `claimNext` and `invalidate` read, decide with the domain function and write inside one
 * `.immediate()` transaction, as `SqliteClipJobRepository.claimNext` does: no second
 * connection can commit between the read and the write.
 */

interface BookRow {
  readonly event_id: string
  readonly status: string
  readonly options_json: string
  readonly requested_at: string
  readonly snapshot_at: string
  readonly invalidated_at: string | null
  readonly started_at: string | null
  readonly done_at: string | null
  readonly photo_count: number | null
  readonly skipped_count: number | null
  readonly page_count: number | null
  readonly byte_size: number | null
  readonly expires_at: string | null
  readonly failure_code: string | null
  readonly stale_reason: string | null
  readonly plan_json: string | null
  readonly selected_count: number | null
  readonly print_byte_size: number | null
  readonly print_skipped: string | null
  readonly version: number
  readonly from_draft_revision: number | null
  readonly validated_plan_json: string | null
  readonly validated_edits_json: string | null
}

const COLUMNS = `event_id, status, options_json, requested_at, snapshot_at, invalidated_at,
  started_at, done_at, photo_count, skipped_count, page_count, byte_size, expires_at,
  failure_code, stale_reason, plan_json, selected_count, print_byte_size, print_skipped, version, from_draft_revision, validated_plan_json,
  validated_edits_json`

const corrupt = (field: string): Error => new Error(`album_books row has an unreadable ${field}`)

const toBook = (row: BookRow): AlbumBook => {
  if (!isAlbumBookStatus(row.status)) throw corrupt('status')
  if (row.failure_code !== null && !isBookFailureCode(row.failure_code))
    throw corrupt('failure_code')
  if (row.stale_reason !== null && !isBookStaleReason(row.stale_reason))
    throw corrupt('stale_reason')
  if (row.print_skipped !== null && !isBookPrintSkipped(row.print_skipped))
    throw corrupt('print_skipped')
  const options = bookOptionsSchema.safeParse(JSON.parse(row.options_json))
  if (!options.success) throw corrupt('options_json')
  const plan = row.plan_json === null ? null : bookPlanSchema.safeParse(JSON.parse(row.plan_json))
  if (plan !== null && !plan.success) throw corrupt('plan_json')
  const validatedPlan =
    row.validated_plan_json === null
      ? null
      : bookPlanSchema.safeParse(JSON.parse(row.validated_plan_json))
  if (validatedPlan !== null && !validatedPlan.success) throw corrupt('validated_plan_json')
  const validatedEdits =
    row.validated_edits_json === null
      ? null
      : bookEditsSchema.safeParse(JSON.parse(row.validated_edits_json))
  if (validatedEdits !== null && !validatedEdits.success) throw corrupt('validated_edits_json')
  return {
    eventId: asEventId(row.event_id),
    status: row.status,
    options: options.data,
    requestedAt: fromIsoText(row.requested_at),
    snapshotAt: fromIsoText(row.snapshot_at),
    invalidatedAt: fromNullableIsoText(row.invalidated_at),
    startedAt: fromNullableIsoText(row.started_at),
    doneAt: fromNullableIsoText(row.done_at),
    photoCount: row.photo_count,
    skippedCount: row.skipped_count,
    pageCount: row.page_count,
    byteSize: row.byte_size,
    selectedCount: row.selected_count,
    printByteSize: row.print_byte_size,
    printSkipped: row.print_skipped,
    plan: plan === null ? null : plan.data,
    expiresAt: fromNullableIsoText(row.expires_at),
    failureCode: row.failure_code,
    staleReason: row.stale_reason,
    version: row.version,
    fromDraftRevision: row.from_draft_revision,
    validatedPlan: validatedPlan === null ? null : validatedPlan.data,
    validatedEdits: validatedEdits === null ? null : validatedEdits.data,
  }
}

const nullableIso = (date: Date | null): string | null => (date === null ? null : toIsoText(date))

/** The plan as stored: validated again on the way in, so no other shape can reach the column. */
const planJson = (plan: BookPlan | null): string | null =>
  plan === null ? null : JSON.stringify(bookPlanSchema.parse(plan))

const editsJson = (edits: BookEdits | null): string | null =>
  edits === null ? null : JSON.stringify(bookEditsSchema.parse(edits))

const toParams = (book: AlbumBook): Record<string, string | number | null> => ({
  event_id: book.eventId,
  status: book.status,
  options_json: JSON.stringify(book.options),
  requested_at: toIsoText(book.requestedAt),
  snapshot_at: toIsoText(book.snapshotAt),
  invalidated_at: nullableIso(book.invalidatedAt),
  started_at: nullableIso(book.startedAt),
  done_at: nullableIso(book.doneAt),
  photo_count: book.photoCount,
  skipped_count: book.skippedCount,
  page_count: book.pageCount,
  byte_size: book.byteSize,
  plan_json: planJson(book.plan),
  selected_count: book.selectedCount,
  print_byte_size: book.printByteSize,
  print_skipped: book.printSkipped,
  expires_at: nullableIso(book.expiresAt),
  failure_code: book.failureCode,
  stale_reason: book.staleReason,
  version: book.version,
  from_draft_revision: book.fromDraftRevision,
  validated_plan_json: planJson(book.validatedPlan),
  validated_edits_json: editsJson(book.validatedEdits),
})

/**
 * `version` is **not** in the update list: a new request keeps the count of books the event finished (spec 47).
 * The validated columns are, with `plan_json`: a new request replaces them (`NULL` for an automatic book).
 */
const UPSERT = `
  INSERT INTO album_books (${COLUMNS})
  VALUES (@event_id, @status, @options_json, @requested_at, @snapshot_at, @invalidated_at,
          @started_at, @done_at, @photo_count, @skipped_count, @page_count, @byte_size,
          @expires_at, @failure_code, @stale_reason, @plan_json, @selected_count,
          @print_byte_size, @print_skipped, @version, @from_draft_revision, @validated_plan_json,
          @validated_edits_json)
  ON CONFLICT (event_id) DO UPDATE SET
    status = excluded.status, options_json = excluded.options_json,
    requested_at = excluded.requested_at, snapshot_at = excluded.snapshot_at,
    invalidated_at = excluded.invalidated_at, started_at = excluded.started_at,
    done_at = excluded.done_at, photo_count = excluded.photo_count,
    skipped_count = excluded.skipped_count, page_count = excluded.page_count,
    byte_size = excluded.byte_size, expires_at = excluded.expires_at,
    failure_code = excluded.failure_code, stale_reason = excluded.stale_reason,
    plan_json = excluded.plan_json, selected_count = excluded.selected_count,
    print_byte_size = excluded.print_byte_size, print_skipped = excluded.print_skipped,
    from_draft_revision = excluded.from_draft_revision,
    validated_plan_json = excluded.validated_plan_json,
    validated_edits_json = excluded.validated_edits_json
`

const UPDATE = `
  UPDATE album_books SET
    status = @status, options_json = @options_json, requested_at = @requested_at,
    snapshot_at = @snapshot_at, invalidated_at = @invalidated_at, started_at = @started_at,
    done_at = @done_at, photo_count = @photo_count, skipped_count = @skipped_count,
    page_count = @page_count, byte_size = @byte_size, expires_at = @expires_at,
    failure_code = @failure_code, stale_reason = @stale_reason, plan_json = @plan_json,
    selected_count = @selected_count, print_byte_size = @print_byte_size,
    print_skipped = @print_skipped, version = @version,
    from_draft_revision = @from_draft_revision, validated_plan_json = @validated_plan_json,
    validated_edits_json = @validated_edits_json
  WHERE event_id = @event_id
`

export class SqliteAlbumBookRepository implements AlbumBookRepository {
  constructor(private readonly db: Db) {}

  private read(eventId: string): AlbumBook | null {
    const row = this.db
      .prepare<[string], BookRow>(`SELECT ${COLUMNS} FROM album_books WHERE event_id = ?`)
      .get(eventId)
    return row === undefined ? null : toBook(row)
  }

  private write(book: AlbumBook): void {
    this.db.prepare(UPDATE).run(toParams(book))
    this.refund(book)
  }

  /** A book that failed or that a removal voided gives its request back, for good (the row of its own `requested_at`). */
  private refund(book: AlbumBook): void {
    if (!refundsRequest(book)) return
    this.db
      .prepare<[string, string]>(
        `UPDATE album_book_requests SET refunded = 1 WHERE event_id = ? AND requested_at = ?`,
      )
      .run(book.eventId, toIsoText(book.requestedAt))
  }

  async find(eventId: EventId): Promise<AlbumBook | null> {
    return this.read(eventId)
  }

  async saveRequest(book: AlbumBook): Promise<void> {
    this.db
      .transaction(() => {
        this.db.prepare(UPSERT).run(toParams(book))
        this.db
          .prepare<[string, string]>(
            `INSERT INTO album_book_requests (event_id, requested_at) VALUES (?, ?)`,
          )
          .run(book.eventId, toIsoText(book.requestedAt))
      })
      .immediate()
  }

  async save(book: AlbumBook): Promise<void> {
    const result = this.db.prepare(UPDATE).run(toParams(book))
    if (result.changes === 0) {
      throw new Error('AlbumBookRepository.save: no book was requested for this event')
    }
    this.refund(book)
  }

  async finish(eventId: EventId, verdict: BookVerdict, now: Date): Promise<BookFinish> {
    return this.db
      .transaction((): BookFinish => {
        const book = this.read(eventId)
        if (book === null) return 'superseded'
        const settled = settleBook(book, verdict, now)
        if (!settled.ok) return 'superseded'
        this.write(settled.value)
        return finishOf(settled.value)
      })
      .immediate()
  }

  async recordPlan(eventId: EventId, plan: BookPlan): Promise<boolean> {
    return this.db
      .transaction((): boolean => {
        const book = this.read(eventId)
        if (book === null) return false
        const recorded = recordPlan(book, plan)
        if (!recorded.ok) return false
        this.write(recorded.value)
        return true
      })
      .immediate()
  }

  async findNextQueued(): Promise<AlbumBook | null> {
    const row = this.db
      .prepare<[], BookRow>(
        `SELECT ${COLUMNS} FROM album_books WHERE status = 'queued'
          ORDER BY requested_at ASC, event_id ASC LIMIT 1`,
      )
      .get()
    return row === undefined ? null : toBook(row)
  }

  async claimNext(now: Date): Promise<AlbumBook | null> {
    return this.db
      .transaction((): AlbumBook | null => {
        const row = this.db
          .prepare<[], BookRow>(
            `SELECT ${COLUMNS} FROM album_books WHERE status = 'queued'
              ORDER BY requested_at ASC, event_id ASC LIMIT 1`,
          )
          .get()
        if (row === undefined) return null
        const started = startBook(toBook(row), now)
        if (!started.ok) return null
        this.write(started.value)
        return started.value
      })
      .immediate()
  }

  async invalidate(
    eventId: EventId,
    reason: BookStaleReason,
    now: Date,
  ): Promise<AlbumBook | null> {
    return this.db
      .transaction((): AlbumBook | null => {
        const book = this.read(eventId)
        if (book === null) return null
        const next = invalidateBook(book, reason, now)
        if (next !== book) this.write(next)
        return next
      })
      .immediate()
  }

  /** A crash: the plan goes, the validated copy stays (it is what the render is relaunched from). */
  async recoverRunning(): Promise<number> {
    return this.db
      .prepare(
        `UPDATE album_books SET status = 'queued', started_at = NULL, plan_json = NULL
          WHERE status = 'running'`,
      )
      .run().changes
  }

  async countRequestsSince(eventId: EventId, since: Date): Promise<number> {
    const row = this.db
      .prepare<[string, string], { readonly n: number }>(
        `SELECT COUNT(*) AS n FROM album_book_requests WHERE event_id = ? AND requested_at >= ? AND refunded = 0`,
      )
      .get(eventId, toIsoText(since))
    return row?.n ?? 0
  }

  async firstRequestSince(eventId: EventId, since: Date): Promise<Date | null> {
    const row = this.db
      .prepare<[string, string], { readonly first: string | null }>(
        `SELECT MIN(requested_at) AS first FROM album_book_requests
          WHERE event_id = ? AND requested_at >= ? AND refunded = 0`,
      )
      .get(eventId, toIsoText(since))
    return row?.first === undefined || row.first === null ? null : fromIsoText(row.first)
  }

  async listExpired(now: Date): Promise<readonly EventId[]> {
    return this.db
      .prepare<[string], { readonly event_id: string }>(
        `SELECT event_id FROM album_books WHERE expires_at IS NOT NULL AND expires_at <= ?`,
      )
      .all(toIsoText(now))
      .map((row) => asEventId(row.event_id))
  }

  async listDoneEventIds(): Promise<readonly EventId[]> {
    return this.idsWhere(`status = 'done'`)
  }

  async listDoneWithPrintEventIds(): Promise<readonly EventId[]> {
    return this.idsWhere(`status = 'done' AND print_byte_size IS NOT NULL`)
  }

  async listActiveEventIds(): Promise<readonly EventId[]> {
    return this.idsWhere(`status IN ('queued', 'running')`)
  }

  private idsWhere(condition: string): readonly EventId[] {
    return this.db
      .prepare<[], { readonly event_id: string }>(
        `SELECT event_id FROM album_books WHERE ${condition} ORDER BY event_id`,
      )
      .all()
      .map((row) => asEventId(row.event_id))
  }

  async doneBytes(): Promise<number> {
    const row = this.db
      .prepare<[], { readonly total: number }>(
        `SELECT COALESCE(SUM(COALESCE(byte_size, 0) + COALESCE(print_byte_size, 0)), 0) AS total
           FROM album_books WHERE status = 'done'`,
      )
      .get()
    return row?.total ?? 0
  }

  async delete(eventId: EventId): Promise<void> {
    this.db.prepare<[string]>(`DELETE FROM album_books WHERE event_id = ?`).run(eventId)
  }
}
