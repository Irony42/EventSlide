import { z } from 'zod'
import {
  BOOK_COVERS,
  BOOK_ENDPAPERS,
  BOOK_GUESTBOOKS,
  BOOK_OPENERS,
  BOOK_STYLES,
  type BookOptionsV2,
} from '../../domain/book/bookOptionsV2'
import type { BookPlan } from '../../domain/book/bookPlan'
import {
  BOOK_EDIT_LIMITS,
  BOOK_TEXT_KEYS,
  type BookEdits,
  type BookNotice,
} from '../../domain/book/bookDraft'
import { MAX_CHAPTERS } from '../../domain/book/bookChapters'
import type { BookEdit } from '../../domain/book/bookEditPlan'
import { BOOK_MAX_TEXT_PAGES } from '../../domain/book/bookLimits'
import { MISSION_MAX_CHAPTERS } from '../../domain/book/bookMissions'
import { BOOK_PRINT_PRESETS } from '../../domain/book/bookPrintPresets'
import { TEMPLATE_IDS } from '../../domain/book/bookTemplates'
import { characterCount } from '../../domain/shared/plainText'
import { EVENT_LANGUAGES } from '../../domain/events/eventLanguage'
import { asGuestbookEntryId, asGuestId, asMissionId, asPhotoId } from '../../domain/shared/ids'

/**
 * What `album_books` keeps as JSON, and the only way back in: a row is not trusted, so both
 * documents are parsed on the way out of the database and validated on the way in.
 */

const count = z.number().int().min(0)
const id = z.string().min(1).max(128)

/** The host's choices as stored (spec 26, v2). Strict and unique: the migration rewrites every old row to it. */
export const bookOptionsSchema: z.ZodType<BookOptionsV2, unknown> = z
  .object({
    title: z.string(),
    subtitle: z.string(),
    language: z.enum(EVENT_LANGUAGES),
    style: z.enum(BOOK_STYLES),
    selection: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('all') }),
      z.strictObject({
        kind: z.literal('best'),
        target: z.union([z.literal(60), z.literal(120), z.literal(200)]),
      }),
    ]),
    showAuthors: z.boolean(),
    showCaptions: z.boolean(),
    includeGuestbook: z.boolean(),
    printVersion: z.boolean(),
    timeZone: z.string().min(1).max(64),
    // Spec 46: optional, absent in every row written before it.
    cover: z.enum(BOOK_COVERS).optional(),
    opener: z.enum(BOOK_OPENERS).optional(),
    endpapers: z.enum(BOOK_ENDPAPERS).optional(),
    guestbook: z.enum(BOOK_GUESTBOOKS).optional(),
    timeline: z.boolean().optional(),
    hourFooter: z.boolean().optional(),
    emptyCases: z.boolean().optional(),
    // Spec 48: absent (every row written before it) means on.
    autoRetouch: z.boolean().optional(),
    // Spec 49.
    missions: z.boolean().optional(),
    // Spec 48: absent (every row written before it) means `standard`.
    printPreset: z.enum(BOOK_PRINT_PRESETS).optional(),
  })
  .strict()

/** A page of a plan. `id` is only in a draft's pages (spec 47): an automatic book's plan has none. */
const planPageSchema = z
  .strictObject({
    id: z.string().min(1).max(32).optional(),
    template: z.enum(TEMPLATE_IDS),
    slots: z.array(z.strictObject({ photoId: id.transform(asPhotoId) })),
    messageIds: z.array(id.transform(asGuestbookEntryId)).optional(),
    chapter: count.optional(),
    circled: z.array(id.transform(asPhotoId)).optional(),
    empties: z.array(z.number().int().min(1)).optional(),
    // Spec 49.
    missionId: id.transform(asMissionId).optional(),
  })
  .superRefine((page, context) => {
    // A mission page says which mission it is about; no other page does.
    const mission = page.template === 'missionOpen' || page.template === 'missionSheet'
    if (mission !== (page.missionId !== undefined)) {
      context.addIssue({ code: 'custom', path: ['missionId'], message: 'missionId' })
    }
  })

const planChapterShape = {
  index: count,
  startMs: z.number().int(),
  endMs: z.number().int(),
  photoCount: count,
  title: z.strictObject({
    weekday: z.number().int().min(0).max(6).nullable(),
    moment: z.enum(['morning', 'afternoon', 'evening', 'night']),
    continued: z.boolean(),
  }),
  // Spec 47: the id of a programme moment (eight hex characters), never its words.
  programmeMomentId: z
    .string()
    .regex(/^[0-9a-f]{8}$/)
    .optional(),
  firstPage: z.number().int().min(1),
}

/**
 * The plan: ids and numbers, nothing a guest wrote. Anything else, or any other key, is refused
 * at both ends, so a plan can never smuggle text into the table or out of it.
 */
export const bookPlanSchema: z.ZodType<BookPlan, unknown> = z
  .object({
    chapters: z.array(z.strictObject(planChapterShape)),
    pages: z.array(planPageSchema),
    selectedCount: count,
    counts: z.strictObject({
      photos: count,
      photographers: count,
      hearts: count,
      messages: count,
      voices: count,
      videos: count,
    }),
    includedMessages: count,
    extraMessages: count,
    hearts: z.record(id, count),
    photographers: z.array(z.strictObject({ guestId: id.transform(asGuestId), photoCount: count })),
    favouritesPage: z.number().int().min(1).nullable(),
    guestbookPage: z.number().int().min(1).nullable(),
    // Spec 49: counts and ids only.
    histogram: z.array(count).max(2000).optional(),
    histogramStart: z.number().int().min(0).optional(),
    missionChapters: z
      .array(
        z.strictObject({
          missionId: id.transform(asMissionId),
          firstPage: z.number().int().min(1),
          answers: count,
        }),
      )
      .max(50)
      .optional(),
  })
  .strict()

// ---------------------------------------------------------------------------------------------------------------
// Spec 47: the host's draft. Strict at every level, with the limits of 4.2.

/** A text of the host: not empty (an empty text is a deleted key), at most `max` characters (code points). */
const hostText = (max: number) =>
  z.string().refine((text) => text.trim() !== '' && characterCount(text) <= max)
const optionalText = (max: number) => z.string().refine((text) => characterCount(text) <= max)
const unit = z.number().min(0).max(1)

const bookCaptionEditSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('hidden') }),
  z.strictObject({ mode: z.literal('own'), text: hostText(BOOK_EDIT_LIMITS.caption) }),
])
const focalSchema = z.strictObject({
  x: unit,
  y: unit,
  /** 1 to 3; absent = 1 (no zoom). */
  zoom: z.number().min(1).max(3).optional(),
})

const bookEditsShape = {
  texts: z.strictObject({
    title: hostText(BOOK_EDIT_LIMITS.title).optional(),
    subtitle: hostText(BOOK_EDIT_LIMITS.subtitle).optional(),
    back: hostText(BOOK_EDIT_LIMITS.back).optional(),
    thanksTitle: hostText(BOOK_EDIT_LIMITS.thanksTitle).optional(),
    endNote: hostText(BOOK_EDIT_LIMITS.endNote).optional(),
  }),
  dedication: z
    .strictObject({
      text: hostText(BOOK_EDIT_LIMITS.dedicationText),
      signature: optionalText(BOOK_EDIT_LIMITS.dedicationSignature),
    })
    .nullable(),
  chapters: z.record(
    z.string().regex(/^\d{1,3}$/),
    z.strictObject({
      title: hostText(BOOK_EDIT_LIMITS.chapterTitle).optional(),
      subtitle: hostText(BOOK_EDIT_LIMITS.chapterSubtitle).optional(),
    }),
  ),
  captions: z.record(id, bookCaptionEditSchema),
  removedPhotos: z.array(id.transform(asPhotoId)).max(5000),
  coverPhoto: id.transform(asPhotoId).nullable(),
  focal: z.record(id, focalSchema),
  guestbook: z.strictObject({
    excluded: z.array(id.transform(asGuestbookEntryId)).max(5000),
    quote: id.transform(asGuestbookEntryId).nullable(),
  }),
  // Spec 49: absent in a draft stored before it (see `bookEditsSchema`).
  hiddenMissions: z.array(id.transform(asMissionId)).max(200),
  textPages: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(32),
        chapter: count.nullable(),
        title: optionalText(BOOK_EDIT_LIMITS.textPageTitle),
        text: optionalText(BOOK_EDIT_LIMITS.textPageText),
      }),
    )
    .max(BOOK_MAX_TEXT_PAGES),
}

/** The schema of one key of `BookEdits`, optional: an undo carries only the keys it changes. */
const bookEditsPartial = (key: keyof BookEdits) => (bookEditsShape[key] as z.ZodType).optional()

export const bookEditsSchema = z.strictObject({
  ...bookEditsShape,
  hiddenMissions: bookEditsShape.hiddenMissions.default([]),
}) as unknown as z.ZodType<BookEdits, unknown>

/** The points of the proof the host left as they are (4.7). */
export const bookProofAcksSchema: z.ZodType<readonly string[], unknown> = z
  .array(z.string().min(1).max(600))
  .max(1000)

/** The points of the proof the book itself raised (`key` and a page id: never an id of guest content). */
export const bookNoticesSchema: z.ZodType<readonly BookNotice[], unknown> = z
  .array(
    z.strictObject({
      key: z.string().min(1).max(100),
      kind: z.enum(['pageRefreshed', 'coverReset', 'photoRemoved']),
      pageId: z.string().min(1).max(32).optional(),
    }),
  )
  .max(1000)

/** An instant a photograph can have (ms, up to the year 9999): the hours of a chapter are drawn from it. */
const instant = z.number().int().min(0).max(253_402_300_799_999)
const pageRef = z.string().min(1).max(32)
const slotRef = z.strictObject({ page: pageRef, slot: z.number().int().min(0).max(35) })
const photoId = id.transform(asPhotoId)
const messageId = id.transform(asGuestbookEntryId)

/** One operation on a draft (4.4): what `POST …/book/draft/edits` takes, and what an undo carries back. */
export const bookEditSchema: z.ZodType<BookEdit, unknown> = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('setText'),
    key: z.enum(BOOK_TEXT_KEYS),
    text: z.string().max(2000).nullable(),
  }),
  z.strictObject({
    op: z.literal('setChapterText'),
    chapter: count,
    field: z.enum(['title', 'subtitle']),
    text: z.string().max(2000).nullable(),
    opening: pageRef.optional(),
  }),
  z.strictObject({
    op: z.literal('setDedication'),
    value: z
      .strictObject({ text: z.string().max(2000), signature: z.string().max(2000) })
      .nullable(),
    // One before each opening and each mission, and one before the thanks.
    blanks: z
      .array(z.strictObject({ id: pageRef, before: pageRef }))
      .max(MAX_CHAPTERS + MISSION_MAX_CHAPTERS + 1)
      .optional(),
  }),
  z.strictObject({
    op: z.literal('setTextPage'),
    id: pageRef,
    title: z.string().max(2000),
    text: z.string().max(4000),
  }),
  z.strictObject({
    op: z.literal('setCaption'),
    photoId,
    caption: z
      .discriminatedUnion('mode', [
        z.strictObject({ mode: z.literal('hidden') }),
        z.strictObject({ mode: z.literal('own'), text: z.string().max(2000) }),
      ])
      .nullable(),
  }),
  z.strictObject({ op: z.literal('setFocal'), photoId, focal: focalSchema.nullable() }),
  z.strictObject({ op: z.literal('setGuestbook'), messageId, included: z.boolean() }),
  z.strictObject({ op: z.literal('setQuote'), messageId: messageId.nullable() }),
  z.strictObject({ op: z.literal('swapSlots'), a: slotRef, b: slotRef }),
  z.strictObject({
    op: z.literal('replacePhoto'),
    page: pageRef,
    slot: z.number().int().min(0).max(35),
    photoId,
  }),
  z.strictObject({ op: z.literal('removePhoto'), photoId }),
  z.strictObject({ op: z.literal('restorePhoto'), photoId }),
  z.strictObject({ op: z.literal('setTemplate'), page: pageRef, template: z.enum(TEMPLATE_IDS) }),
  z.strictObject({ op: z.literal('setCover'), photoId: photoId.nullable() }),
  z.strictObject({
    op: z.literal('addPhotoPage'),
    after: pageRef,
    photoIds: z.array(photoId).min(1).max(60),
  }),
  z.strictObject({
    op: z.literal('addTextPage'),
    chapter: z.number().int().min(0).max(7).nullable(),
  }),
  z.strictObject({ op: z.literal('deletePage'), page: pageRef }),
  z.strictObject({ op: z.literal('resetPage'), page: pageRef }),
  z.strictObject({ op: z.literal('restoreMission'), missionId: id.transform(asMissionId) }),
  z.strictObject({
    op: z.literal('ackProof'),
    key: z.string().min(1).max(600),
    acked: z.boolean().optional(),
  }),
  z.strictObject({
    op: z.literal('restore'),
    after: pageRef.nullable(),
    replace: z.array(pageRef).max(500),
    pages: z.array(planPageSchema.required({ id: true })).max(500),
    // The partial `edits` of an undo: the same keys, strict.
    edits: z.strictObject({
      texts: bookEditsPartial('texts'),
      dedication: bookEditsPartial('dedication'),
      chapters: bookEditsPartial('chapters'),
      captions: bookEditsPartial('captions'),
      coverPhoto: bookEditsPartial('coverPhoto'),
      focal: bookEditsPartial('focal'),
      guestbook: bookEditsPartial('guestbook'),
      textPages: bookEditsPartial('textPages'),
      hiddenMissions: bookEditsPartial('hiddenMissions'),
    }),
    chapters: z
      .array(z.strictObject({ ...planChapterShape, startMs: instant, endMs: instant }))
      .max(MAX_CHAPTERS)
      .optional(),
    openings: z.array(pageRef).max(MAX_CHAPTERS).optional(),
    removed: z.strictObject({
      added: z.array(photoId).max(5000),
      dropped: z.array(photoId).max(5000),
    }),
  }),
]) as unknown as z.ZodType<BookEdit, unknown>
