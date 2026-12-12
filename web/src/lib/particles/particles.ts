/**
 * Particles: the shared core of the wall's effects (the festive four and the nine « wahou » ambiances).
 *
 * One place for what the projected wall, the Christmas Eve / New Year moment and the guests' phones
 * all draw with. Four files, one import each:
 *
 * - `particles.ts` (this file): pure maths and the pool. No React, no CSS. Everything here runs in
 *   a unit test without a browser, except `Pool`, which needs an element that can `animate`.
 * - `sprites.ts`: DOM nodes for one particle (spark, star, bubble, flake, confetti, bulb...). Styled
 *   through the CSSOM with the `--fx-*` tokens of `tokens.css`, never a raw colour, so no stylesheet
 *   is needed and the CSP never sees an inline style attribute.
 * - `effects.ts`: the effects (`firework`, `bubbleRush`, `confetti`, `gust`, `lightChase`,
 *   `sheenSweep`...). They take a `Pool` and a `Stage` and never create a timer of their own.
 * - `buildScene.ts`: the two scenes a layer plays, `buildAmbientScene` (behind the photos, on its own
 *   clock) and `buildBurstScene` (in front, fired by an arrival), built from one loaded ambiance. Each
 *   ambiance's scenes live in `ambiances/<key>.ts` and are fetched on demand by `loadAmbiance.ts`, one
 *   `import()` per key, so a page downloads only the decor it wears (contract: `ambiances/types.ts`).
 *   `scenes.ts` keeps the eager registry and `createAmbientScene` / `createBurstScene` for the tests;
 *   no page may import it (`lazyRegistry.test.ts`).
 *
 * React shell: `design-system/components/FxLayer.tsx` mounts a scene on a div and wires reduced
 * motion, the budget level, a hidden tab and the burst throttle. A surface that cannot use it (the
 * midnight moment draws on the wall's own layer) calls `createPool` and the effects directly.
 *
 * ## Rules every effect obeys
 *
 * - Only `transform` and `opacity` animate (`motion.budget.test.ts`), through the Web Animations
 *   API, so a stylesheet never carries a keyframe and a duration lives here, in TypeScript.
 * - Every live node belongs to a `Pool` with a hard cap. `Pool.add` refuses (returns `null`) when the
 *   pool is full: an effect that cannot be drawn is not drawn, it never queues.
 * - `FxLevel` says how much the surface may spend: `full`; `half` (budget rung `still`: half the
 *   caps, no glows); `static` (reduced motion or budget rung `cut`: nothing moves, a still decor
 *   may stay); `off` (a frozen slideshow, visual-regression shots: nothing at all).
 * - A hidden tab pauses every animation of the pool (`Pool.pause`) and spawns nothing.
 *
 * ## API
 *
 * - `fxLevel({ reducedMotion, budget, frozen })` -> `FxLevel`
 * - `scaledCap(cap, level, share = 1)` -> the cap a surface may use (`share` 1 for the wall, `GUEST_SHARE` on a phone)
 * - `isFxAmbiance(value)`, `FX_AMBIANCES`; `hasGuestFx(value)`, `GUEST_FX_AMBIANCES` (the phone's decor)
 * - `seeded(seed)` -> `() => number` in [0, 1); `jitterMs(min, max, rnd)`
 * - `ringSparks(count, radius, rnd)` -> `Spark[]` (geometry of a ring of sparks, pure)
 * - `gateAt(lastMs, nowMs, minGapMs)` -> whether a throttled effect may fire now
 * - `createPool(layer, cap)` -> `Pool` with `room`, `live`, `peak`, `add`, `place`, `pause`, `resume`, `clear`
 * - `createScheduler()` -> `Scheduler` with `after`, `every`, `pause`, `resume`, `stop`
 */

/**
 * The ambiances that wear the wall's effects: the four festive ones (veillee, flocons, minuit,
 * champagne) and the nine « wahou » ones (11/12 evening). Each key has a file in `ambiances/` and an
 * entry in its registry; the registry's type fails the build if one is missing.
 */
export const FX_AMBIANCES = [
  'veillee',
  'flocons',
  'minuit',
  'champagne',
  'eventslide',
  'guinguette',
  'riviera',
  'champs',
  'bivouac',
  'cabaret',
  'noces',
  'billetdoux',
  'sortilege',
] as const
export type FxAmbiance = (typeof FX_AMBIANCES)[number]

/**
 * The festive four, whose phone decor is the shared `FxLayer` scene (`GuestFx`). The nine « wahou »
 * ambiances have their own phone decor, in `guest/index.ts` (`hasGuestWahou`).
 */
export const GUEST_FX_AMBIANCES = [
  'veillee',
  'flocons',
  'minuit',
  'champagne',
] as const satisfies readonly FxAmbiance[]
export type GuestFxAmbiance = (typeof GUEST_FX_AMBIANCES)[number]

export const hasGuestFx = (value: unknown): value is GuestFxAmbiance =>
  typeof value === 'string' && (GUEST_FX_AMBIANCES as readonly string[]).includes(value)

export const isFxAmbiance = (value: unknown): value is FxAmbiance =>
  typeof value === 'string' && (FX_AMBIANCES as readonly string[]).includes(value)

/**
 * How much a surface may spend; see the file header. `half` is no longer produced by `fxLevel` or
 * `momentLevel` since the decor became the budget's first rung (12/12): the ambiances still honour it,
 * and removing it is a cleanup of its own.
 */
export type FxLevel = 'full' | 'half' | 'static' | 'off'

export interface FxLevelInput {
  /** The viewer asked for no motion: nothing is spawned, a still decor may be drawn. */
  readonly reducedMotion: boolean
  /**
   * The wall's budget rung (`design-system/budget.ts`): 0 everything on, 1 the decor given up, 2 `still`, 3 `cut`.
   * Phones pass 0.
   */
  readonly budget: number
  /** The slideshow is frozen (`intervalMs` 0): nothing at all, so a still frame stays still. */
  readonly frozen: boolean
}

/**
 * The decor's level: the ambient layer and the arrival burst. Gone (`off`) from the first budget rung, which is the
 * decor itself: a machine that cannot hold it loses it whole rather than a half that still costs the layers under it.
 */
export const fxLevel = ({ reducedMotion, budget, frozen }: FxLevelInput): FxLevel => {
  if (frozen || budget >= 1) return 'off'
  return reducedMotion ? 'static' : 'full'
}

/**
 * A moment's level (the midnight countdown, the host's five, the scripted dates). A moment is not decor: it is a few
 * seconds the room is told about, so a wall that gave its decor up still shows its words, without the particles
 * (`static`); only a frozen wall shows none.
 */
export const momentLevel = ({ reducedMotion, budget, frozen }: FxLevelInput): FxLevel => {
  if (frozen) return 'off'
  return reducedMotion || budget >= 1 ? 'static' : 'full'
}

/** Whether the level lets a particle move. */
export const animates = (level: FxLevel): boolean => level === 'full' || level === 'half'

/** The share of the wall's caps a guest's phone gets: a lighter layer, a third of the wall's. */
export const GUEST_SHARE = 1 / 3

/**
 * The cap a surface may use. `half` halves it (budget rung `still`), `static` keeps half of it for
 * a decor that does not move, `off` is zero. A surface that may draw anything draws at least one.
 */
export const scaledCap = (cap: number, level: FxLevel, share = 1): number => {
  if (level === 'off' || cap <= 0 || share <= 0) return 0
  const wanted = cap * share * (level === 'full' ? 1 : 0.5)
  return Math.max(1, Math.ceil(wanted))
}

/** A small deterministic generator (Park-Miller), for a layout two screens must draw alike. */
export const seeded = (seed: number): (() => number) => {
  let state = Math.floor(Math.abs(seed)) % 2147483647 || 1
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

/** A random delay in `[min, max]` ms. */
export const jitterMs = (min: number, max: number, rnd: () => number): number =>
  min + rnd() * Math.max(0, max - min)

export const between = (rnd: () => number, min: number, max: number): number =>
  min + rnd() * (max - min)

export const pickOf = <T>(rnd: () => number, list: readonly T[]): T =>
  list[Math.min(list.length - 1, Math.floor(rnd() * list.length))] as T

/**
 * Whether a throttled effect may fire: never fired yet, or the gap has passed. Pure, so the
 * arrival burst's "at most once every few seconds, however many photos land" is a unit test.
 */
export const gateAt = (lastMs: number | null, nowMs: number, minGapMs: number): boolean =>
  lastMs === null || nowMs - lastMs >= minGapMs

/** One spark of a ring: where it ends, relative to the centre, and when and how long it lives. */
export interface Spark {
  readonly dx: number
  readonly dy: number
  readonly size: number
  readonly delayMs: number
  /** 0..1 fraction of the full travel (the inner ring is shorter). */
  readonly reach: number
  /** Index into a palette, so the caller colours without the maths knowing colours. */
  readonly tone: number
}

/**
 * The geometry of a firework's ring: `count` sparks round a centre, every third one on a shorter
 * arm, each a little off its angle. Pure: same `rnd`, same ring.
 */
export const ringSparks = (count: number, radius: number, rnd: () => number): readonly Spark[] => {
  const sparks: Spark[] = []
  for (let i = 0; i < count; i += 1) {
    const angle = ((360 / count) * i + between(rnd, -3, 3)) * (Math.PI / 180)
    const reach = (i % 3 === 0 ? 0.62 : 1) * between(rnd, 0.86, 1.08)
    sparks.push({
      dx: Math.cos(angle) * radius * reach,
      dy: Math.sin(angle) * radius * reach,
      size: between(rnd, 3, 6),
      delayMs: between(rnd, 0, 90),
      reach,
      tone: i % 3,
    })
  }
  return sparks
}

/** The options a pooled animation takes. */
export interface PoolTiming {
  readonly duration: number
  readonly delay?: number
  readonly easing?: string
  /** `Infinity` for a loop (stars, bulbs, bubbles): such a node stays until the pool is cleared. */
  readonly iterations?: number
}

/**
 * A hard cap on live nodes in one layer.
 *
 * `add` appends a node and animates it; the node removes itself when the animation ends or is
 * cancelled. A node that cannot animate (a browser without WAAPI, jsdom) is not appended: the
 * effect simply is not there, which is the safe reading of "nothing may be unaffordable".
 */
export class Pool {
  readonly layer: HTMLElement
  private max: number
  private count = 0
  private top = 0
  private readonly animations = new Set<Animation>()
  private readonly placed = new Set<HTMLElement>()

  constructor(layer: HTMLElement, cap: number) {
    this.layer = layer
    this.max = Math.max(0, Math.floor(cap))
  }

  get cap(): number {
    return this.max
  }
  get live(): number {
    return this.count
  }
  /** The most nodes this pool ever held at once: what a test reads to prove the cap. */
  get peak(): number {
    return this.top
  }
  get room(): number {
    return this.max - this.count
  }

  private take(node: HTMLElement): void {
    this.count += 1
    this.top = Math.max(this.top, this.count)
    this.layer.appendChild(node)
  }

  private release(node: HTMLElement): void {
    node.remove()
    this.count -= 1
  }

  add(node: HTMLElement, keyframes: Keyframe[], timing: PoolTiming): Animation | null {
    if (this.room <= 0 || typeof node.animate !== 'function') return null
    this.take(node)
    const animation = node.animate(keyframes, { fill: 'both', ...timing })
    this.animations.add(animation)
    let released = false
    const done = (): void => {
      if (released) return
      released = true
      this.animations.delete(animation)
      this.release(node)
    }
    animation.onfinish = done
    animation.oncancel = done
    return animation
  }

  /** A node that does not move (the still decor of `static`): it counts against the cap all the same. */
  place(node: HTMLElement): boolean {
    if (this.room <= 0) return false
    this.take(node)
    this.placed.add(node)
    return true
  }

  pause(): void {
    this.animations.forEach((animation) => animation.pause())
  }

  resume(): void {
    this.animations.forEach((animation) => animation.play())
  }

  /** Removes everything, animated or placed. */
  clear(): void {
    ;[...this.animations].forEach((animation) => animation.cancel())
    this.placed.forEach((node) => this.release(node))
    this.placed.clear()
  }
}

export const createPool = (layer: HTMLElement, cap: number): Pool => new Pool(layer, cap)

/**
 * The timers of a scene, all in one place so `stop` clears them all and a hidden tab skips a tick
 * without losing the rhythm. Built on `setTimeout`, so fake timers drive it in tests.
 */
export class Scheduler {
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private paused = false
  private stopped = false

  get isPaused(): boolean {
    return this.paused
  }

  /** Once, after `ms`. Skipped (not postponed) when paused at that moment. */
  after(ms: number, run: () => void): void {
    if (this.stopped) return
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      if (!this.paused && !this.stopped) run()
    }, ms)
    this.timers.add(timer)
  }

  /** Repeatedly, after a random delay each time; a paused tick does nothing and re-arms. */
  every(next: () => number, run: () => void): void {
    if (this.stopped) return
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      if (this.stopped) return
      if (!this.paused) run()
      this.every(next, run)
    }, next())
    this.timers.add(timer)
  }

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
  }

  stop(): void {
    this.stopped = true
    this.timers.forEach((timer) => clearTimeout(timer))
    this.timers.clear()
  }
}

export const createScheduler = (): Scheduler => new Scheduler()
