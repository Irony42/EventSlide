import { instantToLocalInput } from '../../../lib/invite/inviteTexts'
import type { PreparationDto, PreparationItemDto, PreparationKey } from '../../../lib/api/dto'
import type { EventSection } from '../eventLayout/eventSections'
import type { UiText } from '../../../lib/i18n/translations'
import type { EventActionGlyph } from '../components/EventActionIcon'

/**
 * What the preparation card and page draw from the server's answer (spec 41, surface: the owner of a draft).
 *
 * The server decides what is done, what is next and what is folded; this file only picks which lines to
 * show where and how, so a component never carries a rule. Nothing here reads a clock but through its
 * arguments.
 */

/**
 * The page each line leads to, under `/admin/events/:slug/`: the date and the moderation mode are both settings.
 * The date names its section, the page's last, which the settings page opens and scrolls to; the moderation
 * mode is the first thing of the section the page opens on anyway.
 */
export const LINE_PATH: Readonly<Record<PreparationKey, string>> = {
  schedule: 'settings#schedule',
  appearance: 'appearance',
  moderation: 'settings',
  invitations: 'invitations',
  rsvps: 'rsvps',
  print: 'print',
  rehearsal: 'test',
  moderator: 'moderators',
}

/** Each line's icon is its menu entry's. */
export const LINE_GLYPH: Readonly<Record<PreparationKey, EventActionGlyph>> = {
  schedule: 'settings',
  appearance: 'appearance',
  moderation: 'moderate',
  invitations: 'invitations',
  rsvps: 'rsvps',
  print: 'print',
  rehearsal: 'rehearsal',
  moderator: 'moderators',
}

/** The three lines the host may agree to in a word, besides doing them. */
export type AgreementKey = 'appearance' | 'moderation' | 'invitations'

export const isAgreement = (key: PreparationKey): key is AgreementKey =>
  key === 'appearance' || key === 'moderation' || key === 'invitations'

/** The lines the page draws: the server hides the ones that make no sense yet (the replies before the invitation). */
export const shownItems = (data: PreparationDto): readonly PreparationItemDto[] =>
  data.items.filter((item) => item.state !== 'hidden')

/** The rehearsal that opened the wall and has not yet had its photo shown: half done. */
export const isPartial = (item: PreparationItemDto): boolean =>
  item.key === 'rehearsal' &&
  item.state === 'todo' &&
  item.wallSeenAt !== undefined &&
  item.wallSeenAt !== null

export type CellState = 'done' | 'partial' | 'todo'

export interface Cell {
  readonly key: PreparationKey
  readonly state: CellState
}

/** One cell of the progress bar per required line, in the list's order. */
export const cellsOf = (data: PreparationDto): readonly Cell[] =>
  shownItems(data)
    .filter((item) => !item.optional)
    .map((item) => ({
      key: item.key,
      state: item.state === 'done' ? 'done' : isPartial(item) ? 'partial' : 'todo',
    }))

/** `going`: the next step and the rest; `late`: the start time passed with lines left; `ready`: all required lines done. */
export type CardMode = 'going' | 'late' | 'ready'

// `late` ignores `nextKey` on purpose: once the start time has passed there is no "next" step to lead with, the
// card lists what is still missing and nothing is pushed.
export const cardMode = (data: PreparationDto): CardMode =>
  data.allDone ? 'ready' : data.collapsed ? 'late' : 'going'

/** The line the server proposes next, if it is still to do. */
export const nextItem = (data: PreparationDto): PreparationItemDto | null =>
  data.items.find((item) => item.key === data.nextKey && item.state === 'todo') ?? null

/** How many other lines the short card names under the next step. */
export const OTHER_LINES_SHOWN = 3

/** The lines to do after the next one, in the list's order, at most {@link OTHER_LINES_SHOWN}. */
export const otherLines = (data: PreparationDto): readonly PreparationItemDto[] =>
  data.items
    .filter((item) => item.state === 'todo' && item.key !== data.nextKey)
    .slice(0, OTHER_LINES_SHOWN)

/** What is left once the start time has passed: the required lines still to do. */
export const lateLines = (data: PreparationDto): readonly PreparationItemDto[] =>
  data.items.filter((item) => item.state === 'todo' && !item.optional)

/** When the block of a line is advised from, if that is still ahead: "à partir du 07/06". */
export const adviceDateOf = (data: PreparationDto, item: PreparationItemDto): string | null => {
  const group = data.groups.find((candidate) => candidate.key === item.group)
  return group === undefined || group.advisedNow ? null : group.advisedFrom
}

const DAY_MS = 86_400_000

const startOfDay = (ms: number): number => {
  const date = new Date(ms)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * Calendar days from `nowMs` to the day of `iso` (negative once it has passed), or `null` when it
 * cannot be read. With a zone, both days are the calendar days of that zone: the evening's (spec 54).
 */
export const daysUntil = (iso: string, nowMs: number, timeZone?: string): number | null => {
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return null
  const day = (ms: number): number =>
    timeZone === undefined
      ? startOfDay(ms)
      : Date.parse(instantToLocalInput(new Date(ms).toISOString(), timeZone).slice(0, 10))
  return Math.round((day(at) - day(nowMs)) / DAY_MS)
}

/** What the "Maintenant" card says above the preparation: its small title and its title, by where the host stands. */
export const preparationHeading = (
  data: PreparationDto,
  text: UiText,
): { readonly eyebrow: string; readonly title: string } => {
  const mode = cardMode(data)
  if (mode === 'ready') {
    return { eyebrow: text.admin.nowDraftEyebrow, title: text.preparation.allReady }
  }
  if (mode === 'late') {
    return {
      eyebrow: text.preparation.eyebrowLate,
      title: text.preparation.remaining(data.requiredCount - data.doneCount),
    }
  }
  return { eyebrow: text.admin.nowDraftEyebrow, title: text.preparation.title }
}

/** The line(s) each menu page stands for: the settings carry two (the date and the moderation mode). */
export const SECTION_LINES: Readonly<Partial<Record<EventSection, readonly PreparationKey[]>>> = {
  settings: ['schedule', 'moderation'],
  appearance: ['appearance'],
  invitations: ['invitations'],
  rsvps: ['rsvps'],
  print: ['print'],
  rehearsal: ['rehearsal'],
  moderators: ['moderator'],
}

/** The lines of a page that the server shows (a hidden line is not on the page's list). */
export const pageLines = (
  data: PreparationDto,
  section: EventSection,
): readonly PreparationItemDto[] => {
  const keys = SECTION_LINES[section] ?? []
  return data.items.filter((item) => item.state !== 'hidden' && keys.includes(item.key))
}

/** Whether the line(s) of a menu entry are all done: the entry then carries a tick. */
export const sectionPrepared = (data: PreparationDto, section: EventSection): boolean => {
  const lines = pageLines(data, section)
  return lines.length > 0 && lines.every((line) => line.state === 'done')
}

/**
 * The invitation is off (no answers are asked for) while "Pas d'invitation" stands: the server shows the
 * replies line as soon as the invitation is on, so that line hidden is how the page knows it can still be undone.
 */
export const canUndoDecline = (data: PreparationDto): boolean => {
  const invitations = data.items.find((item) => item.key === 'invitations')
  const replies = data.items.find((item) => item.key === 'rsvps')
  return (
    invitations !== undefined &&
    invitations.declinedAt !== undefined &&
    invitations.declinedAt !== null &&
    (replies === undefined || replies.state === 'hidden')
  )
}

/** What the bar at the head of a page of the list says: where this line stands, what comes next. */
export interface PageBar {
  readonly lines: readonly PreparationItemDto[]
  /** The line the bar names: the first still to do, else the first. */
  readonly current: PreparationItemDto
  readonly done: boolean
  /** The line to do after this page's, in the list's order, wrapping round; `null` when nothing is left. */
  readonly next: PreparationItemDto | null
  /** The lines of this page the host may agree to in a word. */
  readonly agreements: readonly AgreementKey[]
}

export const pageBar = (data: PreparationDto, section: EventSection): PageBar | null => {
  const lines = pageLines(data, section)
  const first = lines[0]
  if (first === undefined) return null
  const current = lines.find((line) => line.state === 'todo') ?? first
  const last = lines[lines.length - 1] ?? first
  const at = data.items.indexOf(last)
  const outside = (item: PreparationItemDto): boolean =>
    item.state === 'todo' && !lines.includes(item)
  const next =
    data.items.slice(at + 1).find(outside) ?? data.items.slice(0, at + 1).find(outside) ?? null
  return {
    lines,
    current,
    done: lines.every((line) => line.state === 'done'),
    next,
    agreements: lines
      .filter((line) => line.state === 'todo')
      .map((line) => line.key)
      .filter(isAgreement),
  }
}
