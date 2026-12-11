/**
 * The midnight moment of the festive ambiances: when it plays and what it shows at each instant.
 *
 * Pure: no React, no timer, no DOM. `momentAt` takes the instant (the server's clock, so every wall of
 * a room agrees) and a reader of the machine's local clock, and answers with the frame to draw.
 *
 * ## Whose midnight
 *
 * The event has no time zone, and the projector is in the room: the moment is **the wall machine's local
 * midnight**. The reader is injected (`localPartsOf` reads the machine's zone), so the tests fix the
 * instants and the zone and pass a reader of their own. The schedule never adds 24 hours to anything and
 * never subtracts two instants: it reads the local date and time of each instant and measures from the
 * local midnight, so a daylight-saving change somewhere else in the year cannot move it.
 *
 * ## What plays
 *
 * - `minuit`, `champagne`: the night of 31/12 to 1/1. A 10...1 countdown from 23:59:50, then « Bonne année »
 *   and the new year at 00:00:00 for 20 s. Thirty seconds in all.
 * - `veillee`, `flocons`: the night of 24/12 to 25/12. A short clock 23:59:57, 23:59:58, 23:59:59, then
 *   « Joyeux Noël » at 00:00:00 for 15 s.
 * - Nothing on any other date, and nothing for any other ambiance.
 *
 * ## Boundaries
 *
 * The offset is the local time minus the local midnight, in milliseconds, negative before it. The window is
 * `[-lead, greeting)`: its first millisecond is shown, its last is not. At the offset `0` the greeting is
 * up. A wall loaded inside the window joins it where it is; one loaded after it shows nothing.
 */

import type { FxAmbiance } from '../../lib/particles/particles'
import { FESTIVE_TIMING } from '../../lib/wallMoments'

export type MomentKind = 'newYear' | 'christmas'

/** What a moment lasts: the lead before midnight and the greeting after it. */
export const MOMENT_TIMING = FESTIVE_TIMING satisfies Record<
  MomentKind,
  { leadMs: number; greetingMs: number }
>

/** The length of the whole moment, lead included. */
export const momentLengthMs = (kind: MomentKind): number =>
  MOMENT_TIMING[kind].leadMs + MOMENT_TIMING[kind].greetingMs

/** The moment an ambiance wears, or `null`: only the four festive ambiances have one. */
export const momentKindOf = (ambiance: string | null | undefined): MomentKind | null => {
  if (ambiance === 'minuit' || ambiance === 'champagne') return 'newYear'
  if (ambiance === 'veillee' || ambiance === 'flocons') return 'christmas'
  return null
}

export const isMomentAmbiance = (ambiance: FxAmbiance): boolean => momentKindOf(ambiance) !== null

/** A local date and time, as a person on the wall's machine reads it. `month` is 1 to 12. */
export interface LocalParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
}

/** Reads the local date and time of an instant. */
export type LocalReader = (ms: number) => LocalParts

/** The machine's own zone. */
export const localPartsOf: LocalReader = (ms) => {
  const date = new Date(ms)
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  }
}

export type MomentStep = 'countdown' | 'clock' | 'greeting'

export interface MomentFrame {
  readonly kind: MomentKind
  readonly step: MomentStep
  /** The digit of the countdown, 10 down to 1 (`countdown` only). */
  readonly digit: number | null
  /** The clock of Christmas Eve, `23:59:57` to `23:59:59` (`clock` only). */
  readonly clock: string | null
  /** The year to wish: the new one (`newYear` only; Christmas shows none). */
  readonly year: number
  /** How long the greeting has been up (`greeting` only, else 0). */
  readonly sinceGreetingMs: number
  /** How long until the frame changes, from the instant asked about. At least 1. */
  readonly nextChangeMs: number
}

const DAY_MS = 86_400_000

/**
 * The frame at `offsetMs` from the local midnight (negative before it), or `null` outside the window.
 * `year` is the year to wish.
 */
export const frameAtOffset = (
  kind: MomentKind,
  offsetMs: number,
  year: number,
): MomentFrame | null => {
  const { leadMs, greetingMs } = MOMENT_TIMING[kind]
  if (offsetMs < -leadMs || offsetMs >= greetingMs) return null
  if (offsetMs >= 0) {
    return {
      kind,
      step: 'greeting',
      digit: null,
      clock: null,
      year,
      sinceGreetingMs: offsetMs,
      nextChangeMs: Math.max(1, greetingMs - offsetMs),
    }
  }
  // The whole seconds left, rounded up: "1" is shown until the very last millisecond.
  const left = Math.ceil(-offsetMs / 1000)
  const toNext = -offsetMs % 1000 === 0 ? 1000 : -offsetMs % 1000
  if (kind === 'newYear') {
    return {
      kind,
      step: 'countdown',
      digit: left,
      clock: null,
      year,
      sinceGreetingMs: 0,
      nextChangeMs: toNext,
    }
  }
  return {
    kind,
    step: 'clock',
    digit: null,
    clock: `23:59:${String(60 - left).padStart(2, '0')}`,
    year,
    sinceGreetingMs: 0,
    nextChangeMs: toNext,
  }
}

/** How long an idle wall waits before looking at the date again. */
export const IDLE_RECHECK_MS = 600_000

export interface MomentSchedule {
  readonly frame: MomentFrame | null
  /**
   * Milliseconds until the answer can change: the frame's own end, or the start of the window when it
   * is tonight, or the idle recheck. Never below 1, never above `IDLE_RECHECK_MS`.
   */
  readonly wakeInMs: number
}

/**
 * The four dates a moment is played on: the day it is named after (`eve`) and the day that follows it
 * (`after`), whose midnight is the moment. 31/10 and 14/02 are the evenings of Halloween and Saint-Valentin:
 * the clock runs to the midnight that ends them, as the New Year's does (and as the mock-ups say).
 */
export const DATE_RULES = {
  newYear: { eve: { month: 12, day: 31 }, after: { month: 1, day: 1 } },
  christmas: { eve: { month: 12, day: 24 }, after: { month: 12, day: 25 } },
  halloween: { eve: { month: 10, day: 31 }, after: { month: 11, day: 1 } },
  valentine: { eve: { month: 2, day: 14 }, after: { month: 2, day: 15 } },
} as const

export type DateRuleKind = keyof typeof DATE_RULES

/**
 * The offset of `nowMs` from the midnight that ends the rule's eve (negative before it), or `null` when
 * the local date is neither the eve nor the day after. `year` is the one to wish (the new year's is the one that begins).
 */
export const offsetAround = (
  kind: DateRuleKind,
  parts: LocalParts,
  nowMs: number,
): { offsetMs: number; year: number } | null => {
  const { eve, after } = DATE_RULES[kind]
  const sinceMidnight =
    ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000 + (((nowMs % 1000) + 1000) % 1000)
  if (parts.month === eve.month && parts.day === eve.day) {
    return {
      offsetMs: sinceMidnight - DAY_MS,
      year: kind === 'newYear' ? parts.year + 1 : parts.year,
    }
  }
  if (parts.month === after.month && parts.day === after.day) {
    return { offsetMs: sinceMidnight, year: parts.year }
  }
  return null
}

const offsetOf = (kind: MomentKind, parts: LocalParts, nowMs: number) =>
  offsetAround(kind, parts, nowMs)

/**
 * What the wall shows at `nowMs` for an ambiance's moment, and when to look again.
 * `read` is the local clock (`localPartsOf` for the machine's own).
 */
export const momentAt = (
  nowMs: number,
  kind: MomentKind,
  read: LocalReader = localPartsOf,
): MomentSchedule => {
  const found = offsetOf(kind, read(nowMs), nowMs)
  if (found === null) return { frame: null, wakeInMs: IDLE_RECHECK_MS }
  const frame = frameAtOffset(kind, found.offsetMs, found.year)
  if (frame !== null) return { frame, wakeInMs: Math.min(frame.nextChangeMs, IDLE_RECHECK_MS) }
  const lead = MOMENT_TIMING[kind].leadMs
  // Before the window tonight: wake at its first millisecond. After it: nothing more to wait for today.
  const untilStart = -lead - found.offsetMs
  return {
    frame: null,
    wakeInMs: untilStart > 0 ? Math.min(untilStart, IDLE_RECHECK_MS) : IDLE_RECHECK_MS,
  }
}

/**
 * The year a rehearsal wishes: the next one. (A rehearsal in a January, on the first, is the only
 * case where the real moment would wish the current year; nobody rehearses then.)
 */
export const rehearsalYear = (nowMs: number, read: LocalReader = localPartsOf): number =>
  read(nowMs).year + 1
