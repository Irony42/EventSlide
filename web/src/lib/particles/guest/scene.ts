/**
 * The door a guest's page goes through to the phone decor of the nine « wahou » ambiances: the keys,
 * one `import()` per key, and the two scenes built from the one entry that was downloaded. A guest
 * downloads the decor of the ambiance they wear, after the first paint, and nothing of the others.
 *
 * **This file must never import `./index.ts` nor a `./<key>.ts` other than through `import()`**: the
 * bundler (Rolldown) links a chunk to every module it imports, used or not, so one static import of
 * the eager `GUEST_DECOR` puts all nine back before the first paint. `lazyRegistry.test.ts` reads
 * the imports of the page-side modules and fails on one.
 *
 * - `GUEST_WAHOU_AMBIANCES`, `hasGuestWahou(value)` (from `./keys`, what the page asks before painting), `GUEST_AREA`
 * - `loadGuestDecor(key)` -> `Promise<AmbianceFx>`, once per page; `peekGuestDecor(key)` once loaded
 * - `buildGuestAmbient(key, entry, layer, { level, rnd })`, `buildGuestBurst(entry, layer, { level, rnd })`:
 *   same shape as `buildAmbientScene` / `buildBurstScene` (`FxScene`), with the phone's own caps
 *   (the entry's): `half` halves them, `static` keeps a still decor.
 */
import {
  animates,
  between,
  createPool,
  createScheduler,
  scaledCap,
  type FxLevel,
  type Pool,
} from '../particles'
import type { FxArea } from '../effects'
import { makeScene, NO_FIRE, type FxScene } from '../buildScene'
import type { AmbianceFx, AmbientContext, BurstContext } from '../ambiances/types'
import type { GuestWahouAmbiance } from './keys'
import { phoneStage } from './kit'

export { GUEST_WAHOU_AMBIANCES, hasGuestWahou } from './keys'
export type { GuestWahouAmbiance } from './keys'

/** One `import()` per key: the bundler cuts one chunk per phone decor. */
const LOADERS = {
  eventslide: async () => (await import('./eventslide')).eventslideGuestFx,
  guinguette: async () => (await import('./guinguette')).guinguetteGuestFx,
  riviera: async () => (await import('./riviera')).rivieraGuestFx,
  champs: async () => (await import('./champs')).champsGuestFx,
  bivouac: async () => (await import('./bivouac')).bivouacGuestFx,
  cabaret: async () => (await import('./cabaret')).cabaretGuestFx,
  noces: async () => (await import('./noces')).nocesGuestFx,
  billetdoux: async () => (await import('./billetdoux')).billetdouxGuestFx,
  sortilege: async () => (await import('./sortilege')).sortilegeGuestFx,
} as const satisfies Record<GuestWahouAmbiance, () => Promise<AmbianceFx>>

const loaded = new Map<GuestWahouAmbiance, AmbianceFx>()
const loading = new Map<GuestWahouAmbiance, Promise<AmbianceFx>>()

/** The ambiance's phone scenes, downloaded on first use and kept for the page's life. */
export const loadGuestDecor = (ambiance: GuestWahouAmbiance): Promise<AmbianceFx> => {
  const pending = loading.get(ambiance)
  if (pending !== undefined) return pending
  const made = LOADERS[ambiance]().then(
    (entry) => {
      loaded.set(ambiance, entry)
      return entry
    },
    (error: unknown) => {
      // A failed download (the venue Wi-Fi dropped) may be tried again by the next mount.
      loading.delete(ambiance)
      throw error
    },
  )
  loading.set(ambiance, made)
  return made
}

/** The phone scenes if `loadGuestDecor` has already brought them, else `undefined`. */
export const peekGuestDecor = (ambiance: GuestWahouAmbiance): AmbianceFx | undefined =>
  loaded.get(ambiance)

/** Where a send burst may land on a phone: the middle, between the header and the buttons. */
export const GUEST_AREA: FxArea = { x0: 0.2, x1: 0.8, y0: 0.3, y1: 0.6 }

export interface GuestSceneOptions {
  readonly level: FxLevel
  readonly rnd?: () => number
}

/** The phone's decor behind the page, from a loaded entry. Nothing at `off`; a still decor at `static`. */
export const buildGuestAmbient = (
  ambiance: GuestWahouAmbiance,
  entry: AmbianceFx,
  layer: HTMLElement,
  { level, rnd = Math.random }: GuestSceneOptions,
): FxScene => {
  const stage = phoneStage(layer, rnd)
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
        throw new RangeError(`${ambiance} (phone) declares no ambient family "${family}"`)
      const made = createPool(layer, scaledCap(cap, level))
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

/** The send burst, from a loaded entry, in front of the page. Draws nothing unless the level moves. */
export const buildGuestBurst = (
  entry: AmbianceFx,
  layer: HTMLElement,
  { level, rnd = Math.random }: GuestSceneOptions,
): FxScene => {
  const stage = phoneStage(layer, rnd)
  const scheduler = createScheduler()
  const front = createPool(layer, animates(level) ? scaledCap(entry.burst, level) : 0)
  const fire = (area: FxArea = GUEST_AREA): number => {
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
