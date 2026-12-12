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
import { confineBurst } from './confine'
import type { AmbianceFx } from './types'

/**
 * The ambiance with its burst kept inside the area it is given (`confine.ts`): the one place the rule
 * is applied, so no ambiance can forget it.
 */
const confined = <T extends AmbianceFx>(fx: T): T => ({
  ...fx,
  fire: (ctx) => fx.fire(confineBurst(ctx)),
})

export const AMBIANCES = {
  veillee: confined(veilleeFx),
  flocons: confined(floconsFx),
  minuit: confined(minuitFx),
  champagne: confined(champagneFx),
  eventslide: confined(eventslideFx),
  guinguette: confined(guinguetteFx),
  riviera: confined(rivieraFx),
  champs: confined(champsFx),
  bivouac: confined(bivouacFx),
  cabaret: confined(cabaretFx),
  noces: confined(nocesFx),
  billetdoux: confined(billetdouxFx),
  sortilege: confined(sortilegeFx),
} as const satisfies Record<FxAmbiance, AmbianceFx>

/** Whether the ambiance's static ornament garland hides while its ambient decor is mounted. */
export const hidesStaticGarland = (ambiance: FxAmbiance): boolean => {
  const entry: AmbianceFx = AMBIANCES[ambiance]
  return entry.hidesStaticGarland === true
}

export type { AmbianceFx, AmbientContext, BurstArea, BurstContext } from './types'
