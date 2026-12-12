/**
 * The two scenes a layer plays, built from one ambiance's entry (`AmbianceFx`, as `loadAmbiance`
 * hands it out). What is the same for every ambiance lives here: the level ladder, the caps, the
 * timers and the cleanup. It names no ambiance and imports none, so a page can mount a layer without
 * downloading the thirteen (`loadAmbiance.ts` says why that matters).
 *
 * - `buildAmbientScene(ambiance, entry, layer, options)`: behind the photos, on its own clock.
 * - `buildBurstScene(entry, layer, options)`: in front. `fire()` plays the arrival burst of the
 *   ambiance. The throttle is the caller's (`gateAt`).
 * - `makeScene`: the shell both share (pause, resume, stop), also used by the phone's scenes.
 *
 * `scenes.ts` wraps these with the eager registry (`createAmbientScene(key, ...)`) for the tests.
 */
import {
  animates,
  between,
  createPool,
  createScheduler,
  scaledCap,
  type FxAmbiance,
  type FxLevel,
  type Pool,
} from './particles'
import { PHOTO_AREA, stageOf, type FxArea } from './effects'
import type { AmbianceFx, AmbientContext, BurstContext } from './ambiances/types'

export interface FxScene {
  readonly pools: readonly Pool[]
  /** Plays the arrival burst; returns how many effects were drawn (0 when nothing could be). */
  readonly fire: (area?: FxArea) => number
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

export interface SceneOptions {
  readonly level: FxLevel
  /** The share of the wall's caps: 1 on the wall, `GUEST_SHARE` on a phone. */
  readonly share?: number
  readonly rnd?: () => number
}

export const NO_FIRE = (): number => 0

export const makeScene = (
  pools: Pool[],
  scheduler: ReturnType<typeof createScheduler>,
  extra: Element[],
  fire: (area?: FxArea) => number,
): FxScene => ({
  pools,
  fire,
  pause: () => {
    scheduler.pause()
    pools.forEach((pool) => pool.pause())
  },
  resume: () => {
    scheduler.resume()
    pools.forEach((pool) => pool.resume())
  },
  stop: () => {
    scheduler.stop()
    pools.forEach((pool) => pool.clear())
    extra.forEach((node) => node.remove())
  },
})

/** The scene behind the photographs, from a loaded entry. Draws nothing at level `off`. */
export const buildAmbientScene = (
  ambiance: FxAmbiance,
  entry: AmbianceFx,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const pools: Pool[] = []
  const extra: Element[] = []
  const scene = (): FxScene => makeScene(pools, scheduler, extra, NO_FIRE)
  if (level === 'off') return scene()
  const context: AmbientContext = {
    layer,
    stage,
    level,
    moving: animates(level),
    rnd,
    scheduler,
    pool: (family) => {
      const cap = entry.ambient[family]
      if (cap === undefined)
        throw new RangeError(`${ambiance} declares no ambient family "${family}"`)
      const made = createPool(layer, scaledCap(cap, level, share))
      pools.push(made)
      return made
    },
    adopt: (node) => {
      extra.push(node)
    },
  }
  entry.createAmbient(context)
  return scene()
}

/** The scene in front, from a loaded entry, fired by an arrival. Draws nothing unless the level moves. */
export const buildBurstScene = (
  entry: AmbianceFx,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const front = createPool(layer, animates(level) ? scaledCap(entry.burst, level, share) : 0)
  const fire = (area: FxArea = PHOTO_AREA): number => {
    if (!animates(level) || scheduler.isPaused) return 0
    const { width, height } = stage
    const context: BurstContext = {
      front,
      stage,
      level,
      area,
      spot: () => ({
        x: between(rnd, area.x0, area.x1) * width,
        y: between(rnd, area.y0, area.y1) * height,
      }),
      centre: { x: ((area.x0 + area.x1) / 2) * width, y: ((area.y0 + area.y1) / 2) * height },
    }
    return entry.fire(context)
  }
  return makeScene([front], scheduler, [], fire)
}
