import type { GuestbookEntryId, GuestId, MissionId, PhotoId } from '../shared/ids'
import { histogramOf } from './bookCurve'
import { sharpAt } from './bookClosing'
import { takesFullPage, takesSpread } from './bookHeroPage'
import { matchProgramme } from './bookProgramme'
import { chapterTitles, splitIntoRanges, type PlanChapter } from './bookChapters'
import {
  byArrival,
  orientationOf,
  type BookCounts,
  type BookInput,
  type BookMessage,
  type BookPhoto,
} from './bookInput'
import { endpaperLeaves } from './bookEndpapers'
import { guestbookLayoutOf, guestbookObjectOf, messagePagesFor } from './bookGuestbook'
import { BOOK_MAX_MESSAGES } from './bookLimits'
import { selectMissionPairs } from './bookMissions'
import type { BookOptionsV2 } from './bookOptionsV2'
import { byProminence, byQuality, findBursts, photoScore, selectPhotos } from './bookSelection'
import { isContained, slotBoxMm, slotForStyle } from './bookSlots'
import { resolveStyleDef } from './bookStyleResolve'
import { COLLECTION_TOKENS, PLANCHE_TOKENS, type BookStyleDef } from './bookStyles'
import {
  BOOK_TEMPLATES,
  PHOTO_PAGE_TEMPLATES,
  cropCeilingFor,
  cropLoss,
  pageCountOf,
  withinCropCeiling,
  type TemplateId,
} from './bookTemplates'

export type { PlanChapter }

export interface PlanSlot {
  readonly photoId: PhotoId
}

/** A page of the book, ids only. `slots` follow the order of the template's own slots. */
export interface PlanPage {
  /** Spec 47: only a draft names its pages (`withPageIds`); `composeBook` never does. */
  readonly id?: string | undefined
  readonly template: TemplateId
  readonly slots: readonly PlanSlot[]
  readonly messageIds?: readonly GuestbookEntryId[] | undefined
  /** The chapter an opening page belongs to. */
  readonly chapter?: number | undefined
  /** On a `contactSheet`: the views circled in pencil, which the pages after it enlarge (spec 46, 7.2). */
  readonly circled?: readonly PhotoId[] | undefined
  /**
   * On a `sticker6`: the numbers (`photoNumbers`) of the cases left empty because the selection did not keep that photograph
   * (spec 46, 7.4). The page's cells are its photographs and these numbers, in number order.
   */
  readonly empties?: readonly number[] | undefined
  /** Spec 49, on a `missionOpen` and a `missionSheet`: the mission the pair is about (its words are read at drawing). */
  readonly missionId?: MissionId | undefined
}

export interface PlanPhotographer {
  readonly guestId: GuestId
  readonly photoCount: number
}

/**
 * The book before any pixel: what `composeBook` decides and what an editor will later change.
 * Ids and numbers only; texts are read again when the pages are drawn.
 */
export interface BookPlan {
  readonly chapters: readonly PlanChapter[]
  readonly pages: readonly PlanPage[]
  readonly selectedCount: number
  /** The evening in numbers, frozen at the first pass. */
  readonly counts: BookCounts
  readonly includedMessages: number
  /**
   * Written messages left in the album export: they did not fit the ceiling. 0 when the guest book is
   * off (the book says nothing about messages then).
   */
  readonly extraMessages: number
  /** Hearts of the retained photographs, frozen; photographs with none are absent. */
  readonly hearts: Readonly<Record<string, number>>
  /** The photographers of the retained photographs, most photographs first. */
  readonly photographers: readonly PlanPhotographer[]
  /** Page numbers of the two sections the contents page lists, or `null`. */
  readonly favouritesPage: number | null
  readonly guestbookPage: number | null
  /** Spec 49: photographs per quarter of an hour of the published photographs, frozen at the first pass. */
  readonly histogram?: readonly number[] | undefined
  /** Spec 49: the start of `histogram`, in ms. */
  readonly histogramStart?: number | undefined
  /** Spec 49: the mission pairs, recomputed with the plan's summary. */
  readonly missionChapters?:
    | readonly {
        readonly missionId: MissionId
        readonly firstPage: number
        readonly answers: number
      }[]
    | undefined
}

export const MESSAGE_PAGE_BUDGET = 900
export const MESSAGE_MIN_COST = 120
/** Four a page, in a 2 by 2 grid: a 500-character message is read at 9 pt or more, which six boxes could not hold. */
export const MESSAGES_PER_PAGE = 4
export const QUOTE_MIN_LENGTH = 40
export const QUOTE_MAX_LENGTH = 280
export const FAVOURITE_MIN_HEARTS = 3
export const FAVOURITES_MIN = 3
export const FAVOURITES_MAX = 5

/**
 * How a style lays photographs on pages. The default is the original rule (crop least, within the ceiling); a style that
 * mounts every photograph whole (Planche-contact's frames, Collection's stickers) is never cropped, so the ceiling does
 * not bind and only the shape is compared; Collection also stacks stickers six to a page, which may repeat.
 */
interface PageRules {
  readonly templates: Readonly<Record<number, readonly TemplateId[]>>
  /** Is a photograph contained whole in its slot (no crop ceiling)? */
  readonly contained: boolean
  /** The templates that may follow themselves. */
  readonly repeat: readonly TemplateId[]
  /** The page sizes to try for this run of photographs, in order of preference. */
  readonly sizes: (run: readonly BookPhoto[], remaining: number, bigRun: number) => number[]
}

const DEFAULT_RULES: PageRules = {
  templates: PHOTO_PAGE_TEMPLATES,
  contained: false,
  repeat: [],
  sizes: (run, remaining, bigRun) => {
    if (bigRun >= 2 && run.slice(0, 2).some((photo) => photoScore(photo) > 0)) return [2]
    return remaining >= 12 ? [3, 2, 4, 6] : [3, 2, 4]
  },
}

const COLLECTION_RULES: PageRules = {
  templates: { ...PHOTO_PAGE_TEMPLATES, 4: ['grid4'], 6: ['sticker6'] },
  contained: true,
  repeat: ['sticker6', 'grid4'],
  sizes: (_run, remaining) => (remaining >= COLLECTION_TOKENS.cells ? [6, 4, 3, 2] : [4, 3, 2]),
}

const PLANCHE_RULES: PageRules = { ...DEFAULT_RULES, contained: true }

const rulesOf = (style: BookStyleDef): PageRules => {
  if (style.mount === 'sticker') return COLLECTION_RULES
  if (style.mount === 'frame' || style.mount === 'whiteFrame') return PLANCHE_RULES
  return DEFAULT_RULES
}

/** A group of photographs that stays on one page: a lone photograph or a burst chunk. */
interface Unit {
  readonly photos: readonly BookPhoto[]
}

/** The sizes a burst is cut into so each piece has a page of its own (2, 3, 4 or 6 photographs). */
export const chunkBurst = (size: number): number[] => {
  const sizes: number[] = []
  let left = size
  while (left >= 8) {
    sizes.push(6)
    left -= 6
  }
  if (left === 7) sizes.push(4, 3)
  else if (left === 5) sizes.push(3, 2)
  else sizes.push(left)
  return sizes
}

const makeUnits = (photos: readonly BookPhoto[]): Unit[] => {
  const burstOf = new Map<BookPhoto, readonly BookPhoto[]>()
  for (const burst of findBursts(photos)) for (const photo of burst) burstOf.set(photo, burst)
  const units: Unit[] = []
  for (const photo of photos) {
    const burst = burstOf.get(photo)
    if (burst === undefined) units.push({ photos: [photo] })
    else if (burst[0] === photo) {
      let from = 0
      for (const size of chunkBurst(burst.length)) {
        units.push({ photos: burst.slice(from, from + size) })
        from += size
      }
    }
  }
  return units
}

interface Placed {
  readonly template: TemplateId
  readonly photos: readonly BookPhoto[]
}

/** The photographs in the order of the template's slots: the hero slot gets the most prominent one. */
const placePhotos = (template: TemplateId, photos: readonly BookPhoto[]): readonly BookPhoto[] => {
  const slots = BOOK_TEMPLATES[template].slots
  const heroAt = slots.findIndex((slot) => slot.role === 'hero')
  if (heroAt === -1) return photos
  const best = [...photos].sort(byProminence)[0]!
  const others = photos.filter((photo) => photo !== best)
  let next = 0
  return slots.map((_, index) => (index === heroAt ? best : others[next++]!))
}

const totalLoss = (
  template: TemplateId,
  placed: readonly BookPhoto[],
  contained: boolean,
): number | null => {
  const { slots, span } = BOOK_TEMPLATES[template]
  let total = 0
  for (let i = 0; i < placed.length; i += 1) {
    const loss = cropLoss(placed[i]!, slots[i]!, span)
    if (!contained && !withinCropCeiling(loss)) return null
    total += loss
  }
  return total
}

/** The page of 2 or more photographs that crops them least, never repeating the previous page. */
const bestMultiPage = (
  photos: readonly BookPhoto[],
  previous: TemplateId | null,
  rules: PageRules,
): Placed | null => {
  let best: Placed | null = null
  let bestLoss = Infinity
  for (const template of rules.templates[photos.length]!) {
    if (template === previous && !rules.repeat.includes(template)) continue
    const placed = placePhotos(template, photos)
    const loss = totalLoss(template, placed, rules.contained)
    if (loss !== null && loss < bestLoss) {
      best = { template, photos: placed }
      bestLoss = loss
    }
  }
  return best
}

/** Would the proof say nothing of this photograph on this template's first place, in this style? */
const printsSharpOn = (style: BookStyleDef, template: TemplateId, photo: BookPhoto): boolean => {
  const slot = slotForStyle(style, template, 0)
  const contained = isContained(style, template, slot)
  return sharpAt(photo, slotBoxMm(template, slot), contained, BOOK_TEMPLATES[template].span)
}

/** May the book itself give this photograph a `full` page: under the style's crop ceiling, and sharp there. */
type TakesFull = (photo: BookPhoto) => boolean

const takesFullOf =
  (style: BookStyleDef): TakesFull =>
  (photo) =>
    withinCropCeiling(
      cropLoss(photo, BOOK_TEMPLATES.full.slots[0]!, 1),
      cropCeilingFor('full', style.fullBleed),
    ) &&
    // Classique's `full` is drawn as a `single`: not a whole page, so nothing more is asked of it.
    (style.fullTemplate === 'single' || printsSharpOn(style, 'full', photo))

/** May the book itself lead a chapter with this photograph on a page of this template? A repair asks what the composition asks. */
export const takesLead = (style: BookStyleDef, template: TemplateId): TakesFull => {
  switch (template) {
    case 'bleedPage':
      return takesFullPage
    case 'bleedSpread':
      return takesSpread
    case 'full':
      return takesFullOf(style)
    case 'wide':
      return (photo) =>
        orientationOf(photo) === 'landscape' &&
        withinCropCeiling(cropLoss(photo, BOOK_TEMPLATES.wide.slots[0]!, 2)) &&
        printsSharpOn(style, 'wide', photo)
    default:
      return () => true
  }
}

/** A page for one photograph: `single` (never cropped) or `full` when it may and the page wants one. */
const singlePage = (
  photo: BookPhoto,
  previous: TemplateId | null,
  takesFull: TakesFull,
): Placed => {
  const fits = takesFull(photo)
  const strong = photo.highlighted || photoScore(photo) > 0
  const useFull = fits && previous !== 'full' && (strong || previous === 'single')
  return { template: useFull ? 'full' : 'single', photos: [photo] }
}

const pickPage = (
  run: readonly BookPhoto[],
  remaining: number,
  previous: TemplateId | null,
  bigRun: number,
  alone: boolean,
  takesFull: TakesFull,
  rules: PageRules,
): Placed => {
  const head = run[0]!
  const sizes = alone || head.highlighted ? [] : rules.sizes(run, remaining, bigRun)
  for (const size of sizes) {
    if (size > run.length) continue
    const placed = bestMultiPage(run.slice(0, size), previous, rules)
    if (placed !== null) return placed
  }
  return singlePage(head, previous, takesFull)
}

/**
 * Pages for units in order, greedily: for the next k photographs (3, 2, 4, 6 in that order of
 * preference) the template that crops least, never the previous page's; otherwise one photograph
 * alone. A starred photograph gets a page of its own; after two pages of three or more, a page
 * of one or two if a photograph worth something is waiting; a burst goes in one block.
 * Only `single` may repeat: it is the page that always fits.
 */
const layoutPages = (
  units: readonly Unit[],
  previousTemplate: TemplateId | null,
  firstAlone: boolean,
  takesFull: TakesFull,
  rules: PageRules = DEFAULT_RULES,
): PlanPage[] => {
  const out: PlanPage[] = []
  let queue = [...units]
  let previous = previousTemplate
  let bigRun = 0
  let alone = firstAlone
  while (queue.length > 0) {
    const head = queue[0]!
    let placed: Placed | null
    let consumed: number
    if (head.photos.length > 1) {
      placed = bestMultiPage(head.photos, previous, rules)
      if (placed === null) {
        // Nothing fits the burst without cropping too much: it is read as separate photographs.
        queue = [...head.photos.map((photo) => ({ photos: [photo] })), ...queue.slice(1)]
        continue
      }
      consumed = 1
    } else {
      const run: BookPhoto[] = []
      for (const unit of queue) {
        if (unit.photos.length > 1 || run.length === 6) break
        // A starred photograph starts a page of its own, never joins the one before it.
        if (run.length > 0 && unit.photos[0]!.highlighted) break
        run.push(unit.photos[0]!)
      }
      const remaining = queue.reduce((sum, unit) => sum + unit.photos.length, 0)
      placed = pickPage(run, remaining, previous, bigRun, alone, takesFull, rules)
      consumed = placed.photos.length
    }
    alone = false
    queue = queue.slice(consumed)
    out.push({
      template: placed.template,
      slots: placed.photos.map((photo) => ({ photoId: photo.id })),
    })
    previous = placed.template
    bigRun = placed.photos.length >= 3 ? bigRun + 1 : 0
  }
  return out
}

/**
 * Spec 47: pages for photographs a draft has to place again (a page that lost a photograph, a page added from the tray),
 * in a style: a page of 2, 3, 4 or 6 with the template that crops least, a lone photograph on a `single` or `full`, and
 * anything else (5, or a set that fits no template) on pages of its own. Never more than 6 to a page.
 */
export const pagesForPhotos = (
  photos: readonly BookPhoto[],
  previous: TemplateId | null,
  style: BookStyleDef,
): PlanPage[] => {
  const rules = rulesOf(style)
  const takesFull = takesFullOf(style)
  const slotsOf = (placed: readonly BookPhoto[]): PlanSlot[] =>
    placed.map((photo) => ({ photoId: photo.id }))
  const chunks: BookPhoto[][] = []
  const sorted = [...photos].sort(byArrival)
  if (sorted.length === 5) chunks.push(sorted.slice(0, 3), sorted.slice(3))
  else if (sorted.length > 6) {
    for (let at = 0; at < sorted.length; at += 6) chunks.push(sorted.slice(at, at + 6))
  } else if (sorted.length > 0) chunks.push(sorted)
  const out: PlanPage[] = []
  let before = previous
  for (const chunk of chunks) {
    const placed = chunk.length > 1 ? bestMultiPage(chunk, before, rules) : null
    const pages =
      placed === null
        ? chunk.map((photo): PlanPage => {
            const single = singlePage(photo, before, takesFull)
            before = single.template
            return { template: single.template, slots: slotsOf([photo]) }
          })
        : [{ template: placed.template, slots: slotsOf(placed.photos) }]
    out.push(...pages)
    before = pages[pages.length - 1]!.template
  }
  return out
}

/** The messages the `messages` pages hold: at most 4 a page and 900 characters of budget. */
export const messagePages = (messages: readonly BookMessage[]): GuestbookEntryId[][] => {
  const pages: GuestbookEntryId[][] = []
  let current: GuestbookEntryId[] = []
  let used = 0
  for (const message of messages) {
    const cost = Math.max(MESSAGE_MIN_COST, Math.min(MESSAGE_PAGE_BUDGET, message.length))
    if (
      current.length > 0 &&
      (current.length === MESSAGES_PER_PAGE || used + cost > MESSAGE_PAGE_BUDGET)
    ) {
      pages.push(current)
      current = []
      used = 0
    }
    current.push(message.id)
    used += cost
  }
  if (current.length > 0) pages.push(current)
  return pages
}

/**
 * At most `size` of the items, evenly spread: every item when there are no more than `size`, else item `round(i * n / size)`
 * for `i` below `size` (a step of more than one, so no item is taken twice). Deterministic: no random number.
 */
export const regularSample = <T>(items: readonly T[], size: number): T[] =>
  items.length <= size
    ? [...items]
    : Array.from({ length: size }, (_, i) => items[Math.round((i * items.length) / size)]!)

/** The rank, from 1, of each photograph in arrival order (ties broken by id: a total order). */
export const numbersOf = (photos: readonly BookPhoto[]): Record<string, number> => {
  const numbers: Record<string, number> = {}
  ;[...photos].sort(byArrival).forEach((photo, index) => {
    numbers[photo.id] = index + 1
  })
  return numbers
}

/**
 * Spec 46: the two rank tables a page may print, computed when drawing, never stored (a stored table would
 * grow the plan JSON by the album size and make a 3.26 plan unreadable by a 3.25 server).
 * `photoNumbers` ranks every photograph of `photos` (all the published ones) in arrival order, from 1: a
 * photograph the selection left out keeps its number, so a page shows a hole where the selection skipped.
 * `selectionNumbers` ranks the photographs the plan placed on a page, from 1 with no hole, in the same order.
 */
export const bookNumbers = (
  plan: Pick<BookPlan, 'pages'>,
  photos: readonly BookPhoto[],
): { photoNumbers: Record<string, number>; selectionNumbers: Record<string, number> } => {
  const placed = new Set<string>(
    plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId as string)),
  )
  return {
    photoNumbers: numbersOf(photos),
    selectionNumbers: numbersOf(photos.filter((photo) => placed.has(photo.id))),
  }
}

/** Spec 47: what a draft imposes on a recomposition. Absent, `composeBook` is what it always was. */
export interface ComposeOverrides {
  /** Photographs the host took out of the book: never selected. */
  readonly excludePhotos?: readonly PhotoId[] | undefined
  /** Messages the host unticked: never in the guest book. */
  readonly excludeMessages?: readonly GuestbookEntryId[] | undefined
  /** The message the host chose to quote: kept in the guest book even past the ceiling, and quoted first. */
  readonly quote?: GuestbookEntryId | null | undefined
  /** Spec 49: the missions the host took out of the book: they have no pair. */
  readonly hiddenMissions?: readonly MissionId[] | undefined
}

/** The first 60 written messages without the unticked ones, plus the imposed quote if it is a message of the album. */
const guestbookOf = (
  all: readonly BookMessage[],
  excluded: ReadonlySet<GuestbookEntryId>,
  quote: GuestbookEntryId | null | undefined,
): BookMessage[] => {
  const first = [...all]
    .sort(byArrival)
    .slice(0, BOOK_MAX_MESSAGES)
    .filter((message) => !excluded.has(message.id))
  const imposed = all.find((message) => message.id === quote && !excluded.has(message.id))
  return imposed === undefined || first.includes(imposed)
    ? first
    : [...first, imposed].sort(byArrival)
}

/**
 * **The** function of spec 26: the pages of a book from frozen numbers.
 *
 * Deterministic: no clock, no random number, and every ordering is total (arrival, then id), so
 * neither the order the rows arrive in nor anything but the arguments can change the result.
 */
export const composeBook = (
  input: BookInput,
  options: BookOptionsV2,
  overrides?: ComposeOverrides,
): BookPlan => {
  const excludedPhotos = new Set<PhotoId>(overrides?.excludePhotos ?? [])
  const excludedMessages = new Set<GuestbookEntryId>(overrides?.excludeMessages ?? [])
  const kept = input.photos.filter((photo) => !excludedPhotos.has(photo.id))
  const selected = selectPhotos(kept, options.selection)
  const times = selected.map((photo) => photo.createdAt.getTime())
  const ranges = splitIntoRanges(times)
  const titles = chapterTitles(times, ranges, options.timeZone)
  const moments = matchProgramme(
    ranges.map((range) => times[range.start]!),
    input.programme ?? [],
  )
  const style = resolveStyleDef(options.style, options)
  // A style that bleeds may crop a photograph a little more for a full page.
  const takesFull = takesFullOf(style)
  const messages = options.includeGuestbook
    ? guestbookOf(input.messages, excludedMessages, overrides?.quote)
    : []
  const forcedQuote = overrides?.quote ?? null
  const cited = new Set<GuestbookEntryId>()
  const byId = new Map(selected.map((photo) => [photo.id, photo]))

  const pages: PlanPage[] = []
  const nextPage = (): number => pageCountOf(pages) + 1
  const chapters: PlanChapter[] = []
  const hasOpenings = ranges.length >= 2

  // Spec 49: the endpapers are two pages at each end, so that every spread stays a spread.
  const leaves = endpaperLeaves(options.endpapers)
  pages.push(...leaves, { template: 'title', slots: [] })
  if (hasOpenings) pages.push({ template: 'contents', slots: [] })
  pages.push({ template: 'stats', slots: [] })

  /** The longest message of a quotable length not yet cited, cited from now on. */
  const takeQuote = (): BookMessage | undefined => {
    const forced = messages.find((message) => message.id === forcedQuote)
    if (forced !== undefined && !cited.has(forced.id)) {
      cited.add(forced.id)
      return forced
    }
    const quotable = messages
      .filter(
        (message) =>
          !cited.has(message.id) &&
          message.length >= QUOTE_MIN_LENGTH &&
          message.length <= QUOTE_MAX_LENGTH,
      )
      .sort((a, b) => b.length - a.length || byArrival(a, b))
    const quote = quotable[0]
    if (quote !== undefined) cited.add(quote.id)
    return quote
  }

  const rules = rulesOf(style)

  /**
   * The end of a chapter: the next opening is a left page, an even one. A quote fills the gap, else the last page of
   * the chapter is cut in two, else a blank page. `content` is the chapter's pages after its opening, `rest` the
   * photographs they hold.
   */
  const closeChapter = (
    index: number,
    content: readonly PlanPage[],
    rest: readonly BookPhoto[],
  ): void => {
    if (index === ranges.length - 1 || nextPage() % 2 === 0) return
    const quote = takeQuote()
    if (quote !== undefined) {
      pages.push({ template: 'quote', slots: [], messageIds: [quote.id] })
      return
    }
    // Else a page with one photograph more: the last page of the chapter, cut in two.
    const last = content[content.length - 1]
    // A burst is one block: a page holding one of its photographs is never cut.
    const inBurst = new Set<PhotoId>(findBursts(rest).flatMap((burst) => burst.map((p) => p.id)))
    if (
      last !== undefined &&
      last === pages[pages.length - 1] &&
      last.slots.length > 1 &&
      last.empties === undefined &&
      !last.slots.some((slot) => inBurst.has(slot.photoId))
    ) {
      const photos = last.slots.map((slot) => byId.get(slot.photoId)!).sort(byArrival)
      const split = layoutPages(
        photos.map((photo) => ({ photos: [photo] })),
        pages[pages.length - 2]!.template,
        true,
        takesFull,
        rules,
      )
      // One page became `split.length`: the parity flips only when that is even.
      if (split.length % 2 === 0) {
        pages.splice(pages.length - 1, 1, ...split)
        return
      }
    }
    pages.push({ template: 'blank', slots: [] })
  }

  /** A chapter of Planche-contact: its sheet, the enlargements of the circled views, then the photographs left over. */
  const contactChapter = (index: number, group: readonly BookPhoto[]): void => {
    const sampled = regularSample(group, PLANCHE_TOKENS.views)
    const taken = new Set(sampled.map((photo) => photo.id))
    const circled = sampled
      .filter((photo) => photo.reactions > 0)
      .sort((a, b) => b.reactions - a.reactions || byQuality(a, b))
      .slice(0, PLANCHE_TOKENS.circles)
      .sort(byArrival)
    const circledIds = new Set(circled.map((photo) => photo.id))
    pages.push({
      template: 'contactSheet',
      slots: sampled.map((photo) => ({ photoId: photo.id })),
      circled: circled.map((photo) => photo.id),
      chapter: index,
    })
    const start = pages.length
    const enlarged = layoutPages(makeUnits(circled), 'contactSheet', false, takesFull, rules)
    pages.push(...enlarged)
    const rest = group.filter((photo) => !taken.has(photo.id) && !circledIds.has(photo.id))
    pages.push(
      ...layoutPages(
        makeUnits(rest),
        enlarged.at(-1)?.template ?? 'contactSheet',
        false,
        takesFull,
        rules,
      ),
    )
    closeChapter(index, pages.slice(start), [...circled, ...rest])
  }

  /**
   * The numbers the selection left out of a chapter, as the empty cases of Collection (spec 46, 7.4). Each chapter
   * gets as many empty cases as it has photographs (refilled in `layout`), so a long run of holes in the first
   * chapter cannot use up the cases of the others; the book's total is the sum, and the completion page counts them.
   * With empty cases on, the layout is plain six-cell pages: no burst, no hero sticker.
   */
  const holeBudget = { left: 0 }
  const holesBefore = (from: number, to: number): number[] => {
    // Numbers strictly between `from` and `to` that no page of the book shows.
    const out: number[] = []
    for (let n = from + 1; n < to && holeBudget.left > 0; n += 1) {
      if (!placedNumbers.has(n)) {
        out.push(n)
        holeBudget.left -= 1
      }
    }
    return out
  }

  /** Collection with its empty cases: the chapter's numbers, kept and missing, six cells to a page. */
  const emptyCasePages = (group: readonly BookPhoto[], leading: number): PlanPage[] => {
    const cells: ({ readonly photo: BookPhoto } | { readonly empty: number })[] = []
    let previousNumber = leading
    for (const photo of group) {
      const number = numbers[photo.id]!
      for (const empty of holesBefore(previousNumber, number)) cells.push({ empty })
      cells.push({ photo })
      previousNumber = number
    }
    const out: PlanPage[] = []
    for (let at = 0; at < cells.length; at += COLLECTION_TOKENS.cells) {
      const chunk = cells.slice(at, at + COLLECTION_TOKENS.cells)
      const photos = chunk.flatMap((cell) => ('photo' in cell ? [cell.photo] : []))
      const empties = chunk.flatMap((cell) => ('empty' in cell ? [cell.empty] : []))
      out.push({
        template: 'sticker6',
        slots: photos.map((photo) => ({ photoId: photo.id })),
        ...(empties.length > 0 ? { empties } : {}),
      })
    }
    return out
  }

  const wantsEmpties = options.emptyCases === true && style.mount === 'sticker'
  const numbers = numbersOf(input.photos)
  const placedNumbers = new Set(selected.map((photo) => numbers[photo.id]!))
  let lastNumber = 0

  /** Does the opening run to the edges of what faces it (a whole page of P12, or a style that bleeds)? La Gazette's
   * stands on the opening page itself, and a mounted one keeps its margins. */
  const filledOpening = style.heroPages || (style.fullBleed && style.chapterOpener !== 'bandeau')
  const runsWide = takesLead(style, 'wide')
  /** May this photograph fill the page, or the two pages, that face an opening? */
  const fillsOpening = (photo: BookPhoto): boolean =>
    style.heroPages ? takesFullPage(photo) : (style.wide && runsWide(photo)) || takesFull(photo)

  /** The photograph a chapter opens on: the most prominent one. La Gazette's front page runs its photograph across, so
   * it takes the most prominent landscape one, but never past a photograph the host highlighted for one they did not
   * (spec 53, P14). */
  const leadOf = (group: readonly BookPhoto[]): BookPhoto => {
    const prominent = [...group].sort(byProminence)
    // Where the opening is filled, the best one that fills it leads, when there is one.
    const filling = filledOpening ? prominent.find(fillsOpening) : undefined
    return (
      filling ??
      (style.chapterOpener === 'bandeau'
        ? prominent.find(
            (p) => p.highlighted === prominent[0]!.highlighted && orientationOf(p) === 'landscape',
          )
        : undefined) ??
      prominent[0]!
    )
  }

  // Spec 53, P18: the one double page of the book goes to the most loved photograph of the whole selection that may take
  // it. On a tie, one that is not a chapter's lead: the lead already has its whole page.
  const spreadPhoto =
    style.heroPages && hasOpenings
      ? ranges
          .map((range) => selected.slice(range.start, range.end))
          // A chapter of one photograph has no page to put before the double one.
          .filter((group) => group.length > 1)
          .flatMap((group) => {
            const lead = leadOf(group)
            return group.filter(takesSpread).map((photo) => ({ photo, isLead: photo === lead }))
          })
          .sort(
            (a, b) =>
              b.photo.reactions - a.photo.reactions ||
              Number(a.isLead) - Number(b.isLead) ||
              byQuality(a.photo, b.photo),
          )[0]?.photo
      : undefined

  /** Where the double page goes among a chapter's pages: a left (even) page, then the closest to the photograph's hour. */
  const spreadPlace = (
    content: readonly PlanPage[],
    photo: BookPhoto,
    firstPage: number,
  ): number => {
    let best = 0
    let score = Number.POSITIVE_INFINITY
    for (let at = 0; at <= content.length; at += 1) {
      const before = content.slice(0, at)
      if ((firstPage + pageCountOf(before)) % 2 !== 0) continue
      const later = before
        .flatMap((page) => page.slots)
        .filter((slot) => byArrival(byId.get(slot.photoId)!, photo) > 0).length
      const earlier = content
        .slice(at)
        .flatMap((page) => page.slots)
        .filter((slot) => byArrival(byId.get(slot.photoId)!, photo) < 0).length
      if (later + earlier < score) {
        score = later + earlier
        best = at
      }
    }
    return best
  }

  ranges.forEach((range, index) => {
    const group = selected.slice(range.start, range.end)
    chapters.push({
      index,
      startMs: times[range.start]!,
      endMs: times[range.end - 1]!,
      photoCount: group.length,
      title: titles[index]!,
      ...(moments[index] === null ? {} : { programmeMomentId: moments[index]! }),
      firstPage: nextPage(),
    })
    if (style.chapterOpener === 'contact') {
      contactChapter(index, group)
      return
    }
    // The empty cases of Collection sit between the numbers of the photographs it kept.
    const layout = (
      units: readonly Unit[],
      previous: TemplateId | null,
      alone: boolean,
    ): PlanPage[] => {
      if (!wantsEmpties) return layoutPages(units, previous, alone, takesFull, rules)
      const photos = units.flatMap((unit) => unit.photos)
      holeBudget.left = photos.length
      const pagesOf = emptyCasePages(photos, lastNumber)
      lastNumber = photos.reduce((_, photo) => numbers[photo.id]!, lastNumber)
      return pagesOf
    }
    if (!hasOpenings) {
      pages.push(...layout(makeUnits(group), null, false))
      return
    }
    const lead = leadOf(group)
    const slots = [{ photoId: lead.id }]
    if (style.chapterOpener === 'bandeau') {
      // La Gazette: the section's lead photograph is on its opening page, under the headline.
      pages.push({ template: 'chapter', slots, chapter: index })
      const content = layout(makeUnits(group.filter((photo) => photo !== lead)), 'chapter', false)
      pages.push(...content)
      closeChapter(
        index,
        content,
        group.filter((photo) => photo !== lead),
      )
      return
    }
    const rest = group.filter((photo) => photo !== lead)
    if (lead === spreadPhoto) {
      // It starts on a left page: after the opening (left) comes one page of the chapter (right), then the double page.
      pages.push({ template: 'chapter', slots: [], chapter: index })
      const content = layout(makeUnits(rest), 'chapter', false)
      content.splice(1, 0, { template: 'bleedSpread', slots, chapter: index })
      pages.push(...content)
      closeChapter(index, content, rest)
      return
    }
    const wideFits = style.wide && runsWide(lead)
    let leadTemplate: TemplateId
    if (wideFits) {
      leadTemplate = 'wide'
      pages.push({ template: 'wide', slots, chapter: index })
    } else {
      // Spec 53, P12: facing the opening, to the edge; past 34 % of crop it stays whole, as it always was.
      // A style that bleeds gives the opening its whole page whether the photograph is loved or not.
      if (filledOpening && fillsOpening(lead)) leadTemplate = style.heroPages ? 'bleedPage' : 'full'
      else leadTemplate = singlePage(lead, 'chapter', takesFull).template
      pages.push({ template: 'chapter', slots: [], chapter: index })
      pages.push({ template: leadTemplate, slots, chapter: index })
    }
    // A loved photograph that is not the lead takes the double page in its own chapter, on a left page, as near the
    // moment it was taken as the pages allow.
    const spread = spreadPhoto !== undefined && rest.includes(spreadPhoto) ? spreadPhoto : undefined
    const others = spread === undefined ? rest : rest.filter((photo) => photo !== spread)
    const content = layout(makeUnits(others), leadTemplate, false)
    if (spread !== undefined) {
      content.splice(spreadPlace(content, spread, nextPage()), 0, {
        template: 'bleedSpread',
        slots: [{ photoId: spread.id }],
      })
    }
    pages.push(...content)
    closeChapter(index, content, others)
  })

  const hearts: Record<string, number> = {}
  for (const photo of selected) if (photo.reactions > 0) hearts[photo.id] = photo.reactions

  // Spec 49: a double page for each mission that was answered, after the last chapter and before the favourites.
  const missionChapters: { missionId: MissionId; firstPage: number; answers: number }[] = []
  if (options.missions === true) {
    const pairs = selectMissionPairs(
      kept,
      input.missions ?? [],
      new Set(overrides?.hiddenMissions ?? []),
    )
    for (const pair of pairs) {
      // A pair opens on a left page, an even one.
      if (nextPage() % 2 === 1) pages.push({ template: 'blank', slots: [] })
      missionChapters.push({
        missionId: pair.missionId,
        firstPage: nextPage(),
        answers: pair.total,
      })
      pages.push(
        { template: 'missionOpen', slots: [{ photoId: pair.head }], missionId: pair.missionId },
        {
          template: 'missionSheet',
          slots: pair.answers.map((photoId) => ({ photoId })),
          missionId: pair.missionId,
        },
      )
    }
  }

  const loved = selected.filter((photo) => photo.reactions >= FAVOURITE_MIN_HEARTS)
  let favouritesPage: number | null = null
  if (loved.length >= FAVOURITES_MIN) {
    favouritesPage = nextPage()
    const top = [...loved]
      .sort((a, b) => b.reactions - a.reactions || byQuality(a, b))
      .slice(0, FAVOURITES_MAX)
    pages.push({ template: 'favourites', slots: top.map((photo) => ({ photoId: photo.id })) })
  }

  let guestbookPage: number | null = null
  const guestbookLayout = guestbookLayoutOf(guestbookObjectOf(options.style, options.guestbook))
  const uncited = messages.filter((message) => !cited.has(message.id))
  ;(guestbookLayout === null
    ? messagePages(uncited)
    : messagePagesFor(uncited, guestbookLayout)
  ).forEach((ids, position) => {
    if (position === 0) guestbookPage = nextPage()
    pages.push({ template: 'messages', slots: [], messageIds: ids })
  })

  // Spec 49, PR 5: the evening's curve, when the host asked for it and the arrival times make one.
  const curve =
    options.timeline === true ? histogramOf(input.photos.map((p) => p.createdAt.getTime())) : null
  if (curve !== null) pages.push({ template: 'timeline', slots: [] })

  // An even total, with `thanks` and `end` still to come: the padding goes before them.
  if (pageCountOf(pages) % 2 === 1) pages.push({ template: 'blank', slots: [] })
  pages.push({ template: 'thanks', slots: [] }, { template: 'end', slots: [] }, ...leaves)

  const perGuest = new Map<GuestId, number>()
  for (const photo of selected) {
    if (photo.guestId !== null) perGuest.set(photo.guestId, (perGuest.get(photo.guestId) ?? 0) + 1)
  }
  const photographers = [...perGuest]
    .map(([guestId, photoCount]) => ({ guestId, photoCount }))
    .sort((a, b) => b.photoCount - a.photoCount || (a.guestId < b.guestId ? -1 : 1))

  return {
    chapters,
    pages,
    selectedCount: selected.length,
    counts: input.counts,
    includedMessages: messages.length,
    extraMessages: options.includeGuestbook
      ? Math.max(0, input.counts.messages - messages.length)
      : 0,
    hearts,
    photographers,
    favouritesPage,
    guestbookPage,
    ...(curve === null ? {} : { histogram: curve.histogram, histogramStart: curve.start }),
    ...(missionChapters.length > 0 ? { missionChapters } : {}),
  }
}

/** A cell of a page of stickers: one of the page's photographs (by its index in `slots`) or an empty case. */
export type StickerCell =
  | { readonly kind: 'photo'; readonly index: number; readonly number: number }
  | { readonly kind: 'empty'; readonly number: number }

/**
 * The cells of a `sticker6` page in number order: its photographs and its empty cases. Cell `c` is the template's slot
 * `c`. Shared by the PDF drawing and by the host's preview, so both put a sticker in the same place.
 */
export const stickerCellsOf = (
  page: Pick<PlanPage, 'slots' | 'empties'>,
  photoNumbers: Readonly<Record<string, number>>,
): readonly StickerCell[] =>
  [
    ...page.slots.map((slot, index): StickerCell => ({
      kind: 'photo',
      index,
      number: photoNumbers[slot.photoId] ?? 0,
    })),
    ...(page.empties ?? []).map((number): StickerCell => ({ kind: 'empty', number })),
  ].sort((a, b) => a.number - b.number)
