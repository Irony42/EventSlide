/**
 * The two scenes a layer plays, built from the registry of ambiances (see `particles.ts` for the
 * module as a whole, its rules and the API list; `effects.ts` for the effects; `ambiances/` for what
 * each ambiance draws and `ambiances/types.ts` for the contract).
 *
 * - `createAmbientScene`: behind the photos, on its own clock.
 * - `createBurstScene`: in front. `fire()` plays the arrival burst of the ambiance. The throttle is
 *   the caller's (`gateAt`).
 *
 * This file owns what is the same for every ambiance: the level ladder, the caps, the timers and
 * the cleanup. It names no ambiance.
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
import { AMBIANCES } from './ambiances'
import type { AmbianceFx, AmbientContext, BurstContext } from './ambiances'

export * from './effects'
export { CONFETTI_COLOURS, GOLD_SPARKS, NEW_YEAR_SPARKS, BULB_COLOURS } from './sprites'
export { AMBIANCES, hidesStaticGarland } from './ambiances'

/** Live nodes each family may hold on the wall, at `full`. A phone takes `GUEST_SHARE` of them. */
export const AMBIENT_CAPS: { readonly [K in FxAmbiance]: (typeof AMBIANCES)[K]['ambient'] } = {
  veillee: AMBIANCES.veillee.ambient,
  flocons: AMBIANCES.flocons.ambient,
  minuit: AMBIANCES.minuit.ambient,
  champagne: AMBIANCES.champagne.ambient,
  eventslide: AMBIANCES.eventslide.ambient,
  guinguette: AMBIANCES.guinguette.ambient,
  riviera: AMBIANCES.riviera.ambient,
  champs: AMBIANCES.champs.ambient,
  bivouac: AMBIANCES.bivouac.ambient,
  cabaret: AMBIANCES.cabaret.ambient,
  noces: AMBIANCES.noces.ambient,
  billetdoux: AMBIANCES.billetdoux.ambient,
  sortilege: AMBIANCES.sortilege.ambient,
}

/** The front layer's cap per ambiance, sized to hold exactly one burst of that ambiance. */
export const BURST_CAPS: { readonly [K in FxAmbiance]: (typeof AMBIANCES)[K]['burst'] } = {
  veillee: AMBIANCES.veillee.burst,
  flocons: AMBIANCES.flocons.burst,
  minuit: AMBIANCES.minuit.burst,
  champagne: AMBIANCES.champagne.burst,
  eventslide: AMBIANCES.eventslide.burst,
  guinguette: AMBIANCES.guinguette.burst,
  riviera: AMBIANCES.riviera.burst,
  champs: AMBIANCES.champs.burst,
  bivouac: AMBIANCES.bivouac.burst,
  cabaret: AMBIANCES.cabaret.burst,
  noces: AMBIANCES.noces.burst,
  billetdoux: AMBIANCES.billetdoux.burst,
  sortilege: AMBIANCES.sortilege.burst,
}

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

const NO_FIRE = (): number => 0

const makeScene = (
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

/** The scene behind the photographs. Draws nothing at level `off`. */
export const createAmbientScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const pools: Pool[] = []
  const extra: Element[] = []
  const entry: AmbianceFx = AMBIANCES[ambiance]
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

/** The scene in front, fired by an arrival. Draws nothing unless the level lets particles move. */
export const createBurstScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const entry: AmbianceFx = AMBIANCES[ambiance]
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
