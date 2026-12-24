import { Router, type RequestHandler } from 'express'
import type { BookFileKind } from '../../../application/ports/bookFileStore'
import { requireCapability } from '../middleware/authz'
import {
  BOOK_DOWNLOADS_PER_ACCOUNT_PER_MINUTE,
  BOOK_DRAFT_READS_PER_ACCOUNT_PER_MINUTE,
  BOOK_DRAFT_WRITES_PER_ACCOUNT_PER_MINUTE,
  bookDownloadLimiter,
  bookDraftLimiter,
  bookRequestLimiter,
} from '../middleware/rateLimit'
import { withModerator } from '../middleware/scope'
import type {
  AlbumBookDto,
  BookDraftDto,
  BookDraftEditDto,
  BookDraftOptionsDto,
  BookPreviewDto,
} from '../presenters/dto'
import { toAlbumBookDto, toBookDraftDto, toBookPreviewDto } from '../presenters/presenters'
import {
  sendError,
  sendErrorAt,
  sendJson,
  sendResult,
  sendResultNoContent,
} from '../presenters/send'
import type { DomainError } from '../../../domain/shared/errors'
import type { Result } from '../../../domain/shared/result'
import { serveRanged } from '../presenters/serveRanged'
import {
  bookDraftEditBody,
  bookDraftOptionsBody,
  bookDraftQuery,
  createBookDraftBody,
  previewBookQuery,
  requestBookBody,
} from '../schemas/requestSchemas'
import type { RouteDeps } from '../useCases'

/**
 * The photo book, a PDF of the published album (spec 04).
 *
 * Every route is a moderator of this event, like the album ZIP. Nothing here decides anything:
 * the use cases own the guards (suspended client, taken-down event, the box and client switches,
 * the daily ceiling, an expired or stale book); this file parses, calls one use case and presents.
 *
 * **One answer for "there is nothing to download"**: `404 book.notFound`, whether the book was
 * never made, is not finished, went stale because a photograph left, expired, or its file is gone.
 * The filename comes from the event's validated slug, never from the title the host typed.
 * `book.unavailable` (the function is switched off on this box) is a correct answer about a
 * temporary state, so it is `503`, like the other ones `send.ts` lists.
 */

export const bookRoutes = ({ deps, usecases }: RouteDeps): Router => {
  const router = Router()
  const requestLimiter = bookRequestLimiter(deps.config.rateLimits.bookRequestsPerHour)
  const downloadLimiter = bookDownloadLimiter(BOOK_DOWNLOADS_PER_ACCOUNT_PER_MINUTE)
  // The draft's own counters (spec 47): the reads (the draft and the preview) count together, the writes apart.
  const draftReadLimiter = bookDraftLimiter(BOOK_DRAFT_READS_PER_ACCOUNT_PER_MINUTE)
  const draftWriteLimiter = bookDraftLimiter(BOOK_DRAFT_WRITES_PER_ACCOUNT_PER_MINUTE)

  router.post(
    '/events/:eventSlug/book',
    requireCapability('moderate', deps),
    requestLimiter,
    withModerator(async ({ eventId }, req, res) => {
      const body = requestBookBody.parse(req.body)
      const result = await usecases.requestAlbumBook({ eventId, ...body })
      if (!result.ok && result.error.code === 'book.unavailable') {
        sendErrorAt(res, 503, result.error)
        return
      }
      res.setHeader('Cache-Control', 'no-store')
      if (!result.ok) {
        sendError(res, result.error)
        return
      }
      // The book exists from here on: a failing read of the counts must not turn that into an error
      // the client would answer by asking again. The answer is the state the page reads next, counts
      // included, and when they cannot be read it is the saved book with empty counts, which the
      // page replaces with its own read of `GET /book`.
      const read = await usecases.getAlbumBook({ eventId }).then(
        (state) => (state.ok ? state.value : null),
        () => null,
      )
      sendJson<AlbumBookDto>(
        res,
        toAlbumBookDto(
          read ?? {
            book: result.value,
            counts: { photos: 0, messages: 0 },
            offer: { maxPhotos: 0, maxMessages: 0, printVersion: false },
            printFiles: null,
            publishedSince: 0,
            messagesSince: 0,
            requestsLeftToday: 0,
            draft: null,
          },
        ),
        202,
      )
    }),
  )

  router.get(
    '/events/:eventSlug/book',
    requireCapability('moderate', deps),
    withModerator(async ({ eventId }, _req, res) => {
      const result = await usecases.getAlbumBook({ eventId })
      res.setHeader('Cache-Control', 'no-store')
      sendResult(res, result, (response, state) =>
        sendJson<AlbumBookDto>(response, toAlbumBookDto(state)),
      )
    }),
  )

  /**
   * The plan a book of these options would have, for the host's live preview (spec 26). It reads and
   * writes nothing and runs the same planning as the build. A moderator of the event, like the book
   * itself: it carries captions, first names and guest-book words. Never cached.
   */
  router.get(
    '/events/:eventSlug/book/preview',
    requireCapability('moderate', deps),
    draftReadLimiter,
    withModerator(async ({ eventId, slug }, req, res) => {
      const query = previewBookQuery.parse(req.query)
      const result = await usecases.previewAlbumBook({
        eventId,
        title: query.title,
        subtitle: query.subtitle,
        language: query.language,
        style: query.style,
        selection:
          query.selection === 'all'
            ? { kind: 'all' }
            : { kind: 'best', target: query.target ?? 120 },
        showAuthors: query.showAuthors,
        showCaptions: query.showCaptions,
        includeGuestbook: query.includeGuestbook,
        cover: query.cover,
        opener: query.opener,
        endpapers: query.endpapers,
        guestbook: query.guestbook,
        timeline: query.timeline,
        hourFooter: query.hourFooter,
        emptyCases: query.emptyCases,
        autoRetouch: query.autoRetouch,
        missions: query.missions,
        timeZone: query.timeZone,
      })
      res.setHeader('Cache-Control', 'no-store')
      if (!result.ok && result.error.code === 'book.unavailable') {
        sendErrorAt(res, 503, result.error)
        return
      }
      sendResult(res, result, (response, preview) =>
        sendJson<BookPreviewDto>(response, toBookPreviewDto(slug, preview)),
      )
    }),
  )

  /**
   * The host's draft of the book (spec 47). A moderator of the event, like the book (moderators may edit, decision 2): it
   * carries ids and the host's own words, never a guest's text. `book.unavailable` is a `503`, as for the preview.
   */
  const unavailable = <T>(
    res: Parameters<typeof sendErrorAt>[0],
    result: Result<T, DomainError>,
  ) => {
    res.setHeader('Cache-Control', 'no-store')
    if (!result.ok && result.error.code === 'book.unavailable') {
      sendErrorAt(res, 503, result.error)
      return true
    }
    return false
  }

  // Whatever the answer, a draft is never stored by a cache (a 400 on a malformed body included).
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  }

  router.post(
    '/events/:eventSlug/book/draft',
    requireCapability('moderate', deps),
    noStore,
    draftWriteLimiter,
    withModerator(async ({ eventId, slug }, req, res) => {
      const body = createBookDraftBody.parse(req.body)
      const result = await usecases.createBookDraft({ eventId, ...body })
      if (unavailable(res, result)) return
      sendResult(res, result, (response, state) =>
        sendJson<BookDraftDto>(response, toBookDraftDto(slug, state), 201),
      )
    }),
  )

  router.get(
    '/events/:eventSlug/book/draft',
    requireCapability('moderate', deps),
    noStore,
    draftReadLimiter,
    withModerator(async ({ eventId, slug }, req, res) => {
      const query = bookDraftQuery.parse(req.query)
      const result = await usecases.getBookDraft({ eventId, trayOffset: query.tray })
      if (unavailable(res, result)) return
      sendResult(res, result, (response, state) =>
        sendJson<BookDraftDto>(response, toBookDraftDto(slug, state)),
      )
    }),
  )

  /**
   * The draft's pages as the preview draws them (spec 47, 6): the host's words applied, where each text comes from and which
   * texts fit. A moderator: it carries guest words, like `GET /book/preview`. Reads and writes nothing. Never cached.
   */
  router.get(
    '/events/:eventSlug/book/draft/preview',
    requireCapability('moderate', deps),
    noStore,
    draftReadLimiter,
    withModerator(async ({ eventId, slug }, _req, res) => {
      const result = await usecases.previewBookDraft({ eventId })
      if (unavailable(res, result)) return
      sendResult(res, result, (response, preview) =>
        sendJson<BookPreviewDto>(response, toBookPreviewDto(slug, preview, { draft: true })),
      )
    }),
  )

  router.post(
    '/events/:eventSlug/book/draft/edits',
    requireCapability('moderate', deps),
    noStore,
    draftWriteLimiter,
    withModerator(async ({ eventId, slug }, req, res) => {
      const body = bookDraftEditBody.parse(req.body)
      const result = await usecases.editBookDraft({ eventId, ...body })
      if (unavailable(res, result)) return
      sendResult(res, result, (response, state) =>
        sendJson<BookDraftEditDto>(response, {
          ...toBookDraftDto(slug, state),
          inverse: state.inverse,
        }),
      )
    }),
  )

  router.put(
    '/events/:eventSlug/book/draft/options',
    requireCapability('moderate', deps),
    noStore,
    draftWriteLimiter,
    withModerator(async ({ eventId, slug }, req, res) => {
      const body = bookDraftOptionsBody.parse(req.body)
      const result = await usecases.recomposeBookDraft({
        eventId,
        revision: body.revision,
        dryRun: body.dryRun,
        settings: body.options,
      })
      if (unavailable(res, result)) return
      sendResult(res, result, (response, state) =>
        sendJson<BookDraftOptionsDto>(response, {
          ...toBookDraftDto(slug, state),
          dryRun: body.dryRun,
          report: state.report,
        }),
      )
    }),
  )

  router.delete(
    '/events/:eventSlug/book/draft',
    requireCapability('moderate', deps),
    noStore,
    draftWriteLimiter,
    withModerator(async ({ eventId }, _req, res) => {
      const result = await usecases.deleteBookDraft({ eventId })
      if (unavailable(res, result)) return
      sendResultNoContent(res, result)
    }),
  )

  /**
   * The three files of a book. They follow the same rules (a moderator of the event, a suspended
   * client, `booksAllowed`, a removed event, expiry, `Range`, the same limiter); the printer files
   * exist only for a book that has a printer version and answer `404 book.notFound` otherwise. The
   * filename comes from the validated slug, never from the title.
   */
  const serve = (kind: BookFileKind, suffix: string) =>
    withModerator(async ({ eventId, slug }, req, res) => {
      // Nothing is written until the use case has answered: a refusal is a JSON error, never a
      // download named `-livre.pdf`.
      const result = await usecases.downloadAlbumBook({ eventId, kind })
      if (!result.ok) {
        sendError(res, result.error)
        return
      }
      const file = result.value

      res.setHeader('X-Content-Type-Options', 'nosniff')

      await serveRanged(req, res, file, {
        contentType: 'application/pdf',
        cacheControl: 'no-store',
        refusalCacheControl: 'no-store',
        contentDisposition: `attachment; filename="${slug}-${suffix}.pdf"`,
        failureMessage: 'photo book download failed mid-stream',
      })
    })

  router.get(
    '/events/:eventSlug/book.pdf',
    requireCapability('moderate', deps),
    downloadLimiter,
    serve('screen', 'livre'),
  )
  router.get(
    '/events/:eventSlug/book-print.pdf',
    requireCapability('moderate', deps),
    downloadLimiter,
    serve('printInterior', 'livre-imprimeur-interieur'),
  )
  router.get(
    '/events/:eventSlug/book-cover.pdf',
    requireCapability('moderate', deps),
    downloadLimiter,
    serve('printCover', 'livre-imprimeur-couverture'),
  )

  router.delete(
    '/events/:eventSlug/book',
    requireCapability('moderate', deps),
    withModerator(async ({ eventId }, _req, res) => {
      sendResultNoContent(res, await usecases.deleteAlbumBook({ eventId }))
    }),
  )

  return router
}
