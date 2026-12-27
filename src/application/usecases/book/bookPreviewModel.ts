import type { GridCell } from '../../../domain/book/bookGridCaption'
import type { OpeningLayout } from '../../../domain/book/bookOpening'
import type { BackCoverLayout, FrontCoverLayout } from '../../../domain/book/bookCoverDesign'
import type { BookFocal } from '../../../domain/book/bookDraft'
import type { DayRule, DayText } from '../../../domain/book/bookDay'
import type { Folio } from '../../../domain/book/bookFolio'
import type { CurveView } from '../../../domain/book/bookCurve'
import type { CurveInk, CurveShape, HourFoot } from '../../../domain/book/bookCurveLayout'
import type { Endpapers } from '../../../domain/book/bookEndpapers'
import type { CaptionPlace } from '../../../domain/book/bookCaptionLayout'
import type { ContentsEntry } from '../../../domain/book/bookContents'
import type { Lead } from '../../../domain/book/bookGazetteLead'
import type { GuestbookObject, GuestbookPlace } from '../../../domain/book/bookGuestbook'
import type { GuestbookPlainLayout } from '../../../domain/book/bookGuestbookPlain'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import type { BookFits } from '../../../domain/book/bookProof'
import type { BookColours, BookStyleDef } from '../../../domain/book/bookStyles'
import type { TemplateId } from '../../../domain/book/bookTemplates'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import type { PhotoId } from '../../../domain/shared/ids'

/** The view model of the book preview (spec 26, spec 47): what `presentBookPages` says and the browser draws. */

/** A photograph a cover crops beside the cover photograph: the points it is cropped on, as `cover.focal` and `autoFocal`. */
export interface BookPreviewCoverPhoto extends BookPreviewPhoto {
  readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  readonly autoFocal: { readonly x: number; readonly y: number } | null
}

/** Where a text of the book comes from: the book's own words, the programme of the evening, or the host's hand. */
export type BookTextOrigin = 'auto' | 'programme' | 'host'

export interface BookPreviewPhoto {
  readonly id: PhotoId
  readonly width: number
  readonly height: number
  readonly caption: string | null
  /** What the guest wrote, whatever the host chose to print (the editor offers it back). Draft preview only. */
  readonly guestCaption: string | null
  readonly author: string | null
  readonly mission: string | null
  /** The mission as the book prints it ("Mission : …" in its language). */
  readonly missionLabel: string | null
  /** The author as a credit line in the book's language ("photo Léa"), for the styles that print one. */
  readonly authorLabel: string | null
  /** Spec 53, P9: the widths of the author's letters at 1 pt, to lay the name under a Polaroid print. */
  readonly nameAdvances?: readonly number[]
  /** The credit line of La Gazette ("Photo: Léa, 21:47"), in the book's language. */
  readonly byline: string
  readonly hearts: number
  /** The hour in the book's zone ("21:47"), for the styles that print one. */
  readonly time: string
  /** The real number of the photograph among the evening's (`photoNumbers`), and its rank among the book's. */
  readonly photoNumber: number
  readonly selectionNumber: number
}

/** The endpapers, with the crop of each mosaic photograph (spec 53, P2), in the order of `tiles`. */
export type PreviewEndpapers = Endpapers & {
  readonly tileCrops: readonly {
    readonly width: number
    readonly height: number
    readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  }[]
}

/** A box on the page, in percent of the cut page (of a double page for a `wide` photograph). */
export interface PreviewBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** A photograph of a day page (spec 53, P10): the points it is cropped on. */
export interface BookPreviewDayPhoto {
  readonly id: PhotoId
  readonly width: number
  readonly height: number
  readonly focal: BookFocal | null
  readonly autoFocal: BookFocal | null
}

/** A `contents` or `stats` page as `bookDayOf` lays it out. Boxes in percent of the page. */
export interface BookPreviewDay {
  readonly texts: readonly DayText[]
  readonly rules: readonly DayRule[]
  readonly tiles: readonly { readonly box: PreviewBox; readonly photo: BookPreviewDayPhoto }[]
  /** A photograph over the whole page. */
  readonly photo: BookPreviewDayPhoto | null
}

export interface BookPreviewPage {
  /** The page's id in a draft (spec 47); `null` in the automatic book, whose pages are not named. */
  readonly id: string | null
  readonly template: TemplateId
  /** Page widths the template covers: a `wide` one runs over a double page. */
  readonly span: 1 | 2
  readonly chapter: number | null
  readonly photos: readonly BookPreviewPhoto[]
  /** The page writes first names only under its photographs: no caption, mission or hearts. */
  readonly namesOnly?: boolean
  /** Spec 49, PR 5: the hour in the foot of this page (the host asked for it, and the page is one that carries it), or `null`. */
  readonly hourFoot: HourFoot | null
  /** Spec 53, P6: the number of the page and the name of its part of the book; `null` on a page that carries none. */
  readonly folio: Folio | null
  /** Where each photograph sits in this style, in the order of `photos`. */
  readonly slots: readonly (PreviewBox & {
    readonly contain: boolean
    readonly hero: boolean
    /** Where this photograph's caption goes, in points of the slot (`captionLayout`, spec 47, 4.3). */
    readonly caption: CaptionPlace
    /** Spec 53, P9: the photograph and its words on a page of several (Classique, Magazine), in percent of the page. */
    readonly under?: GridCell
    /** The centre of the crop the host chose (0 to 1); `null`: the photograph's `autoFocal`, then the centre. */
    readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    /**
     * Spec 53, P2: the point to crop around when `focal` is `null`; `null`: the centre, or a slot that holds its
     * photograph whole. Apart from `focal`, so the crop dialog never takes it for the host's choice.
     */
    readonly autoFocal: { readonly x: number; readonly y: number } | null
  })[]
  /** Spec 53, P10: what a `contents` or `stats` page shows of the day; `null`: the page is drawn as its template says. */
  readonly day: BookPreviewDay | null
  /** The boxes the page's texts are drawn in (the template's own). */
  readonly boxes: readonly PreviewBox[]
  /** La Gazette's section opening (spec 53, P14): where the print and the columns go, in millimetres of the page. */
  readonly lead: Lead | null
  /**
   * Spec 53, P12, on a `bleedPage` and a `bleedSpread`: is the photograph shown whole, and where do its caption and first
   * name go (percent of the template's width, a double page being one box).
   */
  readonly hero?: {
    /** Spec 53, P18: the first name is at the foot of the opening this page faces, not on the photograph. */
    readonly credited?: boolean
    readonly contain: boolean
    readonly caption: PreviewBox
    readonly author: PreviewBox
  }
  /** Spec 53, P18, on a large chapter opening: where its parts go and what its foot credits. */
  readonly opening?: {
    readonly layout: OpeningLayout
    /** The chapter's subtitle, a line at a time. */
    readonly meta: readonly string[]
    readonly credit: string | null
  }
  readonly messages: readonly { readonly text: string; readonly author: string | null }[]
  /** The first `messages` page carries the guest book's heading. */
  readonly firstMessages: boolean
  /** Spec 49: where each message of the page sits when the guest book is an object (postcards, cards...); absent for the plain and Gazette looks. */
  readonly guestbookPlaces?: readonly GuestbookPlace[]
  /** Spec 53, P7: the layout of a `messages` or `quote` page of the plain look, which both drawings follow. */
  readonly guestbookPlain?: GuestbookPlainLayout
  /** The photograph `guestbookPlain.photo` places. */
  readonly messagePhoto?: BookPreviewPhoto
  /** A `contactSheet`: the views circled in pencil (ids), and the words of its header. */
  readonly circled: readonly PhotoId[]
  readonly sheet: { readonly plate: string; readonly views: string; readonly hours: string } | null
  /** A `sticker6`: where its empty cases are, with the number each one stands for, and the range it covers. */
  readonly empties: readonly (PreviewBox & { readonly number: number })[]
  readonly stickerRange: string | null
  /** A `dedication` page: the host's words and signature. */
  readonly dedication: { readonly text: string; readonly signature: string } | null
  /** An `endpaper`: which of the four faces it is (0 and 1 at the front, 2 and 3 at the back) and, for a mosaic, its cells as indexes into `BookPreview.endpapers.tiles`. */
  readonly endpaper: { readonly leaf: number; readonly cells: readonly number[] } | null
  /** A `textPage`: the host's title and text. */
  readonly textPage: { readonly title: string; readonly text: string } | null
  /** A `missionOpen` or `missionSheet` (spec 49): the label, the prompt (`null` when it has none to print), the counts. */
  readonly mission: {
    readonly kicker: string
    readonly prompt: string | null
    readonly answers: string
    readonly others: string | null
  } | null
}

/** What Riso prints, and the colours its two inks make: the shadow of a title and the overlap (`bookRiso`). */
export interface BookPreviewRiso {
  readonly thanks: string
  readonly bye: string
  readonly proof: string
  readonly light: boolean
  readonly shadow: string
  readonly overlap: string
}

/** What La Gazette prints around the plan's figures, in the book's language (`bookGazette`). */
export interface BookPreviewGazette {
  readonly name: string
  readonly issue: string
  readonly edition: string
  readonly photos: string
  readonly guests: string
  readonly editions: string | null
  readonly front: string
  readonly standfirst: string
  readonly inIssue: string
  readonly letters: string
  readonly lettersCount: string
  readonly classifieds: string
  readonly ads: readonly string[]
  readonly ours: string
  readonly made: string
  readonly circulation: string
  readonly signoff: string
}

/** What the preview draws the curve with: the shapes `curveLayout` made for the style, and the colour each ink is in it. */
export interface CurveLook {
  readonly shapes: readonly CurveShape[]
  readonly palette: Readonly<Record<CurveInk, string>>
}

/** The thanks page (spec 53, P8): the names on the lines the PDF sets them on. */
export interface BookPreviewThanks {
  readonly heading: string
  /** The heading's place on the plain page; the other styles set theirs where they always did. */
  readonly headingBox: PreviewBox
  /** Sorted in the book's language, the other guests, counted, last; empty when no name is shown. */
  readonly names: readonly string[]
  /** Points. */
  readonly size: number
  readonly align: 'left' | 'center'
  readonly lines: readonly { readonly text: string; readonly box: PreviewBox }[]
}

/** The last page (spec 53, P8), laid out by `closingPageOf`. Boxes in percent of the page. */
export interface BookPreviewClosing {
  readonly photo: BookPreviewPhoto
  readonly contain: boolean
  readonly focal: BookFocal | null
  readonly autoFocal: BookFocal | null
  readonly box: PreviewBox
  readonly foot: { readonly kind: 'shade' | 'paper'; readonly top: number }
  readonly rows: readonly {
    readonly text: string
    readonly box: PreviewBox
    readonly role: 'title' | 'body' | 'authors'
    readonly size: number
    readonly floor: number
    readonly align: 'left' | 'center' | 'right'
  }[]
}

export interface BookPreview {
  readonly style: BookStyle
  readonly colours: BookColours
  /** What the style does to the page, as `bookStyles.ts` says it. */
  readonly look: {
    readonly fullBleed: boolean
    readonly polaroid: boolean
    readonly mount: BookStyleDef['mount']
    readonly cover: BookStyleDef['cover']
    readonly captionStyle: BookStyleDef['captionStyle']
    readonly chapterOpener: BookStyleDef['chapterOpener']
    readonly completionPage: boolean
    /** Spec 53, P12: the style has whole pages (`bleedPage`), which the editor then offers. */
    readonly heroPages: boolean
    readonly minBodySize: number
    /** Spec 49: the object the guest book is drawn as. */
    readonly guestbook?: GuestbookObject
  }
  readonly language: EventLanguage
  /** Spec 49: the endpapers the book asked for, `null` when none. */
  readonly endpapers: PreviewEndpapers | null
  readonly cover: {
    readonly title: string
    readonly subtitle: string
    readonly photo: BookPreviewPhoto
    /** Spec 53, P11: the style's own front cover where it changed, `null` for the others. */
    readonly front: FrontCoverLayout | null
    /** The frames of the roll of film, in order of arrival. */
    readonly roll: readonly BookPreviewCoverPhoto[]
    /** The photograph of the back cover and where it goes; `null` when the back shows none. */
    readonly back: {
      readonly photo: BookPreviewCoverPhoto
      readonly layout: BackCoverLayout
    } | null
    /** The host's crop of the cover photograph, `null` when they set none. */
    readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    /** Spec 53, P2: the point a cover that crops its photograph uses when `focal` is `null`. */
    readonly autoFocal: { readonly x: number; readonly y: number } | null
  }
  /** The plan's pages in order; the screen book adds the cover before and an inside cover. */
  readonly pages: readonly BookPreviewPage[]
  /** What the PDF will say it has: the plan's pages plus the cover and its inside. */
  readonly pageCount: number
  readonly photoCount: number
  /** Published photographs in the album now (clips left out). */
  readonly albumPhotos: number
  readonly chapters: readonly {
    readonly index: number
    readonly numeral: string
    /** The hour the chapter starts at, two digits, in the book's time zone (the `hour` opener). */
    readonly hour: string
    readonly title: string
    readonly subtitle: string
    readonly firstPage: number
    /** Whether this book prints the chapter's title and subtitle anywhere: the host is offered those only. */
    readonly printed: { readonly title: boolean; readonly subtitle: boolean }
    /** La Gazette's brief of the section: its short sentences, set on the line under the headline. */
    readonly brief: readonly string[]
    /** La Gazette's front page: the section's hours and count, without a moment's place (`''` in other styles). */
    readonly gridSubtitle?: string
    /** "Series 2" and "12 stickers stuck in this series" (Collection's opener). */
    readonly series: string
    readonly stickers: string
  }[]
  readonly contents: readonly ContentsEntry[]
  readonly stats: {
    readonly photos: number
    readonly photographers: number
    readonly hearts: number
    readonly messages: number
  }
  readonly texts: {
    readonly contents: string
    readonly statsTitle: string
    readonly statPhotos: string
    readonly statPhotographers: string
    readonly statHearts: string
    readonly statMessages: string
    readonly favourites: string
    readonly guestbook: string
    readonly createdWith: string
    readonly circledNote: string
    readonly emptyCase: string
    readonly collectionComplete: string
    /** The school-notebook cover's words (spec 49): the labels and the year of the evening. */
    readonly cahier: {
      readonly header: string
      readonly name: string
      readonly subject: string
      readonly year: string
      readonly yearValue: string
    }
    /** After the giant hour of the `hour` opener. */
    readonly hourSuffix: string
  }
  /** The words and figures of La Gazette's pages; `null` for every other style. */
  readonly gazette: BookPreviewGazette | null
  /** Riso's words and inks; `null` for every other style. */
  readonly riso: BookPreviewRiso | null
  /** Spec 49, PR 5: the evening's curve of the `timeline` page, or `null` when the plan has none. */
  readonly curve: (CurveView & CurveLook) | null
  /** Spec 49, PR 5: a page of photographs carries the hour of its first photograph in its foot. */
  readonly hourFooter: boolean
  /** The tally of a collection: the stickers stuck, and the numbers the evening had. */
  readonly completion: { readonly kept: number; readonly total: number; readonly holes: boolean }
  readonly thanks: BookPreviewThanks
  readonly closingNotes: readonly string[]
  /** Spec 53, P8: the last page as the photograph of the evening takes it; `null` when none is big enough. */
  readonly closing: BookPreviewClosing | null
  /** The host's line of the last page, above the mention. */
  readonly endNote: { readonly text: string; readonly box: PreviewBox } | null
  /**
   * Where each text of the book comes from, by the key `proofBook` uses (`title`, `subtitle`, `back`, `thanksTitle`,
   * `endNote`, `dedication`, `chapter:<i>:title`, `chapter:<i>:subtitle`). A key absent is `auto`: only the host's and the programme's texts are listed.
   */
  /** Spec 49: the missions the host took out of the draft, with their prompts, for 'Put back'. */
  readonly hiddenMissions: readonly { readonly id: string; readonly prompt: string }[]
  readonly textOrigins: Readonly<Record<string, BookTextOrigin>>
  /** What the measurer says of the host's texts and of the captions, at the place and size they are drawn. */
  readonly fits: BookFits
}
