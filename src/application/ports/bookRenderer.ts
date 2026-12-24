import type { LeadWord } from '../../domain/book/bookGazetteLead'
import type { AutoFocal } from '../../domain/photos/autoFocal'
import type { BookPrintPreset } from '../../domain/book/bookPrintPresets'
import type { Endpapers } from '../../domain/book/bookEndpapers'
import type { GuestbookObject } from '../../domain/book/bookGuestbook'
import type { BookHostTexts } from '../../domain/book/bookHostTexts'
import type { DayMoment } from '../../domain/book/bookDay'
import type { PlanPage, BookPlan } from '../../domain/book/bookPlan'
import type { BookColours, BookStyleDef } from '../../domain/book/bookStyles'
import type { ProgrammeLabels } from '../../domain/book/bookProgramme'
import type { BookTexts } from '../../domain/book/bookTexts'
import type { EventLanguage } from '../../domain/events/eventLanguage'
import type { PhotoId } from '../../domain/shared/ids'
import type { BookChunk } from './bookFileStore'

/** The words one page needs, read again at render time and already safe to draw (`pdfSafeText`). */
export interface PageTexts {
  /** One per photograph slot of the page, in slot order; `null` for no line. */
  readonly captions: readonly (string | null)[]
  /** One per photograph slot: the first name, `null` when authors are off or the guest has none. */
  readonly authors: readonly (string | null)[]
  /** One per photograph slot: the host's mission prompt, `null` when the photograph answers none. */
  readonly missions: readonly (string | null)[]
  /** One per photograph slot: the hour it arrived in the book's zone ("21:47"), for the styles that print one. */
  readonly times: readonly string[]
  /** The messages of a `quote` or `messages` page, in the order of `messageIds`. */
  readonly messages: readonly { readonly text: string; readonly author: string | null }[]
  /** La Gazette's section opening (spec 53, P14): its lead photograph's shape (width over height) and the words its columns may carry, in order (`leadSources`). */
  readonly lead?: {
    readonly aspect: number | null
    readonly words: readonly LeadWord[]
  }
  /** Spec 53, P12: the pixel size of the photograph of a whole page (`bleedPage`, `bleedSpread`), which its box follows. */
  readonly heroPhoto?: { readonly width: number; readonly height: number }
  /** Spec 53, P18, on a chapter opening: the credit of the photograph it faces, at its foot; absent or `null`: none. */
  readonly openingCredit?: string | null
  /** Spec 53, P18, on a `bleedPage`: its first name is at the foot of the opening it faces, not on the photograph. */
  readonly creditMoved?: boolean
  /** Spec 53, P13: the shape (width over height) of a mission opening's photograph, which its box follows. */
  readonly headAspect?: number | null
  /** Spec 53, P7: the photograph of the guest under a message alone on its page; absent or `null`: none. */
  readonly messagePhoto?: {
    readonly photoId: PhotoId
    readonly width: number
    readonly height: number
    readonly caption: string
  } | null
  /** The `thanks` page: who took how many photographs of the book; empty when authors are off. */
  readonly photographers: readonly { readonly name: string; readonly photoCount: number }[]
}

/** Which rendition the renderer draws from: the printer version wants the original's pixels where a box is big. */
export type PhotoSource = 'display' | 'original'

/** The photograph that closes the book (`closingPhotoOf`), with the words its line is made of. */
export interface ClosingPhoto {
  readonly id: PhotoId
  readonly width: number
  readonly height: number
  /** `null` when names are off or the guest has none. */
  readonly author: string | null
  /** The hour it arrived, in the book's zone. */
  readonly time: string
}

/**
 * Everything the renderer needs to draw a book and nothing else: **it decides nothing**. The plan
 * says what goes where; the style and the colours say how it looks; the texts and the bytes are
 * pulled when a page needs them, so one double page is in memory, never the album.
 */
export interface BookRenderInput {
  readonly plan: BookPlan
  /** Spec 46: the two rank tables a page may print, computed with the plan and never stored (`bookNumbers`). */
  readonly numbers: {
    readonly photoNumbers: Readonly<Record<string, number>>
    readonly selectionNumbers: Readonly<Record<string, number>>
  }
  /** The printer version's pages (`planForPrint`), or `null` for a screen book alone. */
  readonly printPages: readonly PlanPage[] | null
  /** Spec 48, A5: the printer preset (bleed, cover as pages or one sheet with a spine, layflat). Absent: `standard`. */
  readonly printPreset?: BookPrintPreset
  /**
   * Whether the printer version was dropped while it was written (it outgrew its ceiling): the
   * renderer then stops drawing it and pulls nothing more for it.
   */
  printStopped?(): boolean
  /** The automatic retouch of the photographs (spec 48, 4.3): the lift of dark ones, and the printer version's sharpening. */
  readonly retouch: boolean
  readonly style: BookStyleDef
  /** Spec 49: what the guest book is drawn as (the host's choice, else the style's own look). Absent: the style's own. */
  readonly guestbook?: GuestbookObject
  readonly colours: BookColours
  readonly language: EventLanguage
  /** The host's zone: the hours of a chapter's subtitle are read in it. */
  readonly timeZone: string
  /** Spec 49, PR 5: a page of photographs carries the hour of its first photograph in its foot. */
  readonly hourFooter?: boolean
  readonly texts: BookTexts
  /** Spec 47, PR 6: the words of the invitation's programme moments, read when the book is drawn; absent or short of an id, that chapter keeps its time-of-day title. */
  readonly programme?: ProgrammeLabels
  readonly cover: {
    /** Already `pdfSafeText`; the date of the first photograph when the host left the subtitle empty. */
    readonly title: string
    readonly subtitle: string
    readonly photoId: PhotoId | null
    /** Spec 53, P11: the frames of the roll-of-film cover and the photograph of the back, from `coverPhotosOf`. */
    readonly roll?: readonly PhotoId[]
    readonly backPhotoId?: PhotoId | null
    /** The cover photograph's first name (`null` when names are off) and hour, for the Collection cover sticker. */
    readonly photoAuthor?: string | null
    readonly photoTime?: string | null
  }
  /**
   * Spec 47: what the host wrote over the automatic book (a draft's texts, dedication, text pages, focal points), already
   * `pdfSafeText`. Absent for an automatic book, which draws exactly what it always drew. The cover's title and subtitle
   * above are the effective ones: the caller has chosen the host's over the options'.
   */
  readonly host?: BookHostTexts
  /**
   * Spec 53, P2: the points of interest of the photographs that have one, as stored (the renderer turns them into a crop
   * point with `usedFocal`). Absent or short of an id: that photograph is cropped around its centre.
   */
  readonly autoFocal?: Readonly<Record<string, AutoFocal>>
  /**
   * Spec 53, P10: when each photograph came in and its shape, by id: what the day's timeline is made of (`bookDayOf`). Absent:
   * the contents are a plain list without photographs.
   */
  readonly moments?: Readonly<Record<string, DayMoment>>
  /** The event's logo (a PNG or JPEG the pipeline re-encoded), or `null`. */
  readonly logo: Uint8Array | null
  /** Spec 49: the endpapers the book asked for (`null`: none). The mosaic's photographs are the published ones the book may show. */
  readonly endpapers?: Endpapers | null
  /**
   * A rendition of a photograph (a JPEG), on demand: `original` for the big boxes of a printer version (spec 48, A1; the renderer
   * chooses by `printSourceFor`), `display` for everything else and for a screen book alone. A photograph that cannot be read ends the render.
   */
  photo(id: PhotoId, source: PhotoSource): Promise<Uint8Array>
  /**
   * The photograph's small `thumb` rendition, on demand: what the retouch measures the light of (spec 48, 4.3) and the endpaper mosaic tiles (spec 49), so that the
   * original is not decoded a second time for a number. A photograph that has none reads as its `display` file.
   */
  thumb(id: PhotoId): Promise<Uint8Array>
  /** The words of one page of the plan (of the printer version too: they are the same photographs). */
  pageTexts(page: PlanPage): Promise<PageTexts>
  /** Counts the book's closing page speaks of. */
  readonly closing: {
    readonly videosNote: string | null
    readonly voicesNote: string | null
    readonly extraMessagesNote: string | null
    /** Spec 53, P8: absent or `null`, the last page holds no photograph. */
    readonly lastPhoto?: ClosingPhoto | null
  }
}

/**
 * Draws the book as the interleaved bytes of up to three PDFs (screen, printer interior, printer
 * cover), streamed. Nothing about storage or events lives here: the use case decides what goes in
 * and where the bytes land (`BookFileStore.writeSet`).
 */
export interface BookRenderer {
  render(input: BookRenderInput): AsyncIterable<BookChunk>
}
