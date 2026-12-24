import { guestbookLayoutOf, guestbookObjectOf } from './bookGuestbook'
import { canonicalJson, repairDraft } from './bookEditPlan'
import { factsOf, withPageIds, type BookDraft } from './bookDraft'
import type { BookInput } from './bookInput'
import type { BookOptionsV2 } from './bookOptionsV2'
import { composeBook, type PlanPage } from './bookPlan'
import { openerLayoutOf, resolveStyleDef } from './bookStyleResolve'
import { templateFits, templatesFor } from './bookEditPlan'

/** What a change of settings costs the host, said before it is done (4.6). */
export interface RecomposeReport {
  /** The chapters (by their index in the old book) whose titles written by the host are lost. */
  readonly lostChapterTitles: readonly number[]
  /** The pages the host arranged by hand, which are made again. */
  readonly rearrangedPages: number
  /** The plan was kept as it is: only the drawing changes. */
  readonly planKept: boolean
}

export interface RecomposeResult {
  readonly draft: BookDraft
  readonly report: RecomposeReport
}

/** The part of a page that makes it the same page, whatever its id. */
const contentOf = (page: PlanPage): string => {
  const { id: _id, ...rest } = page
  return canonicalJson(rest)
}

const overridesOf = (draft: BookDraft) => ({
  excludePhotos: draft.edits.removedPhotos,
  excludeMessages: draft.edits.guestbook.excluded,
  quote: draft.edits.guestbook.quote,
  hiddenMissions: draft.edits.hiddenMissions,
})

/** The pages of the draft that a fresh composition of its own settings would not have made: the host's work. */
const arrangedByHand = (draft: BookDraft, input: BookInput): number => {
  const fresh = new Map<string, number>()
  for (const page of composeBook(input, draft.options, overridesOf(draft)).pages) {
    const key = contentOf(page)
    fresh.set(key, (fresh.get(key) ?? 0) + 1)
  }
  let arranged = 0
  for (const page of draft.plan.pages) {
    const key = contentOf(page)
    const left = fresh.get(key) ?? 0
    if (left > 0) fresh.set(key, left - 1)
    else arranged += 1
  }
  return arranged
}

/** The settings the plan depends on: the others (language, names, printing) are drawn, never composed. */
const planKey = (options: BookOptionsV2): string =>
  canonicalJson({
    selection: options.selection,
    includeGuestbook: options.includeGuestbook,
    timeZone: options.timeZone,
    emptyCases: options.emptyCases,
    // The plan changes with the layout an opener asks for, not with its drawing (`hour` and `centered` compose alike).
    opener: openerLayoutOf(resolveStyleDef(options.style, options).chapterOpener),
    endpapers: options.endpapers ?? 'none',
    missions: options.missions,
    timeline: options.timeline === true,
    // `auto` is the absent option: the same pages.
    guestbook:
      guestbookLayoutOf(guestbookObjectOf(options.style, options.guestbook))?.object ?? 'looks',
  })

/**
 * Can the plan stay as it is under `next`? Only when the style is the only change and every page keeps a template the
 * new style allows: the same kind of opening, and for the pages of photographs a template that fits.
 */
const staysValid = (draft: BookDraft, next: BookOptionsV2, input: BookInput): boolean => {
  const { options } = draft
  const [was, will] = [resolveStyleDef(options.style, options), resolveStyleDef(next.style, next)]
  const sameOptions = planKey(options) === planKey(next)
  if (
    !sameOptions ||
    openerLayoutOf(was.chapterOpener) !== openerLayoutOf(will.chapterOpener) ||
    was.wide !== will.wide ||
    was.heroPages !== will.heroPages
  ) {
    return false
  }
  const facts = factsOf(input)
  const asNew: BookDraft = { ...draft, options: next }
  return draft.plan.pages.every((page) => {
    const ids = page.slots.map((slot) => slot.photoId)
    if (page.chapter !== undefined || ids.length === 0) return true
    if (
      page.template === 'contactSheet' ||
      // The composed double page: never offered by `templatesFor`, and both styles have it (`heroPages` is the same).
      page.template === 'bleedSpread' ||
      page.template === 'sticker6' ||
      page.template === 'favourites' ||
      page.template === 'missionOpen' ||
      page.template === 'missionSheet'
    ) {
      return true
    }
    return (
      templatesFor(asNew, ids.length).includes(page.template) &&
      templateFits(asNew, page.template, ids, facts)
    )
  })
}

/**
 * New settings for a draft (4.6). The style alone changes only the drawing when the pages stay valid; otherwise the book
 * is composed again with what the host decided kept as it was (photographs taken out, messages unticked, the quote), and the
 * host's texts, captions, focal points, cover and dedication put back. The pages arranged by hand are made again.
 */
export const recompose = (
  draft: BookDraft,
  next: BookOptionsV2,
  input: BookInput,
): RecomposeResult => {
  if (staysValid(draft, next, input)) {
    return {
      draft: { ...draft, options: next },
      report: { lostChapterTitles: [], rearrangedPages: 0, planKept: true },
    }
  }
  const { plan, pageSeq } = withPageIds(composeBook(input, next, overridesOf(draft)), draft.pageSeq)
  const chapters = Object.fromEntries(
    Object.entries(draft.edits.chapters).filter(([index]) => Number(index) < plan.chapters.length),
  )
  const recomposed = repairDraft(
    { ...draft, options: next, plan, pageSeq, edits: { ...draft.edits, chapters }, notices: [] },
    factsOf(input),
  )
  return {
    draft: recomposed,
    report: {
      lostChapterTitles: Object.keys(draft.edits.chapters)
        .map(Number)
        .filter((index) => index >= plan.chapters.length),
      rearrangedPages: arrangedByHand(draft, input),
      planKept: false,
    },
  }
}
