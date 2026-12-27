import type { AutoFocal } from '../photos/autoFocal'
import type { GuestbookEntryId, GuestId, MissionId, PhotoId } from '../shared/ids'
import type { BookInput, BookPhoto } from './bookInput'
import type { BookOptionsV2 } from './bookOptionsV2'
import { composeBook, type BookPlan, type PlanPage } from './bookPlan'

/**
 * Spec 47: the host's draft of a book. A draft references ids; everything a guest wrote (caption, name, message) is read
 * again at every reading and never copied here (4.1, 7).
 */

/** The texts of the book the host may write over (4.2). */
export const BOOK_TEXT_KEYS = ['title', 'subtitle', 'back', 'thanksTitle', 'endNote'] as const
export type BookTextKey = (typeof BOOK_TEXT_KEYS)[number]

/** The limits of 4.2, in characters. */
export const BOOK_EDIT_LIMITS = {
  title: 80,
  subtitle: 80,
  back: 200,
  thanksTitle: 120,
  endNote: 300,
  dedicationText: 400,
  dedicationSignature: 60,
  chapterTitle: 60,
  chapterSubtitle: 80,
  caption: 140,
  textPageTitle: 60,
  textPageText: 600,
} as const satisfies Record<string, number>

export type BookCaptionEdit =
  { readonly mode: 'hidden' } | { readonly mode: 'own'; readonly text: string }

export interface BookFocal {
  readonly x: number
  readonly y: number
  /** 1 to 3; absent = 1 (no zoom). */
  readonly zoom?: number
}

/** What the host changed. An absent value is "automatic"; "reset" deletes the key. */
export interface BookEdits {
  readonly texts: Readonly<Partial<Record<BookTextKey, string>>>
  readonly dedication: { readonly text: string; readonly signature: string } | null
  /** Key: the index of the chapter. */
  readonly chapters: Readonly<
    Record<number, { readonly title?: string; readonly subtitle?: string }>
  >
  readonly captions: Readonly<Record<string, BookCaptionEdit>>
  readonly removedPhotos: readonly PhotoId[]
  readonly coverPhoto: PhotoId | null
  readonly focal: Readonly<Record<string, BookFocal>>
  readonly guestbook: {
    readonly excluded: readonly GuestbookEntryId[]
    readonly quote: GuestbookEntryId | null
  }
  /** Spec 49: the missions the host took out of the book, so that a new composition does not put them back. */
  readonly hiddenMissions: readonly MissionId[]
  readonly textPages: readonly {
    readonly id: string
    readonly chapter: number | null
    readonly title: string
    readonly text: string
  }[]
}

export const emptyEdits = (): BookEdits => ({
  texts: {},
  dedication: null,
  chapters: {},
  captions: {},
  removedPhotos: [],
  coverPhoto: null,
  focal: {},
  guestbook: { excluded: [], quote: null },
  textPages: [],
  hiddenMissions: [],
})

/** A point of the proof the book itself raises (4.5, 4.7): it outlives the repair that created it. */
export interface BookNotice {
  /** `refreshed:<page id>`, `cover:reset` or `photo:removed`: never an id of guest content. */
  readonly key: string
  readonly kind: 'pageRefreshed' | 'coverReset' | 'photoRemoved'
  readonly pageId?: string | undefined
}

export interface BookDraft {
  readonly options: BookOptionsV2
  /** Its pages all carry an `id`. */
  readonly plan: BookPlan
  readonly edits: BookEdits
  /** The yellow points the host left as they are (`BookProofItem.key`). */
  readonly acks: readonly string[]
  readonly notices: readonly BookNotice[]
  readonly revision: number
  /** The next page id: ids are never reused. */
  readonly pageSeq: number
  readonly composedAt: Date | null
}

export interface PhotoFact {
  readonly width: number
  readonly height: number
  readonly guestId: GuestId | null
  readonly createdAt: Date
  readonly hearts: number
  readonly highlighted: boolean
  /** Has the guest written a caption? (a fact about the photograph, not the words) */
  readonly hasCaption: boolean
  /** The automatic point of interest: whether the photograph may take the double page depends on it (spec 53, P12). */
  readonly autoFocal?: AutoFocal | null | undefined
  /** Spec 53, P9: the guest's caption carries an emoji the book cannot print. */
  readonly captionLosesEmoji?: boolean
  /** The guest's caption carries letters the book cannot print. */
  readonly captionLosesLetters?: boolean
}

export interface MessageFact {
  /** Spec 53, P9: the message carries an emoji the book cannot print. */
  readonly losesEmoji?: boolean
  /** The message carries letters the book cannot print. */
  readonly losesLetters?: boolean
  readonly length: number
  readonly guestId: GuestId | null
  readonly createdAt: Date
}

/** What is published **now**: the draft is read against it before anything is shown or drawn (fail closed). */
/** A mission the published photographs answer: when it was made and which photographs answer it. */
export interface MissionFact {
  readonly createdAt: Date
  readonly answers: readonly PhotoId[]
  /** Its prompt carries letters the book cannot print. */
  readonly promptLosesLetters?: boolean
}

export interface BookFacts {
  readonly photos: ReadonlyMap<PhotoId, PhotoFact>
  readonly missions: ReadonlyMap<MissionId, MissionFact>
  readonly messages: ReadonlyMap<GuestbookEntryId, MessageFact>
  /** The guests whose first name loses letters in print. Absent: none. */
  readonly guestsLosingLetters?: ReadonlySet<GuestId>
  /** The programme's moments whose name or place loses letters in print, by moment id. Absent: none. */
  readonly momentsLosingLetters?: ReadonlyMap<
    string,
    { readonly label: boolean; readonly place: boolean }
  >
}

export const missionFactsOf = (input: BookInput): Map<MissionId, MissionFact> =>
  new Map(
    (input.missions ?? []).map((mission) => [
      mission.id,
      {
        createdAt: mission.createdAt,
        ...(mission.promptLosesLetters === true ? { promptLosesLetters: true } : {}),
        answers: input.photos
          .filter((photo) => photo.missionId === mission.id)
          .map((photo) => photo.id),
      },
    ]),
  )

export const factsOf = (input: BookInput): BookFacts => ({
  missions: missionFactsOf(input),
  photos: new Map(
    input.photos.map((photo) => [
      photo.id,
      {
        width: photo.width,
        height: photo.height,
        guestId: photo.guestId,
        createdAt: photo.createdAt,
        hearts: photo.reactions,
        highlighted: photo.highlighted,
        hasCaption: photo.hasCaption,
        autoFocal: photo.autoFocal,
      },
    ]),
  ),
  messages: new Map(
    input.messages.map((message) => [
      message.id,
      { length: message.length, guestId: message.guestId, createdAt: message.createdAt },
    ]),
  ),
})

/** A fact as the `BookPhoto` the composing functions take (what a draft does not know scores nothing). */
export const bookPhotoOf = (id: PhotoId, fact: PhotoFact): BookPhoto => ({
  id,
  createdAt: fact.createdAt,
  width: fact.width,
  height: fact.height,
  guestId: fact.guestId,
  reactions: fact.hearts,
  highlighted: fact.highlighted,
  missionId: null,
  challengeId: null,
  hasCaption: fact.hasCaption,
  autoFocal: fact.autoFocal,
})

/** The id of a page of a draft. */
export const idOf = (page: PlanPage): string => page.id ?? ''

/**
 * Gives every page an id (`p1`, `p2`...) from `from`; a page that has one keeps it. Returns the next free number.
 * Only a draft names its pages: `composeBook` does not, so an automatic book's stored plan stays what it was.
 */
export const withPageIds = (
  plan: BookPlan,
  from = 1,
): { readonly plan: BookPlan; readonly pageSeq: number } => {
  let next = from
  const pages = plan.pages.map((page) =>
    page.id === undefined ? { ...page, id: `p${next++}` } : page,
  )
  return { plan: { ...plan, pages }, pageSeq: next }
}

/** A draft from the host's settings: the plan `composeBook` makes, its pages named, no edit yet. */
export const createDraft = (input: BookInput, options: BookOptionsV2, now: Date): BookDraft => {
  const { plan, pageSeq } = withPageIds(composeBook(input, options))
  return {
    options,
    plan,
    edits: emptyEdits(),
    acks: [],
    notices: [],
    revision: 1,
    pageSeq,
    composedAt: now,
  }
}
