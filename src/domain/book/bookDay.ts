import type { EventLanguage } from '../events/eventLanguage'
import type { PhotoId } from '../shared/ids'
import { chapterNameText, programmeWordsOf } from './bookChapters'
import { contentsEntries, type ContentsEntry } from './bookContents'
import { BOOK_DAY_TEXTS } from './bookDayTexts'
import type { BookHostTexts } from './bookHostTexts'
import type { BookPlan, PlanChapter } from './bookPlan'
import type { ProgrammeLabels } from './bookProgramme'
import type { BookStyleDef } from './bookStyles'
import { cropCeilingFor, withinCropCeiling } from './bookTemplates'
import { BOOK_TEXTS } from './bookTexts'
import { formatClock, localParts, partyDayOf } from './bookTime'

/**
 * Spec 53, P10: the `contents` and `stats` pages, drawn as the two halves of the day's timeline: one column per slot of time,
 * one thumbnail per photograph, the hours, and under them the chapters and their page numbers. Every choice is made here (which
 * pages, which columns, which photographs, when the plain list is used instead) and both the PDF and the preview draw the
 * result as it is. Each half stands on its own page, so that a dedication may separate them.
 *
 * Boxes are in percent of the cut page, sizes in points at 21 cm.
 */

/** Under this many photographs in the book: the plain list of contents. */
export const DAY_FROM_PHOTOS = 40
/** Past this many, a column shows its most loved only. */
export const DAY_CROWDED_PHOTOS = 200
export const DAY_ROWS = 8
export const DAY_CROWDED_ROWS = 4
/** Columns on one page. */
export const DAY_COLUMNS = 22
/** Empty slots kept as they are; a longer silence is one blank column. */
const DAY_SILENCE = 4
/** Under this many columns the band no longer reads as time passing. */
const DAY_FEWEST_COLUMNS = 12
/** A slot length is kept when its thumbnails take this share of the best one's room: the finer hour wins a near tie. */
const DAY_NEAR_BEST = 0.85
/** Minutes of a column: the shortest that fits the two pages. They all divide a day. */
const SLOTS = [5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 720, 1440] as const
/** The shortest column of a party over several days. */
const SEVERAL_DAYS_SLOT = 60
/** The smallest side of a photograph printed over a whole page: 150 dpi on 210 mm. */
const FULL_PAGE_PIXELS = 1240

/** Where the list of contents starts, and the figures facing it. */
const LIST_TOP = 26
/** A row of what is listed apart, under the chapters. */
const EXTRA_ROW = 6
/** The margin of both sides: the two pages may face either way, so nothing comes nearer the fold than this. */
export const DAY_MARGIN = 9
const WIDTH = 100 - 2 * DAY_MARGIN
const FRISE_BOTTOM = 62
const FRISE_HEIGHT = 35
const COLUMN_MAX = 12
const TILE_MAX = 10
const TILE_GAP = 0.35
/** A thumbnail's height over its width: from a little under a square (`1 / TILE_FLAT`) to a tall one. */
const TILE_TALL = 1.35
const TILE_FLAT = 1.2
/** Under this width a chapter's name is not set under its column: the names become a list. */
const NAME_WIDTH = 19
/** The size of a chapter's name under its column. */
const NAME_SIZE = 22
/** A word is measured in a little less than its box: the browser's measure is not pdfkit's to the point. */
const WORD_SLACK = 0.97
/** The size of the hours under the timeline. */
const TICK_SIZE = 12
/** The box an hour's label needs, in percent of page width, per letter at 10 pt. */
const TICK_LETTER = 1.05
/** The widest box of an hour's label. */
const TICK_MAX = 14
/** A silence this long between two party days makes a party of several days, as a whole day of photographs does. */
const NIGHT_MS = 4 * 3_600_000

/** A photograph of the evening, as the choices need it: when it came in and its shape. */
export interface DayMoment {
  readonly at: number
  readonly width: number
  readonly height: number
}

/** A line of text to be held whole: the box's width in percent of the page, the size asked for and the floor, in points. */
export interface DayLine {
  readonly text: string
  readonly role: 'title' | 'body'
  readonly width: number
  readonly size: number
  readonly floor: number
}

export interface DayBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface DayText {
  readonly text: string
  readonly box: DayBox
  readonly role: 'title' | 'body' | 'authors'
  readonly size: number
  /** The smallest size it takes, never cut. */
  readonly floor: number
  readonly align: 'left' | 'center' | 'right'
  readonly valign: 'top' | 'middle'
  readonly ink: 'ink' | 'accent'
  /** The chapter a name or its page number stands for: the preview opens its title from there. */
  readonly chapter?: number
}

export interface DayRule {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly ink: 'ink' | 'accent'
}

export interface DayTile {
  readonly photoId: PhotoId
  readonly box: DayBox
}

export interface DayPage {
  readonly texts: readonly DayText[]
  readonly rules: readonly DayRule[]
  readonly tiles: readonly DayTile[]
  /** A photograph over the whole page (La Magazine's second page), with nothing else on it, not even a number. */
  readonly photo: PhotoId | null
}

export interface BookDay {
  readonly contents: DayPage
  /** `null`: the plan has no figures page. */
  readonly stats: DayPage | null
}

export interface BookDayInput {
  readonly plan: BookPlan
  readonly style: Pick<BookStyleDef, 'id' | 'fullBleed' | 'minBodySize'>
  readonly language: EventLanguage
  readonly timeZone: string
  readonly host?: BookHostTexts | undefined
  readonly programme?: ProgrammeLabels | undefined
  /** The photographs of the evening by id; one the plan does not place never enters the pages. */
  readonly moments: Readonly<Record<string, DayMoment>>
  /**
   * The largest size, from `size` down to `floor` by the drawing's own steps, at which the text holds on one line of that width
   * in the style's face, or `null`: pdfkit and the browser break a word that does not, without a hyphen.
   */
  readonly lineSize: (line: DayLine) => number | null
  /** Never the full page photograph when another one can be. */
  readonly coverId?: PhotoId | null | undefined
}

interface Held extends DayMoment {
  readonly id: PhotoId
  readonly hearts: number
}

/**
 * Several days: more than one party day (cut at 5 a.m.), with a night's silence or a whole day between the first photograph
 * and the last. A party that runs on past 5 a.m. is one day.
 */
const isSeveralDays = (held: readonly Held[], timeZone: string): boolean =>
  new Set(held.map((photo) => partyDayOf(localParts(photo.at, timeZone)).dayNumber)).size > 1 &&
  (held[held.length - 1]!.at - held[0]!.at >= 24 * 3_600_000 ||
    held.some((photo, i) => i > 0 && photo.at - held[i - 1]!.at >= NIGHT_MS))

/** The photographs the book holds, each once, in order of arrival. */
const heldOf = ({ plan, moments }: BookDayInput): Held[] => {
  const ids = new Set<PhotoId>(plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)))
  return [...ids]
    .flatMap((id) => {
      const moment = moments[id]
      return moment === undefined ? [] : [{ id, ...moment, hearts: plan.hearts[id] ?? 0 }]
    })
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
}

/** Sorting is stable and `heldOf` is in order of arrival, then of id: a tie keeps that order. */
const byLove = (a: Held, b: Held): number => b.hearts - a.hearts || a.at - b.at

// -------------------------------------------------------------- the columns --

interface Column {
  /** The local minute the slot starts at, counted from 1970: `null` for the blank that stands for a long silence. */
  readonly start: number | null
  readonly photos: Held[]
}

const localMinute = (at: number, timeZone: string): number => {
  const parts = localParts(at, timeZone)
  return parts.dayNumber * 1440 + parts.hour * 60 + parts.minute
}

const columnsAt = (held: readonly Held[], slot: number, timeZone: string): Column[] => {
  const bySlot = new Map<number, Held[]>()
  for (const photo of held) {
    const key = Math.floor(localMinute(photo.at, timeZone) / slot)
    const known = bySlot.get(key)
    if (known === undefined) bySlot.set(key, [photo])
    else known.push(photo)
  }
  const columns: Column[] = []
  let previous: number | null = null
  for (const key of [...bySlot.keys()].sort((a, b) => a - b)) {
    if (previous !== null) {
      const silence = key - previous - 1
      if (silence > DAY_SILENCE) columns.push({ start: null, photos: [] })
      else
        for (let i = 1; i <= silence; i += 1)
          columns.push({ start: (previous + i) * slot, photos: [] })
    }
    columns.push({ start: key * slot, photos: bySlot.get(key)! })
    previous = key
  }
  return columns
}

/** The column a chapter starts in: the first one holding a photograph from its start on. */
const columnOf = (columns: readonly Column[], startMs: number): number => {
  const found = columns.findIndex((column) => column.photos.some((photo) => photo.at >= startMs))
  return found === -1 ? columns.length - 1 : found
}

/** Where the second page begins: a chapter or a silence near the middle, else the middle. */
const cutOf = (columns: readonly Column[], starts: readonly number[]): number => {
  const total = columns.length
  const middle = Math.ceil(total / 2)
  const candidates = [
    ...starts,
    ...columns.flatMap((column, i) => (column.start === null ? [i] : [])),
  ].filter(
    (at) =>
      at > 0 &&
      at < total &&
      at <= DAY_COLUMNS &&
      total - at <= DAY_COLUMNS &&
      Math.abs(at - total / 2) <= total / 4,
  )
  return candidates.sort((a, b) => Math.abs(a - total / 2) - Math.abs(b - total / 2))[0] ?? middle
}

// ------------------------------------------------------------------- texts --

interface Chapter {
  readonly index: number
  readonly column: number
  readonly name: string
  readonly page: number
}

/**
 * A chapter's name under the timeline: the host's, else the programme's moment; without either, the hour it starts at
 * (the time-of-day title would only repeat what the axis says).
 */
const nameOf = (chapter: PlanChapter, input: BookDayInput, severalDays: boolean): string => {
  const { language, timeZone, host, programme } = input
  const own = host?.chapters[chapter.index]?.title
  if (own !== undefined && own !== null) return own
  if (programmeWordsOf(chapter, programme) !== undefined)
    return chapterNameText(chapter, language, programme)
  const parts = localParts(chapter.startMs, timeZone)
  const clock = formatClock(parts.hour, parts.minute, language)
  return severalDays ? `${weekdayOf(partyDayOf(parts).weekday, language)} ${clock}` : clock
}

/**
 * Collection's titles are printed in capitals. They are written so here, so that the PDF, the preview and the measure of a
 * word read the same letters.
 */
const titleCase = (value: string, { style, language }: BookDayInput): string =>
  style.id === 'collection' ? value.toLocaleUpperCase(language) : value

/** "Sat", "sam.": 1970-01-04 was a Sunday. */
const weekdayOf = (weekday: number, language: EventLanguage): string =>
  new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(1970, 0, 4 + weekday)),
  )

const hourText = (hour: number, language: EventLanguage): string => {
  if (hour === 0) return BOOK_DAY_TEXTS[language].midnight
  switch (language) {
    case 'en':
      return `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`
    case 'de':
      return `${hour} Uhr`
    case 'it':
      return `${hour}:00`
    case 'nl':
      return `${hour} uur`
    case 'pt':
      return `${hour}h`
    default:
      return `${hour} h`
  }
}

const text = (
  value: string,
  box: DayBox,
  role: DayText['role'],
  size: number,
  floor: number,
  more: Partial<Pick<DayText, 'align' | 'valign' | 'ink'>> = {},
): DayText => ({
  text: value,
  box,
  role,
  size: Math.max(size, floor),
  floor,
  align: 'left',
  valign: 'top',
  ink: 'ink',
  ...more,
})

/** The smallest sizes of the two pages: the style's own, and never under these. */
const floorsOf = (style: BookDayInput['style']) => ({
  small: Math.max(8, style.minBodySize),
  body: Math.max(9, style.minBodySize),
})

const figuresOf = ({ plan, language }: BookDayInput): string =>
  BOOK_DAY_TEXTS[language].sentence({
    photos: plan.counts.photos,
    guests: plan.counts.photographers,
    hearts: plan.counts.hearts,
    messages: plan.includedMessages,
  })

// ----------------------------------------------------------------- timeline --

interface Half {
  readonly columns: readonly Column[]
  readonly chapters: readonly Chapter[]
}

/**
 * The hours, each under its own column: a label is never moved aside. One that would run into the one before it, or past the
 * margin, is left out.
 */
const ticksOf = (
  half: Half,
  columnWidth: number,
  severalDays: boolean,
  language: EventLanguage,
  floor: number,
): DayText[] => {
  const size = Math.max(TICK_SIZE, floor)
  const ticks: { readonly x: number; readonly label: string }[] = []
  let free = -Infinity
  let lastDay = -1
  half.columns.forEach((column, i) => {
    if (column.start === null || column.start % 60 !== 0) return
    const x = DAY_MARGIN + i * columnWidth
    const hour = Math.floor(column.start / 60) % 24
    // The party day of a local minute: the night after it belongs to it (5 a.m.), and 1970-01-01 was a Thursday.
    const day = Math.floor((column.start - 5 * 60) / 1440)
    const plain = hourText(hour, language)
    const label =
      severalDays && day !== lastDay ? `${weekdayOf((day + 4) % 7, language)} ${plain}` : plain
    const need = (label.length * TICK_LETTER * size) / 10
    if (x < free || x + need > 100 - DAY_MARGIN) return
    free = x + Math.max(need, severalDays ? TICK_MAX : 9)
    lastDay = day
    ticks.push({ x, label })
  })
  return ticks.map(({ x, label }, i) => {
    const next = ticks[i + 1]?.x ?? 100 - DAY_MARGIN
    const w = Math.min(TICK_MAX, next - x, 100 - DAY_MARGIN - x)
    return text(label, { x, y: 63.8, w, h: 3.6 }, 'body', TICK_SIZE, floor)
  })
}

const chapterTexts = (half: Half, columnWidth: number, input: BookDayInput): DayText[] => {
  const { small, body } = floorsOf(input.style)
  const words = BOOK_DAY_TEXTS[input.language]
  const chapters = half.chapters
  const count = chapters.length
  /** The largest size at which no word of the names is broken in that width, or `null`. */
  const wordsSize = (
    role: DayLine['role'],
    width: number,
    size: number,
    floor: number,
  ): number | null => {
    let least = size
    for (const chapter of chapters) {
      const name = role === 'title' ? titleCase(chapter.name, input) : chapter.name
      // A no-break space is not a place to break at.
      for (const word of name.split(/[ \n-]+/).filter(Boolean)) {
        const held = input.lineSize({ text: word, role, width: width * WORD_SLACK, size, floor })
        if (held === null) return null
        least = Math.min(least, held)
      }
    }
    return least
  }
  const listed = (): DayText[] => {
    const across = count > 4 ? 2 : 1
    const rows = Math.ceil(count / across)
    const height = Math.min(5.4, 15 / rows)
    const width = (WIDTH - (across - 1) * 3) / across
    const size = wordsSize('body', width, Math.max(11, small), small) ?? small
    return chapters.map((chapter, i) => ({
      ...text(
        `${chapter.name}, ${words.page(chapter.page)}`,
        {
          x: DAY_MARGIN + Math.floor(i / rows) * (width + 3),
          y: 68.5 + (i % rows) * height,
          w: width,
          h: height - 0.2,
        },
        'body',
        size,
        small,
        { valign: 'middle' },
      ),
      chapter: chapter.index,
    }))
  }
  if (count * NAME_WIDTH > WIDTH) return listed()
  const left: number[] = []
  chapters.forEach((chapter, i) => {
    const wanted = DAY_MARGIN + chapter.column * columnWidth
    const least = i === 0 ? DAY_MARGIN : left[i - 1]! + NAME_WIDTH
    left.push(Math.min(Math.max(wanted, least), 100 - DAY_MARGIN - (count - i) * NAME_WIDTH))
  })
  left[0] = Math.min(left[0]!, 100 - DAY_MARGIN - 40)
  // One width for the page: names of one length are then set at one size.
  const w = Math.min(
    ...left.map((x, i) => (i === count - 1 ? 100 - DAY_MARGIN - x : left[i + 1]! - x - 1.5)),
  )
  const size = wordsSize('title', w, Math.max(NAME_SIZE, body), body)
  if (size === null) return listed()
  // Short names all hold on one line: the page numbers then come up under them.
  const oneLine = chapters.every(
    (chapter) =>
      input.lineSize({
        text: titleCase(chapter.name, input),
        role: 'title',
        width: w * WORD_SLACK,
        size,
        floor: size,
      }) !== null,
  )
  return chapters.flatMap((chapter, i) => {
    const x = left[i]!
    return [
      text(chapter.name, { x, y: 68.5, w, h: 10.5 }, 'title', size, body),
      text(words.page(chapter.page), { x, y: oneLine ? 75 : 79.8, w, h: 4 }, 'authors', 14, small, {
        ink: 'accent',
      }),
    ].map((line) => ({ ...line, chapter: chapter.index }))
  })
}

const halfPage = (
  half: Half,
  columnWidth: number,
  tile: { readonly w: number; readonly h: number },
  cap: number,
  severalDays: boolean,
  input: BookDayInput,
  head: DayText,
  after: readonly ContentsEntry[],
): DayPage => {
  const { small } = floorsOf(input.style)
  const { w: width, h: height } = tile
  const tiles = half.columns.flatMap((column, i) =>
    [...column.photos]
      .sort(byLove)
      .slice(0, cap)
      .sort((a, b) => a.at - b.at)
      .map((photo, row): DayTile => ({
        photoId: photo.id,
        box: {
          x: DAY_MARGIN + i * columnWidth + (columnWidth - width) / 2,
          y: FRISE_BOTTOM - (row + 1) * height - row * TILE_GAP,
          w: width,
          h: height,
        },
      })),
  )
  const words = BOOK_DAY_TEXTS[input.language]
  return {
    texts: [
      head,
      ...ticksOf(half, columnWidth, severalDays, input.language, small),
      ...chapterTexts(half, columnWidth, input),
      ...after.map((entry, i) =>
        text(
          `${entry.label}, ${words.page(entry.page)}`,
          { x: DAY_MARGIN, y: 84 + i * 3.5, w: WIDTH, h: 3.4 },
          'body',
          13,
          small,
          { align: 'right' },
        ),
      ),
    ],
    rules: [{ x: DAY_MARGIN, y: FRISE_BOTTOM + 0.7, w: WIDTH, ink: 'ink' }],
    tiles,
    photo: null,
  }
}

/** The two pages' columns for one length of slot, and the thumbnail they leave room for. */
interface Arrangement {
  readonly columns: readonly Column[]
  readonly first: Half
  readonly second: Half
  readonly columnWidth: number
  readonly tile: { readonly w: number; readonly h: number }
  /** Photographs left out of their column. */
  readonly hidden: number
  /** The room the thumbnails take on the paper. */
  readonly ink: number
}

const arrangementOf = (
  columns: readonly Column[],
  cap: number,
  chapterList: readonly Omit<Chapter, 'column'>[],
  starts: readonly number[],
): Arrangement => {
  const chapters = chapterList.map((chapter, i) => ({
    ...chapter,
    column: columnOf(columns, starts[i]!),
  }))
  const cut = cutOf(
    columns,
    chapters.map((chapter) => chapter.column),
  )
  // A blank column at the edge of a page stands for nothing there.
  const firstEnd = columns[cut - 1]?.start === null ? cut - 1 : cut
  const secondStart = columns[cut]?.start === null ? cut + 1 : cut
  const first: Half = {
    columns: columns.slice(0, firstEnd),
    chapters: chapters.filter((chapter) => chapter.column < secondStart),
  }
  const here = chapters
    .filter((chapter) => chapter.column >= secondStart)
    .map((chapter) => ({ ...chapter, column: chapter.column - secondStart }))
  // The second page stands alone: a chapter that runs on from the first one is named again.
  const running = first.chapters[first.chapters.length - 1]
  const second: Half = {
    columns: columns.slice(secondStart),
    chapters:
      here[0]?.column === 0 || running === undefined ? here : [{ ...running, column: 0 }, ...here],
  }
  const rows = Math.max(1, ...columns.map((column) => Math.min(cap, column.photos.length)))
  const columnWidth = Math.min(
    COLUMN_MAX,
    WIDTH / Math.max(first.columns.length, second.columns.length, 1),
  )
  const tallest = (FRISE_HEIGHT - (rows - 1) * TILE_GAP) / rows
  const w = Math.min(columnWidth - TILE_GAP, TILE_MAX, tallest * TILE_FLAT)
  const tile = { w, h: Math.min(tallest, w * TILE_TALL) }
  const count = (all: number): number =>
    columns.reduce((sum, column) => sum + Math.min(all, column.photos.length), 0)
  const shown = count(cap)
  return {
    columns,
    first,
    second,
    columnWidth,
    tile,
    hidden: count(Infinity) - shown,
    ink: shown * tile.w * tile.h,
  }
}

/**
 * How long a column lasts: the slot whose thumbnails take the most of the page, so that a sparse party gets longer slices and
 * larger pictures. Up to `DAY_CROWDED_PHOTOS` no slot may hide more photographs than the best of them; the finer slot wins a
 * near tie, so that the hours still read. `null` for an event spread over more days than the two pages have columns, even
 * at a day a column: there is no band to draw then.
 */
const arrangementFor = (
  held: readonly Held[],
  severalDays: boolean,
  cap: number,
  input: BookDayInput,
  chapterList: readonly Omit<Chapter, 'column'>[],
): Arrangement | null => {
  const starts = input.plan.chapters.map((chapter) => chapter.startMs)
  const all = SLOTS.filter((slot) => !severalDays || slot >= SEVERAL_DAYS_SLOT)
    .map((slot) => columnsAt(held, slot, input.timeZone))
    .filter((columns) => columns.length <= 2 * DAY_COLUMNS)
  if (all.length === 0) return null
  const long = all.filter((columns) => columns.length >= DAY_FEWEST_COLUMNS)
  const options = (long.length > 0 ? long : all).map((columns) =>
    arrangementOf(columns, cap, chapterList, starts),
  )
  const fewest = Math.min(...options.map((option) => option.hidden))
  const whole =
    held.length > DAY_CROWDED_PHOTOS ? options : options.filter((o) => o.hidden === fewest)
  const best = Math.max(...whole.map((option) => option.ink))
  return whole.find((option) => option.ink >= best * DAY_NEAR_BEST)!
}

/** The band of the day over the two pages, or `null` when no length of column holds the event. */
const timeline = (
  held: readonly Held[],
  severalDays: boolean,
  input: BookDayInput,
): BookDay | null => {
  const { plan, language } = input
  const chapterList = plan.chapters.map((chapter) => ({
    index: chapter.index,
    name: nameOf(chapter, input, severalDays),
    page: chapter.firstPage,
  }))
  const cap = held.length > DAY_CROWDED_PHOTOS ? DAY_CROWDED_ROWS : DAY_ROWS
  const arrangement = arrangementFor(held, severalDays, cap, input, chapterList)
  if (arrangement === null) return null
  const { first, second, columnWidth, tile } = arrangement
  const words = BOOK_DAY_TEXTS[language]
  const { body } = floorsOf(input.style)
  return {
    contents: halfPage(
      first,
      columnWidth,
      tile,
      cap,
      severalDays,
      input,
      text(
        severalDays ? words.days : words.title,
        { x: DAY_MARGIN, y: 9, w: WIDTH, h: 12 },
        'title',
        44,
        18,
      ),
      [],
    ),
    stats: halfPage(
      second,
      columnWidth,
      tile,
      cap,
      severalDays,
      input,
      text(figuresOf(input), { x: DAY_MARGIN, y: 10.5, w: WIDTH, h: 15 }, 'title', 24, body),
      contentsEntries(plan, language, input.host, input.programme).slice(plan.chapters.length),
    ),
  }
}

// --------------------------------------------------------------- the lists --

/** The photograph over La Magazine's second page: the most loved that a square page can take. */
const fullPageOf = (held: readonly Held[], input: BookDayInput): PhotoId | null => {
  const ceiling = cropCeilingFor('full', input.style.fullBleed)
  const fits = held
    .filter(
      (photo) =>
        Math.min(photo.width, photo.height) >= FULL_PAGE_PIXELS &&
        withinCropCeiling(
          1 - Math.min(photo.width, photo.height) / Math.max(photo.width, photo.height),
          ceiling,
        ),
    )
    .sort(byLove)
  return (fits.find((photo) => photo.id !== input.coverId) ?? fits[0])?.id ?? null
}

/** The figures of the evening, large, under a heading of the same size and place as the contents'. */
const figuresPage = (input: BookDayInput, size: number): DayPage => {
  const { plan, language } = input
  const { body } = floorsOf(input.style)
  const words = BOOK_TEXTS[language]
  const cells = (
    [
      [plan.counts.photos, words.statPhotos(plan.counts.photos)],
      [plan.counts.photographers, words.statPhotographers(plan.counts.photographers)],
      [plan.counts.hearts, words.statHearts(plan.counts.hearts)],
      [plan.includedMessages, words.statMessages(plan.includedMessages)],
    ] as const
  ).filter(([value]) => value > 0)
  const across = (WIDTH - 4) / 2
  return {
    texts: [
      text(words.statsTitle, { x: DAY_MARGIN, y: 9, w: WIDTH, h: 13 }, 'title', size, 18),
      ...cells.flatMap(([value, label], i) => {
        const x = DAY_MARGIN + (i % 2) * (across + 4)
        const y = LIST_TOP + 2 + Math.floor(i / 2) * 24
        return [
          text(value.toLocaleString(language), { x, y, w: across, h: 12 }, 'title', 54, 24, {
            ink: 'accent',
          }),
          text(label, { x, y: y + 13, w: across, h: 6 }, 'body', 14, body),
        ]
      }),
    ],
    rules: [{ x: DAY_MARGIN, y: LIST_TOP - 1.5, w: WIDTH, ink: 'accent' }],
    tiles: [],
    photo: null,
  }
}

/** The list of contents: large and typographic in La Magazine, with a photograph per chapter elsewhere. */
const list = (
  held: readonly Held[],
  magazine: boolean,
  input: BookDayInput,
  full: PhotoId | null,
): BookDay => {
  const { plan, language } = input
  const { small, body } = floorsOf(input.style)
  const entries = contentsEntries(plan, language, input.host, input.programme)
  const words = BOOK_DAY_TEXTS[language]
  const top = LIST_TOP
  const bottom = magazine ? 80 : 89
  // What is not a chapter has no photograph: it is set apart under a rule, at the margin.
  const extras = magazine ? [] : entries.slice(plan.chapters.length)
  const listedRows = entries.length - extras.length
  const apart = extras.length === 0 ? 0 : extras.length * EXTRA_ROW + 4
  const row = Math.min(magazine ? 10 : 15, (bottom - top - apart) / Math.max(1, listedRows))
  const texts: DayText[] = [
    text(
      magazine ? words.title : BOOK_TEXTS[language].contents,
      { x: DAY_MARGIN, y: 9, w: WIDTH, h: 13 },
      'title',
      magazine ? 44 : 32,
      18,
    ),
  ]
  const rules: DayRule[] = []
  const tiles: DayTile[] = []
  const number = 9
  const side = Math.min(row * 0.88, 13)
  entries.slice(0, entries.length - extras.length).forEach((entry, i) => {
    const y = top + i * row
    // The contents lines lead with the chapter's numeral; this list has its own order.
    const chapter = plan.chapters[i]
    const label =
      chapter === undefined
        ? entry.label
        : (input.host?.chapters[chapter.index]?.title ??
          chapterNameText(chapter, language, input.programme))
    const box = { y: y + 0.3, h: row - 0.6 }
    const from = texts.length
    const named = (): void => {
      if (chapter === undefined) return
      for (let at = from; at < texts.length; at += 1)
        texts[at] = { ...texts[at]!, chapter: chapter.index }
    }
    if (magazine) {
      rules.push({ x: DAY_MARGIN, y, w: WIDTH, ink: 'ink' })
      texts.push(
        text(String(entry.page), { x: DAY_MARGIN, w: number, ...box }, 'title', 22, body, {
          ink: 'accent',
          valign: 'middle',
        }),
        text(
          label,
          { x: DAY_MARGIN + number + 3, w: WIDTH - number - 3, ...box },
          'title',
          22,
          body,
          { valign: 'middle' },
        ),
      )
      named()
      return
    }
    // Outside La Magazine only the chapters are left here.
    const { startMs, endMs } = chapter!
    const best = held.filter((photo) => photo.at >= startMs && photo.at <= endMs).sort(byLove)[0]
    if (best !== undefined)
      tiles.push({
        photoId: best.id,
        box: { x: DAY_MARGIN, y: y + (row - side) / 2, w: side, h: side },
      })
    const left = DAY_MARGIN + side + 3
    texts.push(
      text(label, { x: left, w: WIDTH - side - 3 - number - 2, ...box }, 'title', 18, body, {
        valign: 'middle',
      }),
      text(
        String(entry.page),
        { x: 100 - DAY_MARGIN - number, w: number, ...box },
        'authors',
        13,
        small,
        {
          ink: 'accent',
          align: 'right',
          valign: 'middle',
        },
      ),
    )
    named()
  })
  if (extras.length > 0) {
    const under = top + listedRows * row + 2
    rules.push({ x: DAY_MARGIN, y: under, w: WIDTH, ink: 'ink' })
    extras.forEach((entry, i) => {
      const box = { y: under + 1.5 + i * EXTRA_ROW, h: EXTRA_ROW - 0.4 }
      texts.push(
        text(entry.label, { x: DAY_MARGIN, w: WIDTH - number - 2, ...box }, 'title', 16, body, {
          valign: 'middle',
        }),
        text(
          String(entry.page),
          { x: 100 - DAY_MARGIN - number, w: number, ...box },
          'authors',
          13,
          small,
          { ink: 'accent', align: 'right', valign: 'middle' },
        ),
      )
    })
  }
  if (magazine) {
    rules.push({ x: DAY_MARGIN, y: top + entries.length * row, w: WIDTH, ink: 'ink' })
    texts.push(
      text(figuresOf(input), { x: DAY_MARGIN, y: 82.5, w: WIDTH, h: 7 }, 'body', 11, small),
    )
  }
  const figures = plan.pages.some((page) => page.template === 'stats')
    ? figuresPage(input, magazine ? 44 : 32)
    : null
  return {
    contents: { texts, rules, tiles, photo: null },
    stats: full === null ? figures : { texts: [], rules: [], tiles: [], photo: full },
  }
}

const cased = (page: DayPage, input: BookDayInput): DayPage => ({
  ...page,
  texts: page.texts.map((line) =>
    line.role === 'title' ? { ...line, text: titleCase(line.text, input) } : line,
  ),
})

/** The two pages of a plan, or `null` for a plan without a contents page (one chapter): nothing changes then. */
export const bookDayOf = (input: BookDayInput): BookDay | null => {
  const { plan, style, timeZone } = input
  if (!plan.pages.some((page) => page.template === 'contents')) return null
  const held = heldOf(input)
  const magazine = style.id === 'magazine'
  // The two halves need a page each.
  const whole =
    held.length >= DAY_FROM_PHOTOS && plan.pages.some((page) => page.template === 'stats')
  const day =
    (whole && !magazine ? timeline(held, isSeveralDays(held, timeZone), input) : null) ??
    list(held, magazine, input, whole && magazine ? fullPageOf(held, input) : null)
  return {
    contents: cased(day.contents, input),
    stats: day.stats === null ? null : cased(day.stats, input),
  }
}
