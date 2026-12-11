/**
 * The phone decor of the nine « wahou » ambiances (decision of 11/12 evening: « pas juste les murs,
 * aussi côté téléphone »), from the approved mock-up
 * C:/src/eventslide-suivi/maquettes/ambiances-telephones-wahou-2026-12-11.
 *
 * Same engine as the wall (`Pool`, `effects`, `sprites`, the `AmbianceFx` contract of
 * `ambiances/types.ts`), with its own scenes: one file per ambiance, caps of the mock-up's notes
 * (about a third of the wall's), a burst only when a photograph is sent, nothing in front of a
 * control. The festive four keep drawing from `ambiances/` at `GUEST_SHARE` of the wall (see
 * `design-system/components/GuestFx.tsx`, which mounts both).
 *
 * - `GUEST_WAHOU_AMBIANCES`, `hasGuestWahou(value)`
 * - `createGuestAmbient(key, layer, { level, rnd })`, `createGuestBurst(key, layer, { level, rnd })`:
 *   same shape as `createAmbientScene` / `createBurstScene` (`FxScene`), the caps are the phone's own
 *   (`GUEST_AMBIENT_CAPS`, `GUEST_BURST_CAPS`): `half` halves them, `static` keeps a still decor.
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
import type { FxScene } from '../scenes'
import type { AmbianceFx, AmbientContext, BurstContext } from '../ambiances/types'
import { billetdouxGuestFx } from './billetdoux'
import { bivouacGuestFx } from './bivouac'
import { cabaretGuestFx } from './cabaret'
import { champsGuestFx } from './champs'
import { eventslideGuestFx } from './eventslide'
import { guinguetteGuestFx } from './guinguette'
import { phoneStage } from './kit'
import { nocesGuestFx } from './noces'
import { rivieraGuestFx } from './riviera'
import { sortilegeGuestFx } from './sortilege'

export const GUEST_WAHOU_AMBIANCES = [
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
export type GuestWahouAmbiance = (typeof GUEST_WAHOU_AMBIANCES)[number]

export const GUEST_DECOR = {
  eventslide: eventslideGuestFx,
  guinguette: guinguetteGuestFx,
  riviera: rivieraGuestFx,
  champs: champsGuestFx,
  bivouac: bivouacGuestFx,
  cabaret: cabaretGuestFx,
  noces: nocesGuestFx,
  billetdoux: billetdouxGuestFx,
  sortilege: sortilegeGuestFx,
} as const satisfies Record<GuestWahouAmbiance, AmbianceFx>

export const hasGuestWahou = (value: unknown): value is GuestWahouAmbiance =>
  typeof value === 'string' && (GUEST_WAHOU_AMBIANCES as readonly string[]).includes(value)

/** Live nodes each family may hold on a phone at `full` (`half` halves them). */
export const GUEST_AMBIENT_CAPS: {
  readonly [K in GuestWahouAmbiance]: (typeof GUEST_DECOR)[K]['ambient']
} = {
  eventslide: GUEST_DECOR.eventslide.ambient,
  guinguette: GUEST_DECOR.guinguette.ambient,
  riviera: GUEST_DECOR.riviera.ambient,
  champs: GUEST_DECOR.champs.ambient,
  bivouac: GUEST_DECOR.bivouac.ambient,
  cabaret: GUEST_DECOR.cabaret.ambient,
  noces: GUEST_DECOR.noces.ambient,
  billetdoux: GUEST_DECOR.billetdoux.ambient,
  sortilege: GUEST_DECOR.sortilege.ambient,
}

/** The front layer's cap: exactly one send burst. */
export const GUEST_BURST_CAPS: {
  readonly [K in GuestWahouAmbiance]: (typeof GUEST_DECOR)[K]['burst']
} = {
  eventslide: GUEST_DECOR.eventslide.burst,
  guinguette: GUEST_DECOR.guinguette.burst,
  riviera: GUEST_DECOR.riviera.burst,
  champs: GUEST_DECOR.champs.burst,
  bivouac: GUEST_DECOR.bivouac.burst,
  cabaret: GUEST_DECOR.cabaret.burst,
  noces: GUEST_DECOR.noces.burst,
  billetdoux: GUEST_DECOR.billetdoux.burst,
  sortilege: GUEST_DECOR.sortilege.burst,
}

/** Where a send burst may land on a phone: the middle, between the header and the buttons. */
export const GUEST_AREA: FxArea = { x0: 0.2, x1: 0.8, y0: 0.3, y1: 0.6 }

export interface GuestSceneOptions {
  readonly level: FxLevel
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

/** The phone's decor behind the page. Nothing at `off`; a still decor at `static`. */
export const createGuestAmbient = (
  ambiance: GuestWahouAmbiance,
  layer: HTMLElement,
  { level, rnd = Math.random }: GuestSceneOptions,
): FxScene => {
  const stage = phoneStage(layer, rnd)
  const scheduler = createScheduler()
  const pools: Pool[] = []
  const extra: Element[] = []
  const entry: AmbianceFx = GUEST_DECOR[ambiance]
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

/** The send burst, in front of the page. Draws nothing unless the level lets particles move. */
export const createGuestBurst = (
  ambiance: GuestWahouAmbiance,
  layer: HTMLElement,
  { level, rnd = Math.random }: GuestSceneOptions,
): FxScene => {
  const stage = phoneStage(layer, rnd)
  const scheduler = createScheduler()
  const entry: AmbianceFx = GUEST_DECOR[ambiance]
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
