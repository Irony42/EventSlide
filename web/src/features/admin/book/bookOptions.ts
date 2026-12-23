import type { AlbumBookPreviewInput } from '../../../lib/api/client'
import type {
  AlbumBookDto,
  AlbumBookSelection,
  AlbumBookStyle,
  BookOptionsV2,
} from '../../../lib/api/dto'
import {
  BOOK_LENGTH_TARGET,
  BOOK_LENGTHS,
  defaultBookStyle,
  type BookLength,
  type BookPrintPreset,
  BOOK_PRINT_PRESETS,
} from '../../../lib/bookStyle'
import type { ThemeAmbiance } from '../../../lib/api/dto'
import type { Sheet } from './bookSpreads'

/** The covers and chapter openers the host may choose (spec 46, 8.3; the server's `BookDesignOptions`). `auto` is the style's own. */
export const BOOK_COVER_CHOICES = [
  'auto',
  'plain',
  'photoFull',
  'cloth',
  'masthead',
  'typeBig',
  'cahier',
  'roll',
] as const
export const BOOK_OPENER_CHOICES = [
  'auto',
  'hour',
  'contact',
  'bandeau',
  'glassine',
  'tab',
  'flat',
] as const
export type BookCoverChoice = (typeof BOOK_COVER_CHOICES)[number]
export type BookOpenerChoice = (typeof BOOK_OPENER_CHOICES)[number]

/** What a stored choice stands for: `auto` when there is none or it is one this app does not know. */
export const coverChoiceOf = (stored: string | undefined): BookCoverChoice =>
  BOOK_COVER_CHOICES.find((choice) => choice === stored) ?? 'auto'
export const openerChoiceOf = (stored: string | undefined): BookOpenerChoice =>
  BOOK_OPENER_CHOICES.find((choice) => choice === stored) ?? 'auto'

/**
 * What the host has chosen on the book page: the settings as the form holds them, which is not
 * quite what the API takes (a length and an "all" switch stand for one `selection`).
 */
export interface BookChoices {
  readonly title: string
  readonly subtitle: string
  readonly style: AlbumBookStyle
  readonly cover: BookCoverChoice
  readonly opener: BookOpenerChoice
  /** Every photograph, when the album fits the book. */
  readonly all: boolean
  readonly length: BookLength
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly guestbook: boolean
  /** Spec 49: a double page for each mission the guests answered (offered, and ticked for a first book). */
  readonly missions: boolean
  /** Spec 49: the pages glued inside the covers (`none`: no page). */
  readonly endpapers: EndpapersChoice
  /** Spec 49: how the guest book words are drawn (`auto`: the style's own look). */
  readonly guestbookObject: GuestbookChoice
  readonly print: boolean
  /** Spec 48: the printer preset, meaningful only when `print` is on. */
  readonly printPreset: BookPrintPreset
  /** Spec 49, PR 5: the evening's curve (offered from `CURVE_OFFERED_FROM` photographs) and the hour in the foot of a page. */
  readonly timeline: boolean
  readonly hourFooter: boolean
  /** The automatic retouch of the photographs (spec 48): on unless the last book was made without it. */
  readonly retouch: boolean
}

/** Spec 49, section 5: the host is offered the curve of the evening from this many photographs (mirrors `CURVE_OFFERED_FROM`). */
export const CURVE_OFFERED_FROM = 60
export const GUESTBOOK_CHOICES = [
  'auto',
  'postcards',
  'letters',
  'columns',
  'cards',
  'pencil',
  'back',
] as const
export type GuestbookChoice = (typeof GUESTBOOK_CHOICES)[number]

/** The choice a stored option stands for: `auto` when absent or unknown. */
export const guestbookChoiceOf = (stored: string | undefined): GuestbookChoice =>
  GUESTBOOK_CHOICES.find((choice) => choice === stored) ?? 'auto'

/** The preset a stored option stands for: `standard` when absent or unknown. */
export const printPresetOf = (stored: string | undefined): BookPrintPreset =>
  BOOK_PRINT_PRESETS.find((preset) => preset === stored) ?? 'standard'

export const ENDPAPER_CHOICES = ['none', 'colour', 'pattern', 'mosaic'] as const
export type EndpapersChoice = (typeof ENDPAPER_CHOICES)[number]

/** The choice a stored option stands for: `none` when absent or unknown. */
export const endpapersChoiceOf = (stored: string | undefined): EndpapersChoice =>
  ENDPAPER_CHOICES.find((choice) => choice === stored) ?? 'none'

export type StoredBook = Exclude<AlbumBookDto, { status: 'none' }>

/** The length a stored selection stands for, `medium` when it is not a selection. */
export const lengthOf = (selection: AlbumBookSelection | undefined): BookLength =>
  BOOK_LENGTHS.find(
    (length) => selection?.kind === 'best' && BOOK_LENGTH_TARGET[length] === selection.target,
  ) ?? 'medium'

/** The browser's own zone, which the book writes its dates in. `UTC` where it cannot be read. */
export const browserTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/**
 * The choices the page opens on: the last book's own when there is one, otherwise what the event
 * suggests (its name, the style of its ambiance, every photograph when the book holds them).
 */
export const initialChoices = (
  last: { readonly options: BookOptionsV2 } | null,
  event: { readonly name: string; readonly ambiance: ThemeAmbiance },
  albumPhotos: number,
  maxPhotos: number,
): BookChoices => {
  const options = last?.options
  return {
    title: options?.title ?? event.name,
    subtitle: options?.subtitle ?? '',
    style: options?.style ?? defaultBookStyle(event.ambiance),
    cover: coverChoiceOf(options?.cover),
    opener: openerChoiceOf(options?.opener),
    all: albumPhotos <= maxPhotos && (options === undefined || options.selection.kind === 'all'),
    length: lengthOf(options?.selection),
    showAuthors: options?.showAuthors ?? true,
    showCaptions: options?.showCaptions ?? true,
    guestbook: options?.includeGuestbook ?? true,
    // A first book offers the chapter ticked (it makes no page when no mission was answered three times); a stored book keeps its own.
    missions: last === null ? true : (options?.missions ?? false),
    endpapers: endpapersChoiceOf(options?.endpapers),
    guestbookObject: guestbookChoiceOf(options?.guestbook),
    print: options?.printVersion ?? false,
    printPreset: printPresetOf(options?.printPreset),
    timeline: options?.timeline === true,
    hourFooter: options?.hourFooter === true,
    retouch: options?.autoRetouch !== false,
  }
}

/** What the box lets a book be, and what the album holds now: the choices that are really possible. */
export interface BookLimits {
  readonly photos: number
  readonly messages: number
  readonly maxPhotos: number
  readonly maxMessages: number
  readonly printOffered: boolean
}

/**
 * The options the server is asked about, for the preview and for the request alike: a choice that
 * stopped being possible (every photograph, once the album outgrew the book; the guest book of an
 * album with no message) is not the one sent.
 */
export const optionsOf = (
  choices: BookChoices,
  limits: BookLimits,
): AlbumBookPreviewInput & {
  readonly printVersion: boolean
  readonly printPreset?: BookPrintPreset | undefined
  readonly autoRetouch: false | undefined
} => ({
  title: choices.title,
  subtitle: choices.subtitle,
  style: choices.style,
  // `auto` is no option at all: a book without a choice stays the style as it always was.
  ...(choices.cover === 'auto' ? {} : { cover: choices.cover }),
  ...(choices.opener === 'auto' ? {} : { opener: choices.opener }),
  selection:
    choices.all && limits.photos <= limits.maxPhotos
      ? { kind: 'all' }
      : { kind: 'best', target: BOOK_LENGTH_TARGET[choices.length] },
  showAuthors: choices.showAuthors,
  showCaptions: choices.showCaptions,
  includeGuestbook: limits.messages > 0 && choices.guestbook,
  ...(choices.missions ? { missions: true } : {}),
  endpapers: choices.endpapers === 'none' ? undefined : choices.endpapers,
  guestbook: choices.guestbookObject === 'auto' ? undefined : choices.guestbookObject,
  printVersion: limits.printOffered && choices.print,
  // `standard` is the absent option: the file made before presets.
  printPreset:
    limits.printOffered && choices.print && choices.printPreset !== 'standard'
      ? choices.printPreset
      : undefined,
  timeline: choices.timeline && limits.photos >= CURVE_OFFERED_FROM,
  hourFooter: choices.hourFooter,
  // Absent is on (spec 48): only a refusal is sent, so a book kept on the default stores nothing new.
  autoRetouch: choices.retouch ? undefined : false,
  timeZone: browserTimeZone(),
})

/** What a change of setting asks the preview to show: the cover for a title, the guest book... */
export type LookAt =
  | 'cover'
  | 'opener'
  | 'messages'
  | 'captions'
  | 'authors'
  | 'timeline'
  | 'hourFooter'
  | 'missions'
  | 'endpapers'

export const SHEET_WANTED: Readonly<Record<LookAt, (sheet: Sheet) => boolean>> = {
  cover: (sheet) => sheet.kind === 'cover',
  opener: (sheet) => sheet.kind === 'page' && sheet.page.template === 'chapter',
  messages: (sheet) => sheet.kind === 'page' && sheet.page.template === 'messages',
  missions: (sheet) => sheet.kind === 'page' && sheet.page.template === 'missionOpen',
  captions: (sheet) =>
    sheet.kind === 'page' && sheet.page.photos.some((photo) => photo.caption !== null),
  timeline: (sheet) => sheet.kind === 'page' && sheet.page.template === 'timeline',
  hourFooter: (sheet) => sheet.kind === 'page' && sheet.page.hourFoot != null,
  endpapers: (sheet) => sheet.kind === 'page' && sheet.page.template === 'endpaper',
  authors: (sheet) =>
    sheet.kind === 'page' && sheet.page.photos.some((photo) => photo.author !== null),
}
