/**
 * The moments of the wall (spec 40 family, brief of 11/12): a short greeting played full wall, at a
 * time that means something. **Pure catalogue**: which ambiance has which moment, how it starts and how
 * long it lasts. What it looks like is the wall's (`web/src/features/wall/midnightMoment.ts` and its
 * siblings); who may trigger it and the shared state are `wallRemote.ts` and its use cases.
 *
 * Two kinds of start:
 *
 * - `date`: automatic, at **the wall machine's local midnight** of a calendar day (like the midnight
 *   moment of PR 756): `month`/`day` is the day that ENDS at that midnight for Halloween and Saint-Valentin (00:00 on 1 Nov and 15 Feb, as the wall does) and the day that starts it for the New Year ones; the server stores nothing for them. `leadMs` is how long
 *   before it the moment begins (the countdown or the clock). Nothing server-side: the wall reads the
 *   clock; the server only says whether the host allows it (`wall.momentEnabled`).
 * - `host`: launched from the wall remote. The server holds an `until` instant, like the featured
 *   photograph, so every projector plays it together.
 *
 * `lengthMs` is the whole moment, lead included, from the approved mock-ups of 11/12 (« Ce qui bouge »).
 * Only the nine ambiances below have one; `eventslide`, `champs` and `custom` have none.
 */

export const MOMENT_KINDS = [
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
export type MomentKind = (typeof MOMENT_KINDS)[number]

export interface DateMoment {
  readonly start: 'date'
  readonly lengthMs: number
  /** 1 to 12: the day that starts at the local midnight the moment is built around. */
  readonly month: number
  readonly day: number
  /** How long before that midnight the moment begins. */
  readonly leadMs: number
}

export interface HostMoment {
  readonly start: 'host'
  readonly lengthMs: number
}

export type MomentSpec = DateMoment | HostMoment

/**
 * The catalogue. Lengths: newYear 10 s countdown + 20 s « Bonne année »; christmas 3 s clock + 15 s;
 * halloween 3.5 s clock + about 12 s + 1 s back (16.5 s); valentine 3.5 s opening + about 11 s + 1 s
 * (15.5 s), at midnight like Sortilège (the mock-up says « minuit le 14 février »); then the host's:
 * Tournée générale and Santé ! (« 16 à 18 s » in the garden mock-up: 17 s), Vive les mariés about 18 s,
 * Lever de rideau about 11 s, Le feu s'avive about 14 s.
 */
export const MOMENTS: Readonly<Record<MomentKind, MomentSpec>> = {
  newYear: { start: 'date', lengthMs: 30_000, month: 1, day: 1, leadMs: 10_000 },
  christmas: { start: 'date', lengthMs: 18_000, month: 12, day: 25, leadMs: 3_000 },
  halloween: { start: 'date', lengthMs: 16_500, month: 10, day: 31, leadMs: 3_500 },
  valentine: { start: 'date', lengthMs: 15_500, month: 2, day: 14, leadMs: 3_500 },
  tournee: { start: 'host', lengthMs: 17_000 },
  sante: { start: 'host', lengthMs: 17_000 },
  maries: { start: 'host', lengthMs: 18_000 },
  rideau: { start: 'host', lengthMs: 11_000 },
  feu: { start: 'host', lengthMs: 14_000 },
}

const AMBIANCE_MOMENTS: Readonly<Record<string, MomentKind>> = {
  minuit: 'newYear',
  champagne: 'newYear',
  veillee: 'christmas',
  flocons: 'christmas',
  sortilege: 'halloween',
  billetdoux: 'valentine',
  guinguette: 'tournee',
  riviera: 'sante',
  noces: 'maries',
  cabaret: 'rideau',
  bivouac: 'feu',
}

/** The moment an ambiance wears, or `null` (`eventslide`, `champs`, `custom`, anything unknown). */
export const momentKindOf = (ambiance: string | null | undefined): MomentKind | null =>
  ambiance !== null && ambiance !== undefined && Object.hasOwn(AMBIANCE_MOMENTS, ambiance)
    ? (AMBIANCE_MOMENTS[ambiance] as MomentKind)
    : null

/** The moment the host launches from the remote for this ambiance, or `null` (date moments are not it). */
export const hostMomentKindOf = (ambiance: string | null | undefined): MomentKind | null => {
  const kind = momentKindOf(ambiance)
  return kind !== null && MOMENTS[kind].start === 'host' ? kind : null
}

export const isMomentKind = (value: unknown): value is MomentKind =>
  typeof value === 'string' && (MOMENT_KINDS as readonly string[]).includes(value)

/** The moment playing now: when it began and the instant it is over (`startedAtMs + length`). */
export interface PlayingMoment {
  readonly kind: MomentKind
  readonly startedAtMs: number
  readonly untilMs: number
}

/** Starts `kind` at `nowMs`. Pure arithmetic: the deadline is the start plus the catalogue's length. */
export const startMoment = (kind: MomentKind, nowMs: number): PlayingMoment => ({
  kind,
  startedAtMs: nowMs,
  untilMs: nowMs + MOMENTS[kind].lengthMs,
})

/** What a host's remote may offer: the moment's kind and its length in whole seconds, rounded up. */
export interface MomentOffer {
  readonly kind: MomentKind
  readonly lengthSeconds: number
}

export const momentOfferOf = (ambiance: string | null | undefined): MomentOffer | null => {
  const kind = hostMomentKindOf(ambiance)
  return kind === null ? null : { kind, lengthSeconds: Math.ceil(MOMENTS[kind].lengthMs / 1000) }
}
