/**
 * The scenes of every ambiance at once, by key (see `particles.ts` for the module as a whole, its
 * rules and the API list; `effects.ts` for the effects; `ambiances/` for what each ambiance draws
 * and `ambiances/types.ts` for the contract).
 *
 * - `createAmbientScene(key, layer, options)`: behind the photos, on its own clock.
 * - `createBurstScene(key, layer, options)`: in front. `fire()` plays the arrival burst of the
 *   ambiance. The throttle is the caller's (`gateAt`).
 * - `AMBIENT_CAPS`, `BURST_CAPS`: the wall's caps of every ambiance.
 *
 * They read the eager registry (`AMBIANCES`), so this file is for the tests and for code that is
 * already on the wall. **A guest's page never imports it**: `FxLayer` builds from
 * `buildScene.ts` with the one ambiance `loadAmbiance.ts` downloads (`lazyRegistry.test.ts`).
 * The engine itself (level ladder, caps, timers, cleanup) is `buildScene.ts`.
 */
import type { FxAmbiance } from './particles'
import { AMBIANCES } from './ambiances'
import { buildAmbientScene, buildBurstScene, type FxScene, type SceneOptions } from './buildScene'

export * from './effects'
export { CONFETTI_COLOURS, GOLD_SPARKS, NEW_YEAR_SPARKS, BULB_COLOURS } from './sprites'
export { AMBIANCES, hidesStaticGarland } from './ambiances'
export { buildAmbientScene, buildBurstScene } from './buildScene'
export type { FxScene, SceneOptions } from './buildScene'
export { loadAmbiance, peekAmbiance } from './loadAmbiance'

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

/** The scene behind the photographs, by key. Draws nothing at level `off`. */
export const createAmbientScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  options: SceneOptions,
): FxScene => buildAmbientScene(ambiance, AMBIANCES[ambiance], layer, options)

/** The scene in front, by key, fired by an arrival. Draws nothing unless the level lets particles move. */
export const createBurstScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  options: SceneOptions,
): FxScene => buildBurstScene(AMBIANCES[ambiance], layer, options)
