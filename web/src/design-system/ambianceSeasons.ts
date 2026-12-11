import { useState } from 'react'
import type { ThemeAmbiance } from '../lib/api/dto'

/** The ambiances a card or a swatch picks: « Sur mesure » has its own page and is never seasonal. */
export type PlainAmbiance = Exclude<ThemeAmbiance, 'custom'>

/** A month and a day, both 1-based: `[12, 1]` is the first of December. */
type MonthDay = readonly [month: number, day: number]

/** Both ends are inclusive. A window whose end falls before its start runs over the year's end. */
interface SeasonWindow {
  readonly from: MonthDay
  readonly to: MonthDay
  /**
   * Shown first while in season, but never folded away outside it: the ambiance also serves any day
   * of the year (Champagne is also « soirée habillée »).
   */
  readonly yearRoundToo?: true
}

/**
 * The ambiances that belong to a time of the year, and when. Every other ambiance is for any day of
 * the year and has no entry. Champagne is put first at New Year and stays offered the rest of the
 * year (`yearRoundToo`).
 * The end of February is written `[2, 29]`: it holds in a leap year and simply never comes in a
 * common one, where 28 February is the last day in and 1 March is out.
 */
export const AMBIANCE_SEASONS: Partial<Record<PlainAmbiance, SeasonWindow>> = {
  veillee: { from: [11, 15], to: [1, 6] },
  flocons: { from: [11, 15], to: [2, 29] },
  minuit: { from: [12, 1], to: [1, 31] },
  champagne: { from: [12, 1], to: [1, 31], yearRoundToo: true },
  billetdoux: { from: [1, 15], to: [2, 20] },
  sortilege: { from: [10, 1], to: [11, 7] },
}

/** The window of an ambiance that has a season; `custom` and the year-round ones have none. */
const seasonWindow = (ambiance: ThemeAmbiance): SeasonWindow | undefined =>
  ambiance === 'custom' ? undefined : AMBIANCE_SEASONS[ambiance]

const ordinal = ([month, day]: MonthDay): number => month * 100 + day

/**
 * Whether `ambiance` is in season on `date`, read in local time (the day of the host's own
 * calendar; a one-day edge near midnight is accepted). The year is ignored.
 */
export function isAmbianceInSeason(ambiance: ThemeAmbiance, date: Date): boolean {
  const window = seasonWindow(ambiance)
  if (window === undefined) return true
  return window.yearRoundToo === true || isInWindow(window, date)
}

/** Whether `date` falls in `window`, both ends included, the year ignored. */
function isInWindow(window: SeasonWindow, date: Date): boolean {
  const today = (date.getMonth() + 1) * 100 + date.getDate()
  const from = ordinal(window.from)
  const to = ordinal(window.to)
  return from <= to ? today >= from && today <= to : today >= from || today <= to
}

/**
 * The three lists a picker shows, each in the order it was given:
 * - `seasonal`: the ambiances of a time of year, and that time is `date`'s (shown first, as « De saison »);
 * - `yearRound`: the ones with no season, which `custom` joins (it is never seasonal);
 * - `outOfSeason`: the ambiances of a time of year that is not `date`'s (folded last, « Hors saison »).
 */
export function splitBySeason<T extends ThemeAmbiance>(
  ambiances: readonly T[],
  date: Date,
): {
  readonly seasonal: readonly T[]
  readonly yearRound: readonly T[]
  readonly outOfSeason: readonly T[]
} {
  const seasonal: T[] = []
  const yearRound: T[] = []
  const outOfSeason: T[] = []
  for (const ambiance of ambiances) {
    const window = seasonWindow(ambiance)
    if (window === undefined) yearRound.push(ambiance)
    else if (isInWindow(window, date)) seasonal.push(ambiance)
    else (window.yearRoundToo === true ? yearRound : outOfSeason).push(ambiance)
  }
  return { seasonal, yearRound, outOfSeason }
}

/**
 * The day a season is judged on: the event's own date when it has one (a host preparing a Halloween
 * party in August sees Sortilège in season if it is on 31 October), otherwise `now`.
 */
export function seasonReferenceDate(startsAt: string | null | undefined, now: Date): Date {
  if (startsAt === null || startsAt === undefined) return now
  const date = new Date(startsAt)
  return Number.isNaN(date.getTime()) ? now : date
}

/**
 * The open state of the « Hors saison » group. It opens when the event wears one of its ambiances
 * (the current choice is never hidden) and is then latched: choosing an in-season card afterwards
 * does not fold the group the host is browsing. Only the host's own toggle closes it, and a re-render
 * never fights that toggle.
 */
export function useOutOfSeasonOpen(currentIsOutOfSeason: boolean): {
  readonly open: boolean
  readonly onToggle: (now: boolean) => void
} {
  const [chosen, setChosen] = useState<boolean | null>(currentIsOutOfSeason ? true : null)
  // Latch an opening caused by the current choice, the same render (React re-runs it at once).
  if (chosen === null && currentIsOutOfSeason) setChosen(true)
  const open = chosen ?? false
  return {
    open,
    onToggle: (now) => {
      if (now !== open) setChosen(now)
    },
  }
}
