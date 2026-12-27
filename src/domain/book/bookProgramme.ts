import { addLocalDays, localDayOf, startOfLocalDay } from '../shared/localDay'
import type { RsvpMoment } from '../guestRsvps/rsvpForm'
import { MOMENT_LABEL_MAX_CHARS } from '../guestRsvps/rsvpFormMoments'
import { localParts } from './bookTime'
import { dropsLetters, pdfSafeText } from './pdfSafeText'

/**
 * Spec 47, PR 6: the programme of the invitation as chapter titles.
 *
 * A moment of the invitation (`RsvpMoment`: label, day, time, place) names the chapter of the book that
 * starts when it does. The plan keeps **only the moment's id** (`PlanChapter.programmeMomentId`): the
 * label and the place are read again when the pages are drawn, so a host who renames a moment, or
 * deletes it, is followed by the next render and a stale id never prints anything (fail closed).
 *
 * **When a moment happens.** The invitation's first day is the local calendar day of its `startsAt` in
 * the invitation's own zone; the moment falls `day` days after it (`day` is absent for the first day)
 * at `time` on that wall clock, in the invitation's zone (that is what the host typed, and what the
 * guests read). The result is one instant, compared with the chapter's first photograph (an
 * instant too): the book's zone changes how the book prints hours, never which moment a chapter is.
 * A moment with no `time`, or an invitation with no `startsAt`, names nothing.
 */

/** A chapter whose first photograph arrives this close to a moment (before or after) takes its name. */
export const PROGRAMME_WINDOW_MS = 30 * 60_000

/** A moment placed in time: what composition needs, nothing a host wrote. */
export interface ProgrammeSlot {
  readonly id: string
  readonly atMs: number
}

/** The words of a moment, read at draw time. */
export interface ProgrammeWords {
  /** One line of 1 to 40 characters, already `pdfSafeText`. */
  readonly label: string
  /** The venue's name (never its address), already `pdfSafeText`; `null` when the moment has none. */
  readonly place: string | null
}

/** Moment id -> words. A moment missing here (deleted since) names nothing. */
export type ProgrammeLabels = ReadonlyMap<string, ProgrammeWords>

/** The part of an invitation's content that places its moments in time. */
export interface ProgrammeClock {
  readonly startsAt: Date | null
  readonly timeZone: string | null
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

/** The instant `HH:MM` shows on the wall clock of `day` (`YYYY-MM-DD`) in `timeZone`, settled across a clock change. */
const instantOf = (day: string, time: string, timeZone: string): number | null => {
  const match = TIME.exec(time)
  if (match === null) return null
  const wanted = Number(match[1]) * 60 + Number(match[2])
  let at = startOfLocalDay(day, timeZone).getTime() + wanted * 60_000
  // A day with a clock change is not 24 hours long: look at the wall clock and move by what is missing.
  const shown = localParts(at, timeZone)
  const gap = wanted - (shown.hour * 60 + shown.minute)
  at += gap * 60_000
  return at
}

/**
 * The moments of the invitation placed in time, in the host's order. Without a `startsAt`, a zone
 * or a `time`, a moment is left out.
 */
export const programmeSlotsOf = (
  clock: ProgrammeClock | null,
  moments: readonly RsvpMoment[],
): readonly ProgrammeSlot[] => {
  if (clock === null || clock.startsAt === null || clock.timeZone === null) return []
  const firstDay = localDayOf(clock.startsAt, clock.timeZone)
  const slots: ProgrammeSlot[] = []
  for (const moment of moments) {
    if (moment.time === undefined) continue
    const at = instantOf(addLocalDays(firstDay, moment.day ?? 0), moment.time, clock.timeZone)
    if (at !== null) slots.push({ id: moment.id, atMs: at })
  }
  return slots
}

/** The words of the moments, safe to draw; a moment whose label comes out empty or too long is left out. */
export const programmeLabelsOf = (moments: readonly RsvpMoment[]): ProgrammeLabels => {
  const labels = new Map<string, ProgrammeWords>()
  for (const moment of moments) {
    const label = pdfSafeText(moment.label, MOMENT_LABEL_MAX_CHARS + 1)
    if (label === '' || Array.from(label).length > MOMENT_LABEL_MAX_CHARS) continue
    const place = moment.place === undefined ? '' : pdfSafeText(moment.place, 80)
    labels.set(moment.id, { label, place: place === '' ? null : place })
  }
  return labels
}

/** The moments whose name or place loses letters in print, by id; the others are not listed. */
export const momentsLosingLetters = (
  moments: readonly RsvpMoment[],
): ReadonlyMap<string, { readonly label: boolean; readonly place: boolean }> =>
  new Map(
    moments.flatMap((moment) => {
      const label = dropsLetters(moment.label)
      const place = moment.place !== undefined && dropsLetters(moment.place)
      return label || place ? [[moment.id, { label, place }] as const] : []
    }),
  )

/**
 * The moment each chapter takes, by the instant its first photograph arrived: the id, or `null`.
 *
 * A pair (chapter, moment) is eligible when the chapter starts within {@link PROGRAMME_WINDOW_MS} of the
 * moment. A moment names one chapter and a chapter takes one moment: the closest pairs are settled
 * first, a tie going to the earlier moment of the list, then to the earlier chapter.
 */
export const matchProgramme = (
  chapterStarts: readonly number[],
  slots: readonly ProgrammeSlot[],
): readonly (string | null)[] => {
  const pairs: { chapter: number; slot: number; distance: number }[] = []
  chapterStarts.forEach((start, chapter) => {
    slots.forEach((slot, index) => {
      const distance = Math.abs(start - slot.atMs)
      if (distance <= PROGRAMME_WINDOW_MS) pairs.push({ chapter, slot: index, distance })
    })
  })
  pairs.sort((a, b) => a.distance - b.distance || a.slot - b.slot || a.chapter - b.chapter)
  const taken: (string | null)[] = chapterStarts.map(() => null)
  const usedSlots = new Set<number>()
  for (const pair of pairs) {
    if (taken[pair.chapter] !== null || usedSlots.has(pair.slot)) continue
    taken[pair.chapter] = slots[pair.slot]!.id
    usedSlots.add(pair.slot)
  }
  return taken
}
