import type { EventLanguage } from '../events/eventLanguage'
import type { PhotoId } from '../shared/ids'
import { BOOK_EDIT_LIMITS, type BookEdits, type BookFocal } from './bookDraft'
import { chapterNameText, chapterSubtitleText, type PlanChapter } from './bookChapters'
import type { ProgrammeLabels } from './bookProgramme'
import type { BookOptionsV2 } from './bookOptionsV2'
import type { PlanPage } from './bookPlan'
import { pdfSafeText } from './pdfSafeText'

/**
 * Spec 47, 4.2 and 4.9: what the host wrote, as the renderer and the preview read it. Every text has gone through `pdfSafeText`
 * (the host's words are drawn like the guests': never a box where a glyph is missing); a missing entry is "automatic".
 */
export interface BookHostTexts {
  /** The fourth of the printer cover. */
  readonly back: string | null
  /** Replaces "Merci à nos N photographes"; the names stay automatic, without counts (spec 53, P8). */
  readonly thanksTitle: string | null
  /** The line of the last page, above the mention. */
  readonly endNote: string | null
  readonly dedication: { readonly text: string; readonly signature: string } | null
  /** By the id of the page. */
  readonly textPages: Readonly<Record<string, { readonly title: string; readonly text: string }>>
  /** By the index of the chapter. */
  readonly chapters: Readonly<
    Record<number, { readonly title?: string; readonly subtitle?: string }>
  >
  /** The centre of the crop the host chose, by photograph (0 to 1). */
  readonly focal: Readonly<Record<string, BookFocal>>
}

const safe = (text: string | undefined, max: number): string | null => {
  if (text === undefined) return null
  const drawable = pdfSafeText(text, max)
  return drawable === '' ? null : drawable
}

/** The host's texts of a draft, ready to draw. */
export const hostTextsOf = (edits: BookEdits): BookHostTexts => {
  const chapters: Record<number, { title?: string; subtitle?: string }> = {}
  for (const [index, value] of Object.entries(edits.chapters)) {
    const title = safe(value.title, BOOK_EDIT_LIMITS.chapterTitle)
    const subtitle = safe(value.subtitle, BOOK_EDIT_LIMITS.chapterSubtitle)
    if (title !== null || subtitle !== null) {
      chapters[Number(index)] = {
        ...(title === null ? {} : { title }),
        ...(subtitle === null ? {} : { subtitle }),
      }
    }
  }
  const textPages: Record<string, { title: string; text: string }> = {}
  for (const page of edits.textPages) {
    textPages[page.id] = {
      title: pdfSafeText(page.title, BOOK_EDIT_LIMITS.textPageTitle),
      text: pdfSafeText(page.text, BOOK_EDIT_LIMITS.textPageText),
    }
  }
  return {
    back: safe(edits.texts.back, BOOK_EDIT_LIMITS.back),
    thanksTitle: safe(edits.texts.thanksTitle, BOOK_EDIT_LIMITS.thanksTitle),
    endNote: safe(edits.texts.endNote, BOOK_EDIT_LIMITS.endNote),
    dedication:
      edits.dedication === null
        ? null
        : {
            text: pdfSafeText(edits.dedication.text, BOOK_EDIT_LIMITS.dedicationText),
            signature: pdfSafeText(
              edits.dedication.signature,
              BOOK_EDIT_LIMITS.dedicationSignature,
            ),
          },
    textPages,
    chapters,
    focal: edits.focal,
  }
}

/**
 * The title and the subtitle that are printed (4.2, "one source per text"): the host's text over `options`'. The
 * subtitle is `''` when neither has one; the date of the first photograph then fills in, as it always did.
 */
export const effectiveCoverTexts = (
  options: Pick<BookOptionsV2, 'title' | 'subtitle'>,
  edits: Pick<BookEdits, 'texts'>,
): { readonly title: string; readonly subtitle: string } => ({
  title: edits.texts.title ?? options.title,
  subtitle: edits.texts.subtitle ?? options.subtitle,
})

/** A chapter's title: the host's over the programme's label over the automatic one (the moment of the day). */
export const chapterTitleWith = (
  chapter: Pick<PlanChapter, 'index' | 'title' | 'programmeMomentId'>,
  language: EventLanguage,
  host: BookHostTexts | undefined,
  programme?: ProgrammeLabels,
): string => host?.chapters[chapter.index]?.title ?? chapterNameText(chapter, language, programme)

/**
 * A chapter's subtitle: the host's over the automatic one (the hours, the programme's place and the count). The place
 * goes in only when the host did not write the subtitle.
 */
export const chapterSubtitleWith = (
  chapter: Pick<PlanChapter, 'index' | 'startMs' | 'endMs' | 'photoCount' | 'programmeMomentId'>,
  timeZone: string,
  language: EventLanguage,
  host: BookHostTexts | undefined,
  programme?: ProgrammeLabels,
): string =>
  host?.chapters[chapter.index]?.subtitle ??
  chapterSubtitleText(chapter, timeZone, language, programme)

/** The centre of a photograph's crop, `null` when the host chose none. */
export const focalOf = (host: BookHostTexts | undefined, id: PhotoId): BookFocal | null =>
  host?.focal[id] ?? null

/** The words of a `dedication` page, `null` for any other page or a book with none. */
export const dedicationOf = (
  page: Pick<PlanPage, 'template'>,
  host: BookHostTexts | undefined,
): BookHostTexts['dedication'] =>
  page.template === 'dedication' ? (host?.dedication ?? null) : null

/** The words of a `textPage`, found by the id of the page. */
export const textPageOf = (
  page: Pick<PlanPage, 'template' | 'id'>,
  host: BookHostTexts | undefined,
): BookHostTexts['textPages'][string] | null =>
  page.template === 'textPage' ? (host?.textPages[page.id ?? ''] ?? null) : null
