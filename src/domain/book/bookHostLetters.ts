import type { BookDraft, BookFacts } from './bookDraft'
import { idOf } from './bookDraft'
import { effectiveCoverTexts, type PrintedChapterTexts } from './bookHostTexts'
import { printsMissionBeside } from './bookMissionPrint'
import type { PlanPage } from './bookPlan'
import { BOOK_STYLE_DEFS } from './bookStyles'
import type { PhotoId } from '../shared/ids'
import { dropsLetters } from './pdfSafeText'

/** A text of the host's that loses letters in print: the name the proof gives it, and what tells two states of it apart. */
export interface HostTextLosingLetters {
  readonly textKey: string
  readonly content: string
  /** For a text that no field of the draft holds: the page that prints it. */
  readonly pageId?: string | undefined
}

/**
 * Every text the host wrote that the book prints and the fonts do not carry in full: the draft's own texts, then the
 * words of the missions and of the invitation's programme, which are written elsewhere. A text the plan prints nowhere
 * is not named.
 */
export const hostTextsLosingLetters = (
  draft: Pick<BookDraft, 'options' | 'plan' | 'edits'>,
  facts: Pick<BookFacts, 'photos' | 'missions' | 'momentsLosingLetters'>,
  printed: readonly PrintedChapterTexts[],
): readonly HostTextLosingLetters[] => {
  const { options, plan, edits } = draft
  const found: HostTextLosingLetters[] = []
  const written = (textKey: string, text: string | undefined): void => {
    if (text !== undefined && dropsLetters(text)) found.push({ textKey, content: text })
  }
  const has = (template: PlanPage['template']): boolean =>
    plan.pages.some((page) => page.template === template)

  const cover = effectiveCoverTexts(options, edits)
  // An emptied title gives way to the options' one, as in print.
  written('title', cover.title.trim() === '' ? options.title : cover.title)
  written('subtitle', cover.subtitle)
  // Only the printer's cover draws the back's words.
  if (options.printVersion) written('back', edits.texts.back)
  if (has('thanks')) written('thanksTitle', edits.texts.thanksTitle)
  if (has('end')) written('endNote', edits.texts.endNote)
  written('dedication', edits.dedication?.text)
  written('dedicationSignature', edits.dedication?.signature)
  for (const page of edits.textPages) {
    written(`textPageTitle:${page.id}`, page.title)
    written(`textPage:${page.id}`, page.text)
  }
  for (const [index, texts] of Object.entries(edits.chapters)) {
    if (printed[Number(index)]?.title === true) written(`chapter:${index}:title`, texts.title)
    if (printed[Number(index)]?.subtitle === true) {
      written(`chapter:${index}:subtitle`, texts.subtitle)
    }
  }

  const style = BOOK_STYLE_DEFS[options.style]
  const captioned = (photoId: PhotoId): boolean => {
    const own = edits.captions[photoId]
    if (own !== undefined) return own.mode === 'own' && own.text.trim() !== ''
    return options.showCaptions && facts.photos.get(photoId)?.hasCaption === true
  }
  for (const [missionId, mission] of facts.missions) {
    if (mission.promptLosesLetters !== true) continue
    const answers = new Set(mission.answers)
    const page =
      plan.pages.find((candidate) => candidate.missionId === missionId) ??
      plan.pages.find((candidate) =>
        candidate.slots.some(
          ({ photoId }) =>
            answers.has(photoId) &&
            printsMissionBeside(style, candidate.template, captioned(photoId)),
        ),
      )
    if (page !== undefined) {
      found.push({ textKey: 'mission', content: missionId, pageId: idOf(page) })
    }
  }

  for (const chapter of plan.chapters) {
    const id = chapter.programmeMomentId
    const lost = id === undefined ? undefined : facts.momentsLosingLetters?.get(id)
    if (id === undefined || lost === undefined) continue
    const own = edits.chapters[chapter.index]
    const pageId = plan.pages.find((page) => (page.chapter ?? 0) === chapter.index)?.id
    const moment = (field: 'label' | 'place'): void => {
      found.push({ textKey: `programme:${chapter.index}:${field}`, content: id, pageId })
    }
    // The label titles the chapter and the place goes in its subtitle, unless the host wrote their own.
    if (lost.label && printed[chapter.index]?.title === true && own?.title === undefined) {
      moment('label')
    }
    if (lost.place && printed[chapter.index]?.subtitle === true && own?.subtitle === undefined) {
      moment('place')
    }
  }
  return found
}
