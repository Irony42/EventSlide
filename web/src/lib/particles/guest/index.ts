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
 * This file holds all nine at once (`GUEST_DECOR`, the caps tables, `createGuestAmbient(key, ...)` /
 * `createGuestBurst(key, ...)`): it is for the tests. **A page never imports it**: `GuestFx` goes
 * through `./scene.ts` (keys, one `import()` per key, `buildGuestAmbient` / `buildGuestBurst`), which
 * this file re-exports.
 *
 * - `GUEST_WAHOU_AMBIANCES`, `hasGuestWahou(value)`, `GUEST_AREA`, `loadGuestDecor` (from `./scene`)
 * - `createGuestAmbient(key, layer, { level, rnd })`, `createGuestBurst(key, layer, { level, rnd })`:
 *   same shape as `createAmbientScene` / `createBurstScene` (`FxScene`), the caps are the phone's own
 *   (`GUEST_AMBIENT_CAPS`, `GUEST_BURST_CAPS`): `half` halves them, `static` keeps a still decor.
 */
import type { FxScene } from '../buildScene'
import type { AmbianceFx } from '../ambiances/types'
import {
  buildGuestAmbient,
  buildGuestBurst,
  type GuestSceneOptions,
  type GuestWahouAmbiance,
} from './scene'
import { billetdouxGuestFx } from './billetdoux'
import { bivouacGuestFx } from './bivouac'
import { cabaretGuestFx } from './cabaret'
import { champsGuestFx } from './champs'
import { eventslideGuestFx } from './eventslide'
import { guinguetteGuestFx } from './guinguette'
import { nocesGuestFx } from './noces'
import { rivieraGuestFx } from './riviera'
import { sortilegeGuestFx } from './sortilege'

export * from './scene'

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

/** The phone's decor behind the page, by key. Nothing at `off`; a still decor at `static`. */
export const createGuestAmbient = (
  ambiance: GuestWahouAmbiance,
  layer: HTMLElement,
  options: GuestSceneOptions,
): FxScene => buildGuestAmbient(ambiance, GUEST_DECOR[ambiance], layer, options)

/** The send burst, by key, in front of the page. Draws nothing unless the level lets particles move. */
export const createGuestBurst = (
  ambiance: GuestWahouAmbiance,
  layer: HTMLElement,
  options: GuestSceneOptions,
): FxScene => buildGuestBurst(GUEST_DECOR[ambiance], layer, options)
