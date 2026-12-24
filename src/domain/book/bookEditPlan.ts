import { DomainError } from '../shared/errors'
import type { GuestbookEntryId, GuestId, MissionId, PhotoId } from '../shared/ids'
import { characterCount } from '../shared/plainText'
import { err, ok, type Result } from '../shared/result'
import {
  BOOK_EDIT_LIMITS,
  bookPhotoOf,
  idOf,
  type BookCaptionEdit,
  type BookDraft,
  type BookEdits,
  type BookFacts,
  type BookFocal,
  type BookNotice,
  type BookTextKey,
} from './bookDraft'
import { MAX_ZOOM, MIN_ZOOM } from './bookFocal'
import { endpaperLeaves } from './bookEndpapers'
import { byArrival } from './bookInput'
import { guestbookLayoutOf, guestbookObjectOf, messagePagesFor } from './bookGuestbook'
import { BOOK_MAX_MESSAGES, BOOK_MAX_TEXT_PAGES, maxDraftPages } from './bookLimits'
import { MAX_CHAPTERS, type PlanChapter } from './bookChapters'
import type { BookOptionsV2 } from './bookOptionsV2'
import {
  MISSION_MAX_CHAPTERS,
  MISSION_MAX_SHEET,
  MISSION_MIN_ANSWERS,
  pairOf,
} from './bookMissions'
import {
  messagePages,
  pagesForPhotos,
  takesLead,
  QUOTE_MAX_LENGTH,
  QUOTE_MIN_LENGTH,
  type BookPlan,
  type PlanPage,
} from './bookPlan'
import { byProminence } from './bookSelection'
import { BOOK_STYLE_DEFS } from './bookStyles'
import {
  BOOK_TEMPLATES,
  PHOTO_PAGE_TEMPLATES,
  cropCeilingFor,
  cropLoss,
  pageCountOf,
  withinCropCeiling,
  type TemplateId,
} from './bookTemplates'
import { holdsFullPage, isHeroTemplate, takesSpread } from './bookHeroPage'

/** Spec 47, 4.4: the arrangement of the pages of a draft. Pure: the album comes in as `BookFacts`. */

export interface SlotRef {
  readonly page: string
  readonly slot: number
}

export type BookEdit =
  | { readonly op: 'setText'; readonly key: BookTextKey; readonly text: string | null }
  | {
      readonly op: 'setChapterText'
      readonly chapter: number
      readonly field: 'title' | 'subtitle'
      readonly text: string | null
      /** In an undo: the page that opens the chapter, which is then the one meant whatever its number has become. */
      readonly opening?: string | undefined
    }
  | {
      readonly op: 'setDedication'
      readonly value: { readonly text: string; readonly signature: string } | null
      /** In an undo: the blank pages of the book, each with the page it came before. The page of the dedication moves them all. */
      readonly blanks?: readonly { readonly id: string; readonly before: string }[] | undefined
    }
  | {
      readonly op: 'setTextPage'
      readonly id: string
      readonly title: string
      readonly text: string
    }
  | {
      readonly op: 'setCaption'
      readonly photoId: PhotoId
      readonly caption: BookCaptionEdit | null
    }
  | { readonly op: 'setFocal'; readonly photoId: PhotoId; readonly focal: BookFocal | null }
  | {
      readonly op: 'setGuestbook'
      readonly messageId: GuestbookEntryId
      readonly included: boolean
    }
  | { readonly op: 'setQuote'; readonly messageId: GuestbookEntryId | null }
  | { readonly op: 'swapSlots'; readonly a: SlotRef; readonly b: SlotRef }
  | {
      readonly op: 'replacePhoto'
      readonly page: string
      readonly slot: number
      readonly photoId: PhotoId
    }
  | { readonly op: 'removePhoto'; readonly photoId: PhotoId }
  | { readonly op: 'restorePhoto'; readonly photoId: PhotoId }
  | { readonly op: 'setTemplate'; readonly page: string; readonly template: TemplateId }
  | { readonly op: 'setCover'; readonly photoId: PhotoId | null }
  | { readonly op: 'addPhotoPage'; readonly after: string; readonly photoIds: readonly PhotoId[] }
  /** An empty page of the host's own words, at the end of the chapter (`null`: before the thanks). */
  | { readonly op: 'addTextPage'; readonly chapter: number | null }
  | { readonly op: 'deletePage'; readonly page: string }
  | { readonly op: 'resetPage'; readonly page: string }
  /** Spec 49: puts a mission the host took out back into the book. */
  | { readonly op: 'restoreMission'; readonly missionId: MissionId }
  | { readonly op: 'ackProof'; readonly key: string; readonly acked?: boolean }
  | {
      readonly op: 'restore'
      /** The id of the page before the region (`null`: the region starts the book). */
      readonly after: string | null
      /** The ids of the pages to take out. */
      readonly replace: readonly string[]
      /** The pages as they were, in order. */
      readonly pages: readonly PlanPage[]
      readonly edits: Partial<BookEdits>
      /** The chapters as they were, when the operation changed one: a chapter that lost its last photograph is not in the plan any more. */
      readonly chapters?: readonly PlanChapter[] | undefined
      /** The page that opened each chapter, when `edits` holds pages of text: they name their chapter by its number of then. */
      readonly openings?: readonly string[] | undefined
      /** What the operation added to and took from `removedPhotos`. */
      readonly removed: { readonly added: readonly PhotoId[]; readonly dropped: readonly PhotoId[] }
    }

export interface BookEditResult {
  readonly draft: BookDraft
  readonly inverse: BookEdit
}

const invalid = (reason: string): Result<never, DomainError> =>
  err(DomainError.invalid('book.editInvalid', { reason }))
const conflict = (): Result<never, DomainError> => err(DomainError.conflict('book.draftConflict'))

/** The key of a point of the proof: its kind and the ids it is about, so that a changed point is a new point. */
export const proofKey = (kind: string, ids: readonly string[]): string => `${kind}:${ids.join(',')}`
/** A page id the draft minted itself: `p<n>` with n below the next one. */
const isMintedId = (id: string | undefined, seq: number): boolean => {
  const match = /^p(\d{1,9})$/.exec(id ?? '')
  return match !== null && Number(match[1]) < seq
}
const idsOfKey = (key: string): string[] => key.slice(key.indexOf(':') + 1).split(',')
/** The points of the proof whose key names photographs: they go with the photograph. The others name no content id. */
const PHOTO_KEY_KINDS: ReadonlySet<string> = new Set([
  'dpiBlock',
  'dpiWarn',
  'captionNoBox',
  'captionTooLong',
])
const namesPhotos = (key: string): boolean => PHOTO_KEY_KINDS.has(key.slice(0, key.indexOf(':')))
/** A short stable digest of ids, for the key of a point that is about many of them (FNV-1a, 32 bits). */
export const proofDigest = (ids: readonly string[]): string => {
  let hash = 0x811c9dc5
  for (const char of ids.join(',')) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0
  return hash.toString(36)
}
const PHOTO_TEMPLATE_SET: ReadonlySet<TemplateId> = new Set([
  'full',
  'single',
  'twoStack',
  'twoSide',
  'heroTwo',
  'grid4',
  'strip6',
  'portraitHero',
  'threePortraits',
  'grid4Portrait',
  'bleedPage',
  'bleedSpread',
])
const TAIL_TEMPLATES: ReadonlySet<TemplateId> = new Set([
  'missionOpen',
  'missionSheet',
  'favourites',
  'messages',
  'thanks',
  'end',
])

/** The two pages of a mission (spec 49): their photographs are copies of the chapters', and they belong to no chapter. */
const isMissionPage = (page: PlanPage): boolean =>
  page.template === 'missionOpen' || page.template === 'missionSheet'
const LEAD_TEMPLATES: ReadonlySet<TemplateId> = new Set([
  'wide',
  'single',
  'full',
  'bleedPage',
  'bleedSpread',
])

/** A page of photographs the host may rearrange freely: not an opening. */
const isPhotoPage = (page: PlanPage): boolean =>
  PHOTO_TEMPLATE_SET.has(page.template) && page.chapter === undefined
/** The page of an opening that carries the chapter's lead photograph. */
const isLeadPage = (page: PlanPage): boolean =>
  page.chapter !== undefined && LEAD_TEMPLATES.has(page.template)
/** A page whose slots the host may swap and replace. */
const isArrangeable = (page: PlanPage): boolean =>
  isPhotoPage(page) || isLeadPage(page) || (page.template === 'chapter' && page.slots.length > 0)

/** The pages whose photographs are placed by their drawing, not by their template's slots (`chapter`: La Gazette's opening). */
const ROOM_OF_DRAWN_PAGES: Partial<Record<TemplateId, number>> = {
  chapter: 1,
  missionOpen: 1,
  missionSheet: MISSION_MAX_SHEET,
}

/** The messages a page of words holds; every other page shows none. */
const MESSAGE_ROOM: Partial<Record<TemplateId, number>> = { quote: 1, messages: BOOK_MAX_MESSAGES }

/**
 * Does a page carry no more than its template can show? The pages of a `restore` come from the request, and every other
 * page is made here: this is what keeps a page brought back the size of a page.
 */
const holdsWhatItsTemplateHolds = (page: PlanPage): boolean => {
  const room = ROOM_OF_DRAWN_PAGES[page.template] ?? BOOK_TEMPLATES[page.template].slots.length
  const empties = page.empties?.length ?? 0
  const circled = page.circled?.length ?? 0
  return (
    page.slots.length + empties <= room &&
    (empties === 0 || page.template === 'sticker6') &&
    circled <= (page.template === 'contactSheet' ? page.slots.length : 0) &&
    (page.messageIds?.length ?? 0) <= (MESSAGE_ROOM[page.template] ?? 0)
  )
}

/**
 * Could these pages be a book of this album? The pages `repairDraft` compares with one another (openings, missions, quotes and
 * messages) are few in any book, and what the pages show, counted with its repeats, follows the album. Only what is
 * published counts: the rest leaves at the repair. Each figure is above what `composeBook` and the editor can make: two
 * pages an opening, two a mission, a message in the guest book and once more quoted, a photograph on its page, on a sheet
 * and among the empty cases, plus the favourites and the missions' copies.
 */
const isBookOfTheAlbum = (pages: readonly PlanPage[], facts: BookFacts): boolean => {
  // Spec 53, P12: a book has one double page at most, a third page of its chapter.
  const spreads = pages.filter((page) => page.template === 'bleedSpread')
  // A double page on a chapter's lead carries its chapter; one inside the chapter does not.
  const openings =
    pages.filter((page) => page.chapter !== undefined).length -
    spreads.filter((page) => page.chapter !== undefined).length
  const missions = pages.filter(isMissionPage).length
  const words = pages.filter((page) => page.template === 'quote' || page.template === 'messages')
  const messages = words
    .flatMap((page) => page.messageIds ?? [])
    .filter((id) => facts.messages.has(id)).length
  const shown = pages.reduce(
    (total, page) =>
      total +
      page.slots.filter((slot) => facts.photos.has(slot.photoId)).length +
      (page.empties?.length ?? 0),
    0,
  )
  return (
    spreads.length <= 1 &&
    openings <= 2 * MAX_CHAPTERS &&
    missions <= 2 * MISSION_MAX_CHAPTERS &&
    words.every((page) => (page.messageIds?.length ?? 0) > 0) &&
    messages <= 2 * BOOK_MAX_MESSAGES &&
    shown <= 3 * facts.photos.size + 200
  )
}

/** JSON with the keys in order: two pages are the same page whatever order their keys were written in. */
export const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  )
const sameJson = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b)

/** The chapter each page belongs to, `null` before the first opening and from the favourites on. */
const chapterMap = (pages: readonly PlanPage[]): (number | null)[] => {
  let current: number | null = null
  return pages.map((page) => {
    if (page.chapter !== undefined) current = page.chapter
    else if (TAIL_TEMPLATES.has(page.template)) current = null
    return current
  })
}

/**
 * The page that opens each chapter, in order (the last one of an opening of two pages); none in a book of one chapter. A
 * chapter's number is its place in the book and changes when a guest empties a chapter before it: its opening page does not.
 */
const openingsOf = (pages: readonly PlanPage[]): string[] => [
  ...new Map(
    pages.flatMap((page) => (page.chapter === undefined ? [] : [[page.chapter, idOf(page)]])),
  ).values(),
]

/** The number of every page (1 for the title), in one pass: a double page counts for two. */
const pageNumbers = (pages: readonly PlanPage[]): number[] => {
  let next = 1
  return pages.map((page) => {
    const number = next
    next += BOOK_TEMPLATES[page.template].span
    return number
  })
}

/** A page the parity of the openings asks for. */
const isBlank = (page: PlanPage): boolean => page.template === 'blank'
/** Each blank with the page it comes before. A repaired draft ends on another page than a blank. */
const blanksOf = (pages: readonly PlanPage[]): { readonly id: string; readonly before: string }[] =>
  pages.flatMap((page, at) => {
    const next = pages[at + 1]
    return isBlank(page) && next !== undefined ? [{ id: idOf(page), before: idOf(next) }] : []
  })

const photoIdsOf = (page: PlanPage): PhotoId[] => page.slots.map((slot) => slot.photoId)

/** Mints ids for the pages an operation creates. */
interface Seq {
  next: number
}
const mint = (seq: Seq): string => `p${seq.next++}`

/** Names the pages a rebuild made: the first keeps `first`, the others are new. */
const reid =
  (first: string, seq: Seq) =>
  (page: PlanPage, position: number): PlanPage => ({
    ...page,
    id: position === 0 ? first : mint(seq),
  })

// ---------------------------------------------------------------------------------------------------------------
// repaginate

/**
 * Even pages for the openings and an even total, with blank pages put back where they are needed (4.4): every blank is
 * taken out and one is put back before an opening that would fall on an odd page, and before `thanks` when the pages
 * before it are odd (a book of a single chapter has no opening to place). On a plan `composeBook` made it changes nothing. Counts in `span`, so `wide` counts for two.
 *
 * A blank keeps its id as long as it stands before the same page (`was`: the pages before the change). An undo may put its
 * pages after a blank: an id that passed to another opening would send them to another chapter.
 */
export const repaginate = (
  pages: readonly PlanPage[],
  seq: Seq,
  openings: boolean,
  was: readonly PlanPage[] = pages,
): PlanPage[] => {
  const out: PlanPage[] = []
  let count = 0
  let previousChapter: number | null = null
  const add = (page: PlanPage): void => {
    out.push(page)
    count += BOOK_TEMPLATES[page.template].span
  }
  const odd = (): boolean => count % 2 === 1
  const kept = new Map(blanksOf(was).map(({ id, before }) => [before, id]))
  for (const page of pages) {
    if (isBlank(page)) continue
    // A mission pair opens on a left page like a chapter, whatever the number of chapters.
    const opens =
      // Spec 53, P12: a double page starts on a left one.
      page.template === 'bleedSpread' ||
      page.template === 'missionOpen' ||
      (openings && page.chapter !== undefined && page.chapter !== previousChapter)
    if ((opens && !odd()) || (page.template === 'thanks' && odd())) {
      add({ id: kept.get(idOf(page)) ?? mint(seq), template: 'blank', slots: [] })
    }
    if (page.chapter !== undefined) previousChapter = page.chapter
    add(page)
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// the host's own pages

/** Is this page one the host's entries make (the dedication, a page of text)? */
const isHostPage = (page: PlanPage): boolean =>
  page.template === 'dedication' || page.template === 'textPage'

/**
 * The pages of the host's entries, put where they go (4.9): the dedication on the page after the title, a page of text at the end of its
 * chapter (the last page that belongs to it) or, with no chapter, before the thanks. The pages are made from `edits` every
 * time, so the two can never disagree: a draft has a dedication page iff it has a dedication, and a page of text per entry.
 * A page that exists keeps its place among its neighbours' ids only by being rebuilt in the same spot.
 */
export const placeHostPages = (
  pages: readonly PlanPage[],
  edits: Pick<BookEdits, 'dedication' | 'textPages'>,
): PlanPage[] => {
  const out = pages.filter((page) => !isHostPage(page))
  if (edits.dedication !== null) {
    // The title is the first page of every book (an invariant): the dedication is the one after it.
    out.splice(out.findIndex((page) => page.template === 'title') + 1, 0, {
      id: 'dedication',
      template: 'dedication',
      slots: [],
    })
  }
  for (const entry of edits.textPages) {
    const page: PlanPage = { id: entry.id, template: 'textPage', slots: [] }
    const owner = chapterMap(out)
    let at = -1
    if (entry.chapter !== null) {
      for (let index = out.length - 1; index >= 0; index -= 1) {
        if (owner[index] === entry.chapter && out[index]!.template !== 'blank') {
          at = index + 1
          break
        }
      }
    }
    if (at === -1) {
      const thanks = out.findIndex((candidate) => candidate.template === 'thanks')
      at = thanks
    }
    out.splice(at, 0, page)
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// recomputePlanSummary

/**
 * Everything the pages imply (4.4): the chapters' first pages, hours and counts, the selection, the hearts, the
 * photographers and the guest book. `counts` stays: whoever shows or prints the plan gives it the present ones first
 * (`withPresentCounts`).
 */
export const recomputePlanSummary = (
  plan: BookPlan,
  facts: BookFacts,
  includeGuestbook: boolean,
  removedPhotos: readonly PhotoId[] = [],
): BookPlan => {
  const owner = chapterMap(plan.pages)
  const numbers = pageNumbers(plan.pages)
  // A book with a single chapter has no opening: every page of photographs is that chapter's.
  const open = plan.pages.some((page) => page.chapter !== undefined)
  const chapters = plan.chapters.map((chapter) => {
    const ids = new Set<PhotoId>()
    plan.pages.forEach((page, index) => {
      const mine = open
        ? owner[index] === chapter.index
        : page.template !== 'favourites' && !isMissionPage(page)
      if (mine) for (const id of photoIdsOf(page)) ids.add(id)
    })
    const times = [...ids].map((id) => facts.photos.get(id)!.createdAt.getTime())
    const first = plan.pages.findIndex((page) => page.chapter === chapter.index)
    const startMs = times.length > 0 ? Math.min(...times) : chapter.startMs
    // A chapter named from the programme was matched on its first photograph (spec 47, PR 6): when an edit moves
    // that, the match is void and the chapter takes its time-of-day title again (fail closed).
    const { programmeMomentId, ...rest } = chapter
    return {
      ...(startMs === chapter.startMs && programmeMomentId !== undefined
        ? { programmeMomentId }
        : {}),
      ...rest,
      photoCount: ids.size,
      startMs,
      endMs: times.length > 0 ? Math.max(...times) : chapter.endMs,
      firstPage: first === -1 ? chapter.firstPage : numbers[first]!,
    }
  })
  const selected = new Set<PhotoId>()
  for (const page of plan.pages) {
    if (page.template !== 'favourites' && !isMissionPage(page)) {
      for (const id of photoIdsOf(page)) selected.add(id)
    }
  }
  const hearts: Record<string, number> = {}
  const perGuest = new Map<GuestId, number>()
  const byTime = (a: PhotoId, b: PhotoId): number =>
    byArrival(
      { createdAt: facts.photos.get(a)!.createdAt, id: a },
      { createdAt: facts.photos.get(b)!.createdAt, id: b },
    )
  for (const id of [...selected].sort(byTime)) {
    const fact = facts.photos.get(id)!
    if (fact.hearts > 0) hearts[id] = fact.hearts
    if (fact.guestId !== null) perGuest.set(fact.guestId, (perGuest.get(fact.guestId) ?? 0) + 1)
  }
  const photographers = [...perGuest]
    .map(([guestId, photoCount]) => ({ guestId, photoCount }))
    .sort((a, b) => b.photoCount - a.photoCount || (a.guestId < b.guestId ? -1 : 1))
  const gone = new Set<PhotoId>(removedPhotos)
  const missionChapters = plan.pages.flatMap((page, index) =>
    page.template === 'missionOpen' && page.missionId !== undefined
      ? [
          {
            missionId: page.missionId,
            firstPage: numbers[index]!,
            answers: Math.max(
              page.slots.length,
              (facts.missions.get(page.missionId)?.answers ?? []).filter(
                (id) => facts.photos.has(id) && !gone.has(id),
              ).length,
            ),
          },
        ]
      : [],
  )
  const { missionChapters: _before, ...withoutMissions } = plan
  const favourites = plan.pages.findIndex((page) => page.template === 'favourites')
  const guestbook = plan.pages.findIndex((page) => page.template === 'messages')
  const included = new Set<GuestbookEntryId>(plan.pages.flatMap((page) => page.messageIds ?? []))
    .size
  return {
    ...withoutMissions,
    ...(missionChapters.length > 0 ? { missionChapters } : {}),
    chapters,
    selectedCount: selected.size,
    hearts,
    photographers,
    favouritesPage: favourites === -1 ? null : numbers[favourites]!,
    guestbookPage: guestbook === -1 ? null : numbers[guestbook]!,
    includedMessages: included,
    extraMessages: includeGuestbook ? Math.max(0, plan.counts.messages - included) : 0,
  }
}

/**
 * A repaired draft as it is shown or printed now: the numbers of the evening are the present pass's, not those of the
 * day the draft was made, and the summary is computed from them (the messages left in the export among it). The
 * preview and the build both go through here. Nothing of it is stored.
 */
export const withPresentCounts = (
  plan: BookPlan,
  counts: BookPlan['counts'],
  facts: BookFacts,
  includeGuestbook: boolean,
  removedPhotos: readonly PhotoId[] = [],
): BookPlan => recomputePlanSummary({ ...plan, counts }, facts, includeGuestbook, removedPhotos)

// ---------------------------------------------------------------------------------------------------------------
// repairDraft

const messagesOnPages = (pages: readonly PlanPage[]): GuestbookEntryId[] =>
  pages.filter((page) => page.template === 'messages').flatMap((page) => page.messageIds!)

/** The guest book of a draft, rebuilt from `ids`: where it was, else before `thanks`. */
const reflowMessages = (
  pages: readonly PlanPage[],
  ids: readonly GuestbookEntryId[],
  facts: BookFacts,
  seq: Seq,
  options: BookOptionsV2,
): PlanPage[] => {
  const rest = pages.filter((page) => page.template !== 'messages')
  const at = pages.findIndex((page) => page.template === 'messages')
  const sorted = ids.map((id) => ({ id, ...facts.messages.get(id)! })).sort(byArrival)
  const layout = guestbookLayoutOf(guestbookObjectOf(options.style, options.guestbook))
  const built = (layout === null ? messagePages(sorted) : messagePagesFor(sorted, layout)).map(
    (messageIds): PlanPage => ({
      id: mint(seq),
      template: 'messages',
      slots: [],
      messageIds,
    }),
  )
  const insertAt = at === -1 ? rest.findIndex((page) => page.template === 'thanks') : at
  return [...rest.slice(0, insertAt), ...built, ...rest.slice(insertAt)]
}

/**
 * Spec 49: a mission pair stays while its mission is published with enough answers on it and the host has not taken it out.
 * The sheet keeps the photographs that still answer the mission; an opening whose photograph left takes the sheet's best
 * one; a page without its partner goes (never an error: a pair either is whole or is not there). Spec 53, P13: the new
 * head leaves the sheet, and a sheet left with too few takes the head back.
 */
const repairMissionPairs = (
  pages: readonly PlanPage[],
  hidden: readonly MissionId[],
  facts: BookFacts,
  dropped: (id: PhotoId) => boolean,
): PlanPage[] => {
  const hiddenSet = new Set(hidden)
  const answersOf = (id: MissionId): ReadonlySet<PhotoId> =>
    new Set(
      (facts.missions.get(id)?.answers ?? []).filter((a) => facts.photos.has(a) && !dropped(a)),
    )
  const arrival = (id: PhotoId) => ({ createdAt: facts.photos.get(id)!.createdAt, id })
  const byLove = (a: PhotoId, b: PhotoId): number =>
    facts.photos.get(b)!.hearts - facts.photos.get(a)!.hearts || byArrival(arrival(a), arrival(b))
  const openings = new Map<MissionId, PhotoId | undefined>()
  for (const page of pages) {
    if (page.template === 'missionOpen' && page.missionId !== undefined) {
      if (!openings.has(page.missionId)) openings.set(page.missionId, page.slots[0]?.photoId)
    }
  }
  const pairs = new Map<MissionId, { head: PhotoId; sheet: PlanPage }>()
  for (const page of pages) {
    const id = page.missionId
    if (page.template !== 'missionSheet' || id === undefined) continue
    if (hiddenSet.has(id) || pairs.has(id) || !openings.has(id)) continue
    const answers = answersOf(id)
    const kept = [...new Set(page.slots.map((slot) => slot.photoId))].filter((a) => answers.has(a))
    const old = openings.get(id)
    const head = old !== undefined && answers.has(old) ? old : [...kept].sort(byLove)[0]
    if (head === undefined || new Set([head, ...kept]).size < MISSION_MIN_ANSWERS) continue
    let sheet = kept
    if (head !== old) {
      const others = kept.filter((a) => a !== head)
      if (others.length >= MISSION_MIN_ANSWERS) sheet = others
    } else if (kept.length < MISSION_MIN_ANSWERS) {
      sheet = [...kept, head].sort((a, b) => byArrival(arrival(a), arrival(b)))
    }
    pairs.set(id, {
      head,
      sheet: { ...page, slots: sheet.slice(0, MISSION_MAX_SHEET).map((photoId) => ({ photoId })) },
    })
  }
  const opened = new Set<MissionId>()
  return pages.flatMap((page) => {
    const id = page.missionId
    if (page.template === 'missionSheet') {
      const pair = id === undefined || !opened.has(id) ? undefined : pairs.get(id)
      return pair?.sheet.id === page.id ? [pair!.sheet] : []
    }
    if (page.template !== 'missionOpen') return [page]
    const pair = id === undefined ? undefined : pairs.get(id)
    if (id === undefined || pair === undefined || opened.has(id)) return []
    opened.add(id)
    return [
      page.slots[0]?.photoId === pair.head ? page : { ...page, slots: [{ photoId: pair.head }] },
    ]
  })
}

/**
 * Takes out of the draft whatever is no longer published (and what the caller says is going), then rearranges (4.5).
 * Fail closed: an id absent from `facts` is gone, whether or not a hook told us. A gone id leaves **every** field.
 * A photograph the host took out of the book (`removedPhotos`) leaves the pages the same way, but keeps its other entries.
 */
export const repairDraft = (
  draft: BookDraft,
  facts: BookFacts,
  removed: {
    readonly photoIds?: readonly PhotoId[]
    readonly messageIds?: readonly GuestbookEntryId[]
  } = {},
): BookDraft => {
  const seq: Seq = { next: draft.pageSeq }
  const style = BOOK_STYLE_DEFS[draft.options.style]
  const told = new Set<PhotoId>(removed.photoIds ?? [])
  const toldMessages = new Set<GuestbookEntryId>(removed.messageIds ?? [])
  const referenced: PhotoId[] = [
    ...draft.plan.pages.flatMap((page) => [...photoIdsOf(page), ...(page.circled ?? [])]),
    ...(Object.keys(draft.edits.captions) as PhotoId[]),
    ...(Object.keys(draft.edits.focal) as PhotoId[]),
    ...draft.edits.removedPhotos,
    ...(draft.edits.coverPhoto === null ? [] : [draft.edits.coverPhoto]),
  ]
  const referencedMessages: GuestbookEntryId[] = [
    ...draft.plan.pages.flatMap((page) => page.messageIds ?? []),
    ...draft.edits.guestbook.excluded,
    ...(draft.edits.guestbook.quote === null ? [] : [draft.edits.guestbook.quote]),
  ]
  const gonePhotos = new Set(referenced.filter((id) => !facts.photos.has(id) || told.has(id)))
  const goneMessages = new Set(
    referencedMessages.filter((id) => !facts.messages.has(id) || toldMessages.has(id)),
  )
  const hostRemoved = new Set<PhotoId>(draft.edits.removedPhotos)
  const dropped = (id: PhotoId): boolean => gonePhotos.has(id) || hostRemoved.has(id)
  // A message the host unticked leaves the pages as a gone one does.
  const leaves = new Set([...goneMessages, ...draft.edits.guestbook.excluded])
  const refreshed: string[] = []

  let pages: PlanPage[] = []
  const pending: string[] = []
  for (const page of draft.plan.pages) {
    if (![...photoIdsOf(page), ...(page.circled ?? [])].some(dropped)) {
      pages.push(page)
      continue
    }
    const slots = page.slots.filter((slot) => !dropped(slot.photoId))
    const forced = page.slots.some((slot) => gonePhotos.has(slot.photoId))
    if (page.template === 'favourites' || isMissionPage(page)) {
      pages.push({ ...page, slots })
    } else if (page.template === 'contactSheet') {
      const circled = (page.circled ?? []).filter((id) => !dropped(id))
      if (slots.length > 0) pages.push({ ...page, slots, circled })
    } else if (page.template === 'sticker6') {
      if (slots.length > 0 || page.empties !== undefined) pages.push({ ...page, slots })
    } else if (page.chapter !== undefined) {
      pages.push({ ...page, slots })
      pending.push(idOf(page))
      if (forced) refreshed.push(idOf(page))
    } else if (slots.length > 0) {
      const rebuilt = pagesForPhotos(
        slots.map((slot) => bookPhotoOf(slot.photoId, facts.photos.get(slot.photoId)!)),
        pages.at(-1)!.template,
        style,
      ).map(reid(idOf(page), seq))
      pages.push(...rebuilt)
      if (forced) refreshed.push(idOf(page))
    }
  }

  // An opening that lost its photograph takes the chapter's best remaining one; a chapter with none loses its opening.
  for (const leadId of pending) {
    const owner = chapterMap(pages)
    const lead = pages.find((page) => idOf(page) === leadId)
    // Its chapter went with an opening before it.
    if (lead === undefined) continue
    const pool = pages.flatMap((page, at) =>
      owner[at] === lead.chapter && isPhotoPage(page) ? photoIdsOf(page) : [],
    )
    const ranked = pool.map((id) => bookPhotoOf(id, facts.photos.get(id)!)).sort(byProminence)
    // The book chooses here by itself: a whole or a double page takes one the proof says nothing about, as the composition
    // does, else the lead steps down a rung. Past a `wide` one the chapter gets an opening page and a page facing it.
    const rungs: readonly TemplateId[] =
      lead.template === 'bleedSpread'
        ? ['bleedSpread', 'bleedPage', 'single']
        : lead.template === 'wide'
          ? ['wide', ...(style.fullBleed ? (['full'] as const) : []), 'single']
          : [lead.template, 'single']
    const suited = rungs.flatMap((rung) => {
      const photo = ranked.find(takesLead(style, rung))
      return photo === undefined ? [] : [{ template: rung, id: photo.id }]
    })[0]
    const best = suited?.id ?? ranked[0]?.id
    const template = suited?.template ?? lead.template
    if (best === undefined) {
      pages = pages.filter((page) => page.chapter !== lead.chapter)
      continue
    }
    const sourceAt = pages.findIndex((page) => isPhotoPage(page) && photoIdsOf(page).includes(best))
    const source = pages[sourceAt]!
    const rebuilt = pagesForPhotos(
      photoIdsOf(source)
        .filter((id) => id !== best)
        .map((id) => bookPhotoOf(id, facts.photos.get(id)!)),
      pages[sourceAt - 1]!.template,
      style,
    ).map(reid(idOf(source), seq))
    pages = pages.flatMap((page) => {
      if (idOf(page) === leadId) {
        const facing = { ...page, template, slots: [{ photoId: best }] }
        // Two pages for two pages, as the printer's plan replaces a `wide` one: no parity moves.
        return lead.template === 'wide' && template !== 'wide'
          ? [{ id: mint(seq), template: 'chapter', slots: [], chapter: page.chapter! }, facing]
          : [facing]
      }
      return idOf(page) === idOf(source) ? rebuilt : [page]
    })
  }
  pages = pages.filter((page) => page.template !== 'favourites' || page.slots.length >= 3)
  pages = repairMissionPairs(pages, draft.edits.hiddenMissions, facts, dropped)
  // Spec 53, P12: a double page whose photograph may not take it (removed, or replaced by the host) becomes a single
  // page, to the edge when it may: never a blank left page, nor a subject in the fold.
  pages = pages.map((page) => {
    const id = page.slots[0]?.photoId
    if (page.template !== 'bleedSpread' || id === undefined) return page
    const photo = facts.photos.get(id)!
    if (takesSpread(photo)) return page
    return {
      ...page,
      template: holdsFullPage(photo) ? ('bleedPage' as const) : ('single' as const),
    }
  })

  // A chapter with no opening left is gone; the ones after it move up, and so do the host's titles for them.
  const open = draft.plan.pages.some((page) => page.chapter !== undefined)
  const present = new Set(
    pages.flatMap((page) => (page.chapter === undefined ? [] : [page.chapter])),
  )
  const keep = draft.plan.chapters.filter((chapter) => !open || present.has(chapter.index))
  const newIndex = new Map(keep.map((chapter, position) => [chapter.index, position]))
  pages = pages.map((page) =>
    page.chapter === undefined ? page : { ...page, chapter: newIndex.get(page.chapter)! },
  )
  const chapterEdits: Record<number, { title?: string; subtitle?: string }> = {}
  for (const [key, value] of Object.entries(draft.edits.chapters)) {
    const moved = newIndex.get(Number(key))
    if (moved !== undefined) chapterEdits[moved] = value
  }
  const chapters = keep.map((chapter, position) => ({ ...chapter, index: position }))
  if (chapters.length < 2) pages = pages.filter((page) => page.template !== 'contents')
  // The host's pages follow the host's entries; an entry of a chapter that is gone, or of a book with no opening, has none.
  const placed = draft.edits.textPages.map((entry) => {
    const moved = entry.chapter === null || !open ? undefined : newIndex.get(entry.chapter)
    return { ...entry, chapter: moved ?? null }
  })
  pages = placeHostPages(pages, { dedication: draft.edits.dedication, textPages: placed })
  // The entries are kept in the order of their pages, so that placing them again changes nothing.
  const pageOrder = pages.filter((page) => page.template === 'textPage').map(idOf)
  const textPages = pageOrder.map((id) => placed.find((entry) => entry.id === id)!)

  // Messages: out of the guest book, and a quote page that lost its message takes the next one or becomes blank.
  pages = pages
    .map((page) =>
      page.template === 'messages'
        ? { ...page, messageIds: page.messageIds!.filter((id) => !leaves.has(id)) }
        : page,
    )
    .filter((page) => page.template !== 'messages' || page.messageIds!.length > 0)
  const orphaned = (page: PlanPage): boolean =>
    page.template === 'quote' && leaves.has(page.messageIds![0]!)
  const next = pages.some(orphaned)
    ? messagesOnPages(pages)
        .map((id) => ({ id, ...facts.messages.get(id)! }))
        .filter((m) => m.length >= QUOTE_MIN_LENGTH && m.length <= QUOTE_MAX_LENGTH)
        .sort((a, b) => b.length - a.length || byArrival(a, b))[0]
    : undefined
  pages = pages.map((page) => {
    if (!orphaned(page)) return page
    return next === undefined
      ? { id: page.id, template: 'blank' as const, slots: [] }
      : { ...page, messageIds: [next.id] }
  })
  const quoted = pages.find((page) => page.template === 'quote')?.messageIds?.[0]
  pages = pages
    .map((page) =>
      page.template === 'messages'
        ? { ...page, messageIds: page.messageIds!.filter((id) => id !== quoted) }
        : page,
    )
    .filter((page) => page.template !== 'messages' || page.messageIds!.length > 0)

  // The host's entries: a gone id leaves all of them.
  const without = <T>(record: Readonly<Record<string, T>>): Record<string, T> =>
    Object.fromEntries(Object.entries(record).filter(([id]) => !gonePhotos.has(id as PhotoId)))
  const cover = draft.edits.coverPhoto
  const coverGone = cover !== null && gonePhotos.has(cover)
  const coverRemoved = cover !== null && hostRemoved.has(cover)
  const quote = draft.edits.guestbook.quote
  const edits: BookEdits = {
    ...draft.edits,
    chapters: chapterEdits,
    textPages,
    captions: without(draft.edits.captions),
    focal: without(draft.edits.focal),
    removedPhotos: draft.edits.removedPhotos.filter((id) => !gonePhotos.has(id)),
    hiddenMissions: draft.edits.hiddenMissions.filter((id) => facts.missions.has(id)),
    coverPhoto: coverGone || coverRemoved ? null : cover,
    guestbook: {
      excluded: draft.edits.guestbook.excluded.filter((id) => !goneMessages.has(id)),
      quote: quote !== null && goneMessages.has(quote) ? null : quote,
    },
  }
  const acks = draft.acks.filter(
    (key) =>
      !namesPhotos(key) ||
      !idsOfKey(key).some(
        (id) => gonePhotos.has(id as PhotoId) || !facts.photos.has(id as PhotoId),
      ),
  )

  const plan = recomputePlanSummary(
    {
      ...draft.plan,
      chapters,
      pages: repaginate(pages, seq, chapters.length >= 2, draft.plan.pages),
    },
    facts,
    draft.options.includeGuestbook,
    edits.removedPhotos,
  )
  const live = new Set(plan.pages.map(idOf))
  const lost = [...gonePhotos].some((id) => !hostRemoved.has(id))
  const notices: BookNotice[] = [
    ...draft.notices,
    ...refreshed.map((pageId): BookNotice => ({
      key: `refreshed:${pageId}`,
      kind: 'pageRefreshed',
      pageId,
    })),
    ...(coverGone ? [{ key: 'cover:reset', kind: 'coverReset' as const }] : []),
    // A photograph left the album (a guest, a moderator, a takedown): the host is told, once, whatever the count.
    ...(lost ? [{ key: 'photo:removed', kind: 'photoRemoved' as const }] : []),
  ].filter(
    (notice, position, all) =>
      all.findIndex((other) => other.key === notice.key) === position &&
      (notice.pageId === undefined || live.has(notice.pageId)),
  )
  return { ...draft, plan, edits, acks, notices, pageSeq: seq.next }
}

// ---------------------------------------------------------------------------------------------------------------
// invariants

/** What must hold after any operation (4.4). The domain refuses to produce a wrong plan. */
export const draftViolations = (draft: BookDraft, facts: BookFacts): string[] => {
  const { pages, chapters } = draft.plan
  const numbers = pageNumbers(pages)
  const out: string[] = []
  const removed = new Set<PhotoId>(draft.edits.removedPhotos)
  const seen = new Map<PhotoId, number>()
  const sheet = new Set<PhotoId>(
    pages.filter((page) => page.template === 'contactSheet').flatMap(photoIdsOf),
  )
  for (const page of pages) {
    for (const id of [...photoIdsOf(page), ...(page.circled ?? [])]) {
      if (!facts.photos.has(id) || removed.has(id)) out.push('photo.unavailable')
    }
    if (
      page.template !== 'favourites' &&
      page.template !== 'contactSheet' &&
      !isMissionPage(page)
    ) {
      for (const id of photoIdsOf(page)) seen.set(id, (seen.get(id) ?? 0) + 1)
    }
  }
  for (const [id, times] of seen) if (times > 1 && !sheet.has(id)) out.push('photo.twice')
  const cover = draft.edits.coverPhoto
  if (cover !== null && (!facts.photos.has(cover) || draft.edits.removedPhotos.includes(cover)))
    out.push('cover')
  const excluded = new Set<GuestbookEntryId>(draft.edits.guestbook.excluded)
  for (const id of pages.flatMap((page) => page.messageIds ?? [])) {
    if (!facts.messages.has(id) || excluded.has(id)) out.push('message.unavailable')
  }
  const missionIds = new Set<MissionId>()
  pages.forEach((page, index) => {
    if (!isMissionPage(page)) return
    const answers = new Set(
      page.missionId === undefined ? [] : facts.missions.get(page.missionId)?.answers,
    )
    if (page.missionId === undefined || answers.size === 0) out.push('mission.unknown')
    if (page.slots.some((slot) => !answers.has(slot.photoId))) out.push('mission.answer')
    if (new Set(photoIdsOf(page)).size !== page.slots.length) out.push('mission.twice')
    if (page.template === 'missionOpen') {
      if (page.slots.length !== 1) out.push('mission.head')
      if (
        pages[index + 1]?.template !== 'missionSheet' ||
        pages[index + 1]?.missionId !== page.missionId
      ) {
        out.push('mission.pair')
      }
      if (page.missionId !== undefined && missionIds.has(page.missionId)) out.push('mission.once')
      if (page.missionId !== undefined) missionIds.add(page.missionId)
      if (numbers[index]! % 2 === 1) out.push('parity.mission')
    } else if (
      page.slots.length < MISSION_MIN_ANSWERS ||
      page.slots.length > MISSION_MAX_SHEET ||
      pages[index - 1]?.template !== 'missionOpen'
    ) {
      out.push('mission.sheet')
    }
  })
  if (pageCountOf(pages) % 2 === 1) out.push('parity.total')
  // Spec 49: the endpapers, if the book has them, are the two pages at each end; the title and the end come inside them.
  const leaves = endpaperLeaves(draft.options.endpapers).length
  const inside = pages.slice(leaves, pages.length - leaves)
  if (pages.filter((page) => page.template === 'endpaper').length !== 2 * leaves)
    out.push('endpaper')
  else if (
    pages
      .slice(0, leaves)
      .concat(pages.slice(pages.length - leaves))
      .some((page) => page.template !== 'endpaper')
  )
    out.push('endpaper.place')
  if (inside[0]?.template !== 'title') out.push('title.first')
  if (inside.at(-1)?.template !== 'end' || inside.at(-2)?.template !== 'thanks')
    out.push('end.last')
  const count = (template: TemplateId): number =>
    pages.filter((page) => page.template === template).length
  for (const template of ['title', 'stats', 'thanks', 'end'] as const) {
    if (count(template) !== 1) out.push(`${template}.once`)
  }
  if (count('contents') !== (chapters.length >= 2 ? 1 : 0)) out.push('contents')
  if (count('dedication') !== (draft.edits.dedication === null ? 0 : 1)) out.push('dedication')
  if (draft.edits.dedication !== null && inside[1]?.template !== 'dedication')
    out.push('dedication.place')
  const entryIds = draft.edits.textPages.map((entry) => entry.id)
  const pageIds = pages.filter((page) => page.template === 'textPage').map(idOf)
  if (!sameJson(entryIds, pageIds)) out.push('textPage.pages')
  // An opening is what `repaginate` takes for one: the first page of a chapter, whatever pages without one stand between.
  let previousChapter: number | null = null
  pages.forEach((page, index) => {
    if (page.chapter === undefined) return
    const opens = chapters.length >= 2 && page.chapter !== previousChapter
    previousChapter = page.chapter
    if (opens && numbers[index]! % 2 === 1) out.push('parity.opening')
  })
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// applyBookEdit

const setOrDelete = <T>(
  record: Readonly<Record<string, T>>,
  key: string,
  value: T | null,
): Record<string, T> => {
  const { [key]: _old, ...rest } = record
  return value === null ? rest : { ...rest, [key]: value }
}

const textOk = (text: string, max: number): boolean =>
  text.trim() !== '' && characterCount(text) <= max

const replaceSlots = (
  pages: readonly PlanPage[],
  index: number,
  slots: PlanPage['slots'],
): PlanPage[] => pages.map((page, at) => (at === index ? { ...page, slots } : page))

/** The pages that differ before and after, as the shortest run between an identical head and an identical tail. */
const regionOf = (before: readonly PlanPage[], after: readonly PlanPage[]) => {
  let start = 0
  while (start < before.length && start < after.length && sameJson(before[start], after[start])) {
    start += 1
  }
  let end = 0
  while (
    end < before.length - start &&
    end < after.length - start &&
    sameJson(before[before.length - 1 - end], after[after.length - 1 - end])
  ) {
    end += 1
  }
  return {
    start,
    before: before.slice(start, before.length - end),
    after: after.slice(start, after.length - end),
  }
}

/**
 * The operation that takes `after` back to `before`, page ids included. The undos of the operations made earlier name those
 * ids: an operation that can move a page or a blank answers with this and not with its own name, or the book it gives
 * back would hold a blank under a new id and the next undo would be refused. `setDedication` alone does otherwise: it moves
 * every blank of the book, the region would be all its pages, so its undo names the blanks.
 */
const regionInverse = (before: BookDraft, after: BookDraft): BookEdit => {
  const region = regionOf(before.plan.pages, after.plan.pages)
  const patch: Record<string, unknown> = {}
  for (const key of Object.keys(before.edits) as (keyof BookEdits)[]) {
    if (key !== 'removedPhotos' && !sameJson(before.edits[key], after.edits[key])) {
      patch[key] = before.edits[key]
    }
  }
  const was = before.edits.removedPhotos
  const now = after.edits.removedPhotos
  return {
    op: 'restore',
    after: region.start === 0 ? null : idOf(before.plan.pages[region.start - 1]!),
    replace: region.after.map(idOf),
    pages: region.before,
    edits: patch as Partial<BookEdits>,
    ...(sameJson(before.plan.chapters, after.plan.chapters)
      ? {}
      : { chapters: before.plan.chapters }),
    // Not for the titles: they change with the openings themselves, which are then in the region.
    ...('textPages' in patch ? { openings: openingsOf(before.plan.pages) } : {}),
    removed: {
      added: now.filter((id) => !was.includes(id)),
      dropped: was.filter((id) => !now.includes(id)),
    },
  }
}

/**
 * How many chapters `pages` open, or `null` when the openings are not those of one book: each chapter opens once, in order
 * from the first, and the page of its title comes before its photograph. Pages kept from two moments of a draft can break
 * this, when a guest emptied a chapter in between and the ones after it moved up.
 */
const openedChapters = (pages: readonly PlanPage[]): number | null => {
  let opened = 0
  let awaitsPhoto = false
  for (const page of pages) {
    if (page.chapter === undefined) continue
    if (page.chapter !== opened) return null
    awaitsPhoto = page.slots.length === 0
    if (!awaitsPhoto) opened += 1
  }
  return awaitsPhoto ? null : opened
}

/** Are `chapters` those of a book that opens `opened` of them? A book with no opening has one at most. */
const areChaptersOf = (opened: number, chapters: readonly PlanChapter[]): boolean =>
  chapters.every((chapter, position) => chapter.index === position) &&
  (opened === 0 ? chapters.length <= 1 : chapters.length === opened)

/**
 * The pages of text a `restore` brings back, each in its own chapter: `openings` are the pages that opened the chapters when
 * the entries were written, `pages` the book now. An entry of a chapter that is gone goes before the thanks, as in
 * `repairDraft`.
 */
const inOwnChapters = (
  entries: BookEdits['textPages'],
  openings: readonly string[],
  pages: readonly PlanPage[],
): BookEdits['textPages'] => {
  const numbers = new Map<string | undefined, number | undefined>(
    pages.map((page) => [idOf(page), page.chapter]),
  )
  return entries.map((entry) => ({
    ...entry,
    chapter: entry.chapter === null ? null : (numbers.get(openings[entry.chapter]) ?? null),
  }))
}

/** Where the crop of a photograph the host has not framed is centred (the renderer's own default). */
const CENTRE_FOCAL: BookFocal = { x: 0.5, y: 0.5 }

/** Can these photographs fill this template? Crop within the ceiling, unless the style holds them whole or they have a focal point. */
export const templateFits = (
  draft: BookDraft,
  template: TemplateId,
  ids: readonly PhotoId[],
  facts: BookFacts,
): boolean => {
  const style = BOOK_STYLE_DEFS[draft.options.style]
  const geometry = BOOK_TEMPLATES[template]
  const contained =
    style.mount === 'frame' || style.mount === 'whiteFrame' || style.mount === 'sticker'
  return ids.every((id, slot) => {
    // A whole page shows what it cannot crop: nothing is forced on the host's photograph.
    if (contained || isHeroTemplate(template) || draft.edits.focal[id] !== undefined) return true
    const loss = cropLoss(facts.photos.get(id)!, geometry.slots[slot]!, geometry.span)
    return withinCropCeiling(loss, cropCeilingFor(template, style.fullBleed))
  })
}

/** The templates a page of `count` photographs may wear in the draft's style. */
export const templatesFor = (draft: BookDraft, count: number): readonly TemplateId[] => {
  const style = BOOK_STYLE_DEFS[draft.options.style]
  // The double page is not offered: the book has one, where it was composed.
  if (count === 1) return style.heroPages ? ['full', 'single', 'bleedPage'] : ['full', 'single']
  if (style.mount === 'sticker' && count === 4) return ['grid4']
  return PHOTO_PAGE_TEMPLATES[count]!
}

type Shaping = Exclude<
  BookEdit,
  | {
      op:
        | 'setText'
        | 'setChapterText'
        | 'setDedication'
        | 'setTextPage'
        | 'setCaption'
        | 'setFocal'
        | 'setCover'
    }
  | { op: 'ackProof' | 'restorePhoto' | 'restore' }
>

/**
 * One operation on a draft (4.4). It returns the new draft **repaired against the facts** and the operation that undoes it,
 * or refuses: an id outside the album, a rule of the template, an invariant. It never writes anything.
 */
export const applyBookEdit = (
  stored: BookDraft,
  edit: BookEdit,
  facts: BookFacts,
): Result<BookEditResult, DomainError> => {
  // Fail closed: a draft read before a photograph left is repaired first, so no operation ever meets an id the album lost.
  const draft = repairDraft(stored, facts)
  const done = (next: BookDraft, inverse?: BookEdit): Result<BookEditResult, DomainError> => {
    const repaired = repairDraft(next, facts)
    // A draft already past the ceiling (the album shrank) may still be edited, as long as it does not grow.
    const ceiling = Math.max(maxDraftPages(facts.photos.size), draft.plan.pages.length)
    if (repaired.plan.pages.length > ceiling) return invalid('pages')
    if (draftViolations(repaired, facts).length > 0) return invalid('invariant')
    // The revision is the caller's: the use case that saves the draft bumps it, so a pure edit never changes it.
    const final = { ...repaired, revision: draft.revision }
    return ok({ draft: final, inverse: inverse ?? regionInverse(draft, final) })
  }
  const withEdits = (patch: Partial<BookEdits>): BookDraft => ({
    ...draft,
    edits: { ...draft.edits, ...patch },
  })
  const edits = draft.edits

  switch (edit.op) {
    case 'setText': {
      if (edit.text !== null && !textOk(edit.text, BOOK_EDIT_LIMITS[edit.key]))
        return invalid('text')
      return done(withEdits({ texts: setOrDelete(edits.texts, edit.key, edit.text) }), {
        op: 'setText',
        key: edit.key,
        text: edits.texts[edit.key] ?? null,
      })
    }
    case 'setChapterText': {
      const max =
        edit.field === 'title' ? BOOK_EDIT_LIMITS.chapterTitle : BOOK_EDIT_LIMITS.chapterSubtitle
      const pages = draft.plan.pages
      const number =
        edit.opening === undefined
          ? edit.chapter
          : pages.find((page) => idOf(page) === edit.opening)?.chapter
      if (
        number === undefined ||
        !draft.plan.chapters.some((chapter) => chapter.index === number)
      ) {
        return invalid('chapter')
      }
      if (edit.text !== null && !textOk(edit.text, max)) return invalid('text')
      const current: Record<string, string> = { ...edits.chapters[number] }
      const next = setOrDelete(current, edit.field, edit.text)
      const chapters = setOrDelete<Record<string, string>>(
        edits.chapters as Readonly<Record<string, Record<string, string>>>,
        String(number),
        Object.keys(next).length === 0 ? null : next,
      )
      return done(withEdits({ chapters }), {
        op: 'setChapterText',
        chapter: number,
        field: edit.field,
        text: current[edit.field] ?? null,
        opening: openingsOf(pages)[number],
      })
    }
    case 'setDedication': {
      const value = edit.value
      if (
        value !== null &&
        (!textOk(value.text, BOOK_EDIT_LIMITS.dedicationText) ||
          characterCount(value.signature) > BOOK_EDIT_LIMITS.dedicationSignature)
      ) {
        return invalid('text')
      }
      const pages = draft.plan.pages
      const inverse: BookEdit = {
        op: 'setDedication',
        value: edits.dedication,
        blanks: blanksOf(pages),
      }
      const next = withEdits({ dedication: value })
      if (edit.blanks === undefined) return done(next, inverse)
      const others = pages.filter((page) => !isBlank(page))
      const taken = new Set(others.map(idOf))
      if (
        new Set(edit.blanks.map(({ id }) => id)).size !== edit.blanks.length ||
        edit.blanks.some(({ id }) => taken.has(id) || !isMintedId(id, draft.pageSeq))
      ) {
        return conflict()
      }
      // Each goes back before its page, for `repaginate` to keep if it is needed there. A page that went has none.
      const back = new Map(edit.blanks.map(({ id, before }) => [before, id]))
      const placed = others.flatMap((page): PlanPage[] => {
        const id = back.get(idOf(page))
        return id === undefined ? [page] : [{ id, template: 'blank', slots: [] }, page]
      })
      return done({ ...next, plan: { ...next.plan, pages: placed } }, inverse)
    }
    case 'setTextPage': {
      const entry = edits.textPages.find((candidate) => candidate.id === edit.id)
      if (
        entry === undefined ||
        characterCount(edit.title) > BOOK_EDIT_LIMITS.textPageTitle ||
        characterCount(edit.text) > BOOK_EDIT_LIMITS.textPageText
      ) {
        return invalid('text')
      }
      return done(
        withEdits({
          textPages: edits.textPages.map((candidate) =>
            candidate.id === edit.id
              ? { ...candidate, title: edit.title, text: edit.text }
              : candidate,
          ),
        }),
        { op: 'setTextPage', id: edit.id, title: entry.title, text: entry.text },
      )
    }
    case 'setCaption': {
      if (!facts.photos.has(edit.photoId)) return invalid('photo')
      if (edit.caption?.mode === 'own' && !textOk(edit.caption.text, BOOK_EDIT_LIMITS.caption)) {
        return invalid('text')
      }
      return done(
        withEdits({ captions: setOrDelete(edits.captions, edit.photoId, edit.caption) }),
        { op: 'setCaption', photoId: edit.photoId, caption: edits.captions[edit.photoId] ?? null },
      )
    }
    case 'setFocal': {
      const focal = edit.focal
      if (!facts.photos.has(edit.photoId)) return invalid('photo')
      if (
        focal !== null &&
        !(
          focal.x >= 0 &&
          focal.x <= 1 &&
          focal.y >= 0 &&
          focal.y <= 1 &&
          (focal.zoom === undefined || (focal.zoom >= MIN_ZOOM && focal.zoom <= MAX_ZOOM))
        )
      ) {
        return invalid('focal')
      }
      return done(withEdits({ focal: setOrDelete(edits.focal, edit.photoId, focal) }), {
        op: 'setFocal',
        photoId: edit.photoId,
        focal: edits.focal[edit.photoId] ?? null,
      })
    }
    case 'setCover': {
      if (
        edit.photoId !== null &&
        (!facts.photos.has(edit.photoId) || edits.removedPhotos.includes(edit.photoId))
      )
        return invalid('photo')
      return done(withEdits({ coverPhoto: edit.photoId }), {
        op: 'setCover',
        photoId: edits.coverPhoto,
      })
    }
    case 'ackProof': {
      const acked = edit.acked !== false
      const acks = [...draft.acks.filter((key) => key !== edit.key), ...(acked ? [edit.key] : [])]
      return done(
        { ...draft, acks },
        { op: 'ackProof', key: edit.key, acked: draft.acks.includes(edit.key) },
      )
    }
    case 'restorePhoto': {
      if (!edits.removedPhotos.includes(edit.photoId)) return invalid('photo')
      const removedPhotos = edits.removedPhotos.filter((id) => id !== edit.photoId)
      // It comes back to the tray, on no page, and `removePhoto` takes only what is in the book: the undo is a `restore`.
      return done(withEdits({ removedPhotos }))
    }
    case 'restore': {
      const ids = new Set(draft.plan.pages.map(idOf))
      const taken = new Set(edit.replace)
      if (
        edit.replace.some((id) => !ids.has(id)) ||
        !edit.pages.every(
          (page, index) =>
            (isMintedId(page.id, draft.pageSeq) || page.id === 'dedication') &&
            edit.pages.findIndex((p) => p.id === page.id) === index,
        ) ||
        (edit.after !== null && (!ids.has(edit.after) || taken.has(edit.after))) ||
        edit.pages.some((page) => ids.has(idOf(page)) && !taken.has(idOf(page)))
      ) {
        return conflict()
      }
      if (!edit.pages.every(holdsWhatItsTemplateHolds)) return invalid('page')
      const rest = draft.plan.pages.filter((page) => !taken.has(idOf(page)))
      const at = edit.after === null ? 0 : rest.findIndex((page) => idOf(page) === edit.after) + 1
      const merged = [...rest.slice(0, at), ...edit.pages, ...rest.slice(at)]
      if (!isBookOfTheAlbum(merged, facts)) return invalid('pages')
      // The chapters may have moved since (a guest took the last photograph of one). The draft's own are kept when they are
      // the ones the pages open; otherwise the pages brought back were numbered for another book.
      const opened = openedChapters(merged)
      if (opened === null) return conflict()
      const chapters =
        edit.chapters !== undefined && areChaptersOf(opened, edit.chapters)
          ? edit.chapters
          : draft.plan.chapters
      if (!areChaptersOf(opened, chapters)) return conflict()
      // A photograph the host removed since the operation stays removed: `repairDraft` takes it off the restored pages.
      const removedPhotos = [
        ...edits.removedPhotos.filter((id) => !edit.removed.added.includes(id)),
        ...edit.removed.dropped.filter((id) => !edits.removedPhotos.includes(id)),
      ]
      return done({
        ...draft,
        plan: { ...draft.plan, chapters, pages: merged },
        edits: {
          ...edits,
          ...edit.edits,
          ...(edit.edits.textPages === undefined || edit.openings === undefined
            ? {}
            : { textPages: inOwnChapters(edit.edits.textPages, edit.openings, merged) }),
          removedPhotos,
        },
      })
    }
    default:
      return shape(draft, edit, facts, done)
  }
}

/** The operations that change the pages: their inverse is a `restore` of the region they touched. */
const shape = (
  draft: BookDraft,
  edit: Shaping,
  facts: BookFacts,
  done: (next: BookDraft) => Result<BookEditResult, DomainError>,
): Result<BookEditResult, DomainError> => {
  const pages = draft.plan.pages
  const style = BOOK_STYLE_DEFS[draft.options.style]
  const seq: Seq = { next: draft.pageSeq }
  let next: PlanPage[] = [...pages]
  let edits: BookEdits = draft.edits
  const used = new Set<PhotoId>(
    pages.flatMap((page) =>
      page.template === 'favourites' || isMissionPage(page) ? [] : photoIdsOf(page),
    ),
  )
  // A photograph on a mission sheet only is in the book too: the host may take it out.
  const inBook = new Set<PhotoId>(pages.flatMap((page) => photoIdsOf(page)))
  const at = (id: string): number => pages.findIndex((page) => idOf(page) === id)
  const photoAt = (ref: SlotRef): PhotoId | undefined =>
    pages[at(ref.page)]?.slots[ref.slot]?.photoId
  const asPhotos = (ids: readonly PhotoId[]) =>
    ids.map((id) => bookPhotoOf(id, facts.photos.get(id)!))
  const finish = (): Result<BookEditResult, DomainError> =>
    done({ ...draft, plan: { ...draft.plan, pages: next }, edits, pageSeq: seq.next })

  switch (edit.op) {
    case 'swapSlots': {
      const [ia, ib] = [at(edit.a.page), at(edit.b.page)]
      const [pa, pb] = [photoAt(edit.a), photoAt(edit.b)]
      if (pa === undefined || pb === undefined) return invalid('slot')
      if (!isArrangeable(pages[ia]!) || !isArrangeable(pages[ib]!)) return invalid('slot')
      const put = (list: PlanPage[], ref: SlotRef, index: number, photoId: PhotoId): PlanPage[] =>
        replaceSlots(
          list,
          index,
          list[index]!.slots.map((slot, position) => (position === ref.slot ? { photoId } : slot)),
        )
      next = put(put(next, edit.a, ia, pb), edit.b, ib, pa)
      return finish()
    }
    case 'replacePhoto': {
      const index = at(edit.page)
      const target = pages[index]
      if (target !== undefined && isMissionPage(target)) {
        // A mission page takes another answer of the same mission, not already on it, nor taken out of the book.
        const answers = new Set(facts.missions.get(target.missionId!)?.answers)
        if (photoAt(edit) === undefined) return invalid('slot')
        const onSheet =
          target.template === 'missionOpen'
            ? pages.some(
                (p) =>
                  p.template === 'missionSheet' &&
                  p.missionId === target.missionId &&
                  photoIdsOf(p).includes(edit.photoId),
              )
            : true
        // Spec 53, P13: the sheet does not take the photograph of the opening that faces it.
        const isHead = pages.some(
          (p) =>
            p.template === 'missionOpen' &&
            p.missionId === target.missionId &&
            photoIdsOf(p).includes(edit.photoId),
        )
        if (
          !onSheet ||
          (target.template === 'missionSheet' && isHead) ||
          !answers.has(edit.photoId) ||
          !facts.photos.has(edit.photoId) ||
          edits.removedPhotos.includes(edit.photoId) ||
          photoIdsOf(target).includes(edit.photoId)
        ) {
          return invalid('photo')
        }
        // A new photograph for the opening leaves the sheet, and the one it replaces takes its place there.
        const before = photoAt(edit)!
        const facing = next.findIndex(
          (p) => p.template === 'missionSheet' && p.missionId === target.missionId,
        )
        if (target.template === 'missionOpen' && !photoIdsOf(next[facing]!).includes(before)) {
          next = replaceSlots(
            next,
            facing,
            next[facing]!.slots.map((slot) =>
              slot.photoId === edit.photoId ? { photoId: before } : slot,
            ),
          )
        }
        next = replaceSlots(
          next,
          index,
          target.slots.map((slot, position) =>
            position === edit.slot ? { photoId: edit.photoId } : slot,
          ),
        )
        return finish()
      }
      if (photoAt(edit) === undefined || !isArrangeable(pages[index]!)) return invalid('slot')
      if (!facts.photos.has(edit.photoId) || used.has(edit.photoId)) return invalid('photo')
      next = replaceSlots(
        next,
        index,
        pages[index]!.slots.map((slot, position) =>
          position === edit.slot ? { photoId: edit.photoId } : slot,
        ),
      )
      edits = { ...edits, removedPhotos: edits.removedPhotos.filter((id) => id !== edit.photoId) }
      return finish()
    }
    case 'removePhoto': {
      if (!inBook.has(edit.photoId) || edits.removedPhotos.includes(edit.photoId)) {
        return invalid('photo')
      }
      edits = { ...edits, removedPhotos: [...edits.removedPhotos, edit.photoId] }
      return finish()
    }
    case 'setTemplate': {
      const index = at(edit.page)
      const page = pages[index]
      if (page === undefined) return invalid('page')
      if (page.template === 'wide') {
        if (edit.template !== 'full' && edit.template !== 'single') return invalid('template')
        next.splice(
          index,
          1,
          { id: mint(seq), template: 'chapter', slots: [], chapter: page.chapter },
          { id: idOf(page), template: edit.template, slots: page.slots, chapter: page.chapter },
        )
        return finish()
      }
      const ids = photoIdsOf(page)
      if (!isPhotoPage(page) && !isLeadPage(page)) return invalid('template')
      if (!templatesFor(draft, ids.length).includes(edit.template)) return invalid('template')
      // A photograph the template would crop too far is not refused: the host has not framed it, so the centre is
      // chosen for them (a `focal` entry they can move afterwards), and the inverse puts the entries back.
      if (!templateFits(draft, edit.template, ids, facts)) {
        const centred = Object.fromEntries(
          ids.flatMap((id) => (edits.focal[id] === undefined ? [[id, CENTRE_FOCAL]] : [])),
        )
        edits = { ...edits, focal: { ...edits.focal, ...centred } }
      }
      next = next.map((candidate, position) =>
        position === index ? { ...candidate, template: edit.template } : candidate,
      )
      return finish()
    }
    case 'addPhotoPage': {
      const index = at(edit.after)
      const unique = new Set(edit.photoIds)
      const before = pages.findIndex((page) => page.template === 'thanks')
      if (index === -1 || index >= before || pages[index]!.template === 'endpaper')
        return invalid('page')
      if (edit.photoIds.length === 0 || unique.size !== edit.photoIds.length)
        return invalid('photo')
      if (edit.photoIds.some((id) => !facts.photos.has(id) || used.has(id))) return invalid('photo')
      const made = pagesForPhotos(asPhotos(edit.photoIds), pages[index]!.template, style).map(
        (page) => ({ ...page, id: mint(seq) }),
      )
      next.splice(index + 1, 0, ...made)
      edits = { ...edits, removedPhotos: edits.removedPhotos.filter((id) => !unique.has(id)) }
      return finish()
    }
    case 'addTextPage': {
      const open = pages.some((page) => page.chapter !== undefined)
      if (
        edit.chapter !== null &&
        (!open || !draft.plan.chapters.some((chapter) => chapter.index === edit.chapter))
      ) {
        return invalid('chapter')
      }
      if (edits.textPages.length >= BOOK_MAX_TEXT_PAGES) return invalid('textPage')
      edits = {
        ...edits,
        textPages: [
          ...edits.textPages,
          { id: mint(seq), chapter: edit.chapter, title: '', text: '' },
        ],
      }
      return finish()
    }
    case 'deletePage': {
      const index = at(edit.page)
      const target = pages[index]
      // A mission's two pages go together, and the mission is remembered as taken out.
      if (target !== undefined && isMissionPage(target)) {
        const mission = target.missionId!
        next = next.filter((page) => page.missionId !== mission || !isMissionPage(page))
        edits = {
          ...edits,
          hiddenMissions: [...edits.hiddenMissions, mission],
        }
        return finish()
      }
      // The host's own pages go with their entry: the pages are made from the entries.
      if (target?.template === 'dedication') {
        edits = { ...edits, dedication: null }
        return finish()
      }
      if (target?.template === 'textPage') {
        edits = { ...edits, textPages: edits.textPages.filter((entry) => entry.id !== edit.page) }
        return finish()
      }
      if (index === -1 || !isPhotoPage(pages[index]!)) return invalid('page')
      next.splice(index, 1)
      return finish()
    }
    case 'resetPage': {
      const index = at(edit.page)
      if (index === -1 || !isPhotoPage(pages[index]!)) return invalid('page')
      const made = pagesForPhotos(
        asPhotos(photoIdsOf(pages[index]!)),
        pages[index - 1]!.template,
        style,
      ).map(reid(edit.page, seq))
      next.splice(index, 1, ...made)
      return finish()
    }
    case 'restoreMission': {
      const fact = facts.missions.get(edit.missionId)
      if (fact === undefined || !edits.hiddenMissions.includes(edit.missionId))
        return invalid('mission')
      edits = {
        ...edits,
        hiddenMissions: edits.hiddenMissions.filter((id) => id !== edit.missionId),
      }
      const answers = fact.answers
        .filter((id) => facts.photos.has(id) && !edits.removedPhotos.includes(id))
        .map((id) => ({
          id,
          reactions: facts.photos.get(id)!.hearts,
          createdAt: facts.photos.get(id)!.createdAt,
        }))
      const pair = pairOf(edit.missionId, answers)
      const standing = new Map(
        next.flatMap((page) =>
          page.template === 'missionOpen' ? [[page.missionId!, page] as const] : [],
        ),
      )
      // Too few answers, or already six missions: nothing to put back, and the mission stays hidden (the op is refused).
      if (pair === null || standing.size >= MISSION_MAX_CHAPTERS) return invalid('mission')
      // In the order the missions were made: before the first pair of a later mission, else before the favourites or the tail.
      const later = next.findIndex(
        (page) =>
          page.template === 'missionOpen' &&
          byArrival(
            { createdAt: fact.createdAt, id: edit.missionId },
            { createdAt: facts.missions.get(page.missionId!)!.createdAt, id: page.missionId! },
          ) < 0,
      )
      const tail = next.findIndex(
        (page) => TAIL_TEMPLATES.has(page.template) && !isMissionPage(page),
      )
      const at0 = later === -1 ? tail : later
      next.splice(
        at0,
        0,
        {
          id: mint(seq),
          template: 'missionOpen',
          slots: [{ photoId: pair.head }],
          missionId: pair.missionId,
        },
        {
          id: mint(seq),
          template: 'missionSheet',
          slots: pair.answers.map((photoId) => ({ photoId })),
          missionId: pair.missionId,
        },
      )
      return finish()
    }
    case 'setGuestbook': {
      if (!facts.messages.has(edit.messageId)) return invalid('message')
      const excluded = edits.guestbook.excluded
      if (!edit.included) {
        if (excluded.includes(edit.messageId)) return invalid('message')
        edits = {
          ...edits,
          guestbook: {
            excluded: [...excluded, edit.messageId],
            quote: edits.guestbook.quote === edit.messageId ? null : edits.guestbook.quote,
          },
        }
        return finish()
      }
      if (!draft.options.includeGuestbook) return invalid('guestbook')
      const book = messagesOnPages(next)
      const quoted = next.find((page) => page.template === 'quote')?.messageIds?.[0]
      if (book.includes(edit.messageId) || quoted === edit.messageId) return invalid('message')
      if (book.length + (quoted === undefined ? 0 : 1) >= BOOK_MAX_MESSAGES)
        return invalid('message')
      next = reflowMessages(next, [...book, edit.messageId], facts, seq, draft.options)
      edits = {
        ...edits,
        guestbook: { ...edits.guestbook, excluded: excluded.filter((id) => id !== edit.messageId) },
      }
      return finish()
    }
    default: {
      // setQuote
      const chosen = edit.messageId
      if (chosen !== null) {
        const fact = facts.messages.get(chosen)
        if (
          fact === undefined ||
          edits.guestbook.excluded.includes(chosen) ||
          fact.length < QUOTE_MIN_LENGTH ||
          fact.length > QUOTE_MAX_LENGTH
        ) {
          return invalid('message')
        }
        const index = next.findIndex((page) => page.template === 'quote')
        if (index !== -1) {
          const previous = next[index]!.messageIds![0]!
          const book = messagesOnPages(next).filter((id) => id !== chosen)
          next = next.map((page, position) =>
            position === index ? { ...page, messageIds: [chosen] } : page,
          )
          next = reflowMessages(
            next,
            previous === chosen ? book : [...book, previous],
            facts,
            seq,
            draft.options,
          )
        }
      }
      edits = { ...edits, guestbook: { ...edits.guestbook, quote: chosen } }
      return finish()
    }
  }
}
