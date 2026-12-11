/**
 * The registry: ambiance key -> its scenes. The one place that names every `ambiances/<key>.ts`.
 *
 * A builder never edits this file once their key is here: they replace the body of
 * `ambiances/<key>.ts`. `scenes.ts` (`createAmbientScene`, `createBurstScene`), `AMBIENT_CAPS`,
 * `BURST_CAPS` and the wall's garland rule all read this object, so a key added to `FX_AMBIANCES`
 * without an entry here fails the build (`satisfies Record<FxAmbiance, AmbianceFx>`).
 */
import type { FxAmbiance } from '../particles'
import { bivouacFx } from './bivouac'
import { billetdouxFx } from './billetdoux'
import { cabaretFx } from './cabaret'
import { champagneFx } from './champagne'
import { champsFx } from './champs'
import { eventslideFx } from './eventslide'
import { floconsFx } from './flocons'
import { guinguetteFx } from './guinguette'
import { minuitFx } from './minuit'
import { nocesFx } from './noces'
import { rivieraFx } from './riviera'
import { sortilegeFx } from './sortilege'
import { veilleeFx } from './veillee'
import type { AmbianceFx } from './types'

export const AMBIANCES = {
  veillee: veilleeFx,
  flocons: floconsFx,
  minuit: minuitFx,
  champagne: champagneFx,
  eventslide: eventslideFx,
  guinguette: guinguetteFx,
  riviera: rivieraFx,
  champs: champsFx,
  bivouac: bivouacFx,
  cabaret: cabaretFx,
  noces: nocesFx,
  billetdoux: billetdouxFx,
  sortilege: sortilegeFx,
} as const satisfies Record<FxAmbiance, AmbianceFx>

/** Whether the ambiance's static ornament garland hides while its ambient decor is mounted. */
export const hidesStaticGarland = (ambiance: FxAmbiance): boolean => {
  const entry: AmbianceFx = AMBIANCES[ambiance]
  return entry.hidesStaticGarland === true
}

export type { AmbianceFx, AmbientContext, BurstContext } from './types'
