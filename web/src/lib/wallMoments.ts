/**
 * The moments of the wall: a short full-wall greeting an ambiance may play, at a date or when the host
 * asks for it.
 *
 * The nine keys and their lengths are the server's (`src/domain/slideshow/wallMoment.ts`, which this
 * mirrors; `wallMoments.test.ts` reads that file and holds both to the same table). Two of them (`newYear`, `christmas`) are
 * the midnight moments of PR 756, drawn by `WallMidnightMoment` from a countdown; the other seven are
 * drawn by `WallMoment` from a script in this folder (`<key>.ts`).
 *
 * Pure: no React, no DOM.
 */
import type { FxAmbiance } from './particles/particles'

export const WALL_MOMENT_KINDS = [
  'newYear',
  'christmas',
  'halloween',
  'valentine',
  'tournee',
  'sante',
  'maries',
  'rideau',
  'feu',
] as const
export type WallMomentKind = (typeof WALL_MOMENT_KINDS)[number]

/** The seven moments drawn by a script of this folder. */
export type ScriptMomentKind = Exclude<WallMomentKind, 'newYear' | 'christmas'>
/** The two a script draws at a date (the others at the host's word). */
export type DateScriptKind = 'halloween' | 'valentine'
export type HostMomentKind = Exclude<ScriptMomentKind, DateScriptKind>

export interface MomentSpec {
  readonly ambiances: readonly FxAmbiance[]
  /** At a date on the wall machine's clock, or launched by the host from the remote. */
  readonly start: 'date' | 'host'
  /** The whole moment, in milliseconds, lead included. */
  readonly lengthMs: number
  /** Before the local midnight the moment is anchored to (date moments only, else 0). */
  readonly leadMs: number
  /** The length the host is told in the setting's sentence: the greeting itself, in seconds. */
  readonly shownSeconds: number
}

/** What the two midnight moments last: the lead before midnight and the greeting after it. */
export const FESTIVE_TIMING = {
  newYear: { leadMs: 10_000, greetingMs: 20_000 },
  christmas: { leadMs: 3_000, greetingMs: 15_000 },
} as const satisfies Record<'newYear' | 'christmas', { leadMs: number; greetingMs: number }>

const festive = (kind: 'newYear' | 'christmas') => {
  const { leadMs, greetingMs } = FESTIVE_TIMING[kind]
  return { leadMs, lengthMs: leadMs + greetingMs, shownSeconds: greetingMs / 1000 }
}

export const MOMENTS: Readonly<Record<WallMomentKind, MomentSpec>> = {
  newYear: { ambiances: ['minuit', 'champagne'], start: 'date', ...festive('newYear') },
  christmas: { ambiances: ['veillee', 'flocons'], start: 'date', ...festive('christmas') },
  halloween: {
    ambiances: ['sortilege'],
    start: 'date',
    leadMs: 3_500,
    lengthMs: 16_500,
    shownSeconds: 13,
  },
  valentine: {
    ambiances: ['billetdoux'],
    start: 'date',
    leadMs: 3_500,
    lengthMs: 15_500,
    shownSeconds: 12,
  },
  tournee: {
    ambiances: ['guinguette'],
    start: 'host',
    leadMs: 0,
    lengthMs: 17_000,
    shownSeconds: 17,
  },
  sante: { ambiances: ['riviera'], start: 'host', leadMs: 0, lengthMs: 17_000, shownSeconds: 17 },
  maries: { ambiances: ['noces'], start: 'host', leadMs: 0, lengthMs: 18_000, shownSeconds: 18 },
  rideau: { ambiances: ['cabaret'], start: 'host', leadMs: 0, lengthMs: 11_000, shownSeconds: 11 },
  feu: { ambiances: ['bivouac'], start: 'host', leadMs: 0, lengthMs: 14_000, shownSeconds: 14 },
}

export const isWallMomentKind = (value: unknown): value is WallMomentKind =>
  typeof value === 'string' && (WALL_MOMENT_KINDS as readonly string[]).includes(value)

export const isScriptMoment = (kind: WallMomentKind): kind is ScriptMomentKind =>
  kind !== 'newYear' && kind !== 'christmas'

export const isHostMoment = (kind: WallMomentKind): kind is HostMomentKind =>
  MOMENTS[kind].start === 'host'

/** The moment an ambiance wears, or `null` (EventSlide, Champs d'or and a custom ambiance have none). */
export const wallMomentOf = (ambiance: string | null | undefined): WallMomentKind | null => {
  if (typeof ambiance !== 'string') return null
  return (
    WALL_MOMENT_KINDS.find((kind) => MOMENTS[kind].ambiances.some((a) => a === ambiance)) ?? null
  )
}

/** Whether the host launches this ambiance's moment from the remote (and so gets a button there). */
export const hostMomentOf = (ambiance: string | null | undefined): HostMomentKind | null => {
  const kind = wallMomentOf(ambiance)
  return kind !== null && isHostMoment(kind) ? kind : null
}
