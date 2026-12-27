import type { EventLanguage } from '../events/eventLanguage'
import type { PhotoId } from '../shared/ids'
import { BOOK_EDIT_LIMITS, type BookEdits, type BookFocal } from './bookDraft'
import { chapterNameText, chapterSubtitleText, type PlanChapter } from './bookChapters'
import type { ProgrammeLabels } from './bookProgramme'
import type { BookOptionsV2 } from './bookOptionsV2'
import type { BookPlan, PlanPage } from './bookPlan'
import type { BookStyleDef } from './bookStyles'
import { pdfSafeParagraphs, pdfSafeText } from './pdfSafeText'

/**
 * Spec 47, 4.2 and 4.9: what the host wrote, as the renderer and the preview read it. Every text has gone through `pdfSafeText`
 * (the host's words are drawn like the guests': never a box where a glyph is missing); a missing entry is "automatic".
 * The dedication, the added pages and the closing words keep their line breaks; every other text is one line.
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

const safe = (
  text: string | undefined,
  max: number,
  clean: (raw: string, maxLength: number) => string = pdfSafeText,
): string | null => {
  if (text === undefined) return null
  const drawable = clean(text, max)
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
      text: pdfSafeParagraphs(page.text, BOOK_EDIT_LIMITS.textPageText),
    }
  }
  return {
    back: safe(edits.texts.back, BOOK_EDIT_LIMITS.back),
    thanksTitle: safe(edits.texts.thanksTitle, BOOK_EDIT_LIMITS.thanksTitle),
    endNote: safe(edits.texts.endNote, BOOK_EDIT_LIMITS.endNote, pdfSafeParagraphs),
    dedication:
      edits.dedication === null
        ? null
        : {
            text: pdfSafeParagraphs(edits.dedication.text, BOOK_EDIT_LIMITS.dedicationText),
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
 * A text of the draft as the book draws it, by the key the proof names it by: what the measure must read, so that it
 * counts the lines the PDF sets. The same line rules as `hostTextsOf`.
 */
export const drawnTextOf = (key: string, raw: string): string =>
  key === 'endNote' || key === 'dedication' || key.startsWith('textPage:')
    ? pdfSafeParagraphs(raw, Number.POSITIVE_INFINITY)
    : pdfSafeText(raw, Number.POSITIVE_INFINITY)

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

/** Which of a chapter's two texts a book of this plan and style prints somewhere. */
export interface PrintedChapterTexts {
  readonly title: boolean
  readonly subtitle: boolean
}

/**
 * One entry a chapter, in the order of `plan.chapters`. A chapter is named, with its subtitle, by its opening page (or
 * the double page that stands for it) and by La Gazette's front page; its title alone by the contents page and by a
 * contact sheet. A book of one part has no opening and no contents: in most styles neither text is printed.
 */
export const printedChapterTextsOf = (
  plan: Pick<BookPlan, 'pages' | 'chapters'>,
  style: Pick<BookStyleDef, 'cover'>,
): readonly PrintedChapterTexts[] => {
  const contents = plan.pages.some((page) => page.template === 'contents')
  return plan.chapters.map((chapter) => {
    const on = (...templates: readonly PlanPage['template'][]): boolean =>
      plan.pages.some(
        (page) => (page.chapter ?? 0) === chapter.index && templates.includes(page.template),
      )
    const opened = style.cover === 'masthead' || on('chapter', 'wide')
    return { title: opened || contents || on('contactSheet'), subtitle: opened }
  })
}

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
