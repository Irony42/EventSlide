/**
 * The registry: ambiance key -> its scenes. The one place that names every `ambiances/<key>.ts`.
 *
 * A builder never edits this file once their key is here: they replace the body of
 * `ambiances/<key>.ts`. `scenes.ts` (`createAmbientScene`, `createBurstScene`), `AMBIENT_CAPS` and
 * `BURST_CAPS` read this object, so a key added to `FX_AMBIANCES` without an entry here fails the
 * build (`satisfies Record<FxAmbiance, AmbianceFx>`).
 *
 * `AMBIANCES` holds all thirteen at once: it is for the tests and the caps tables. **A page never
 * imports this file**: it would download every ambiance's code. A page loads the one it wears through
 * `../loadAmbiance.ts` (one `import()` per key; it also answers `hidesStaticGarland`, re-exported
 * here, and applies the same `confined` rule). `lazyRegistry.test.ts` pins both.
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
import { confined } from '../loadAmbiance'
import type { AmbianceFx } from './types'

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

export { hidesStaticGarland } from '../loadAmbiance'

export type { AmbianceFx, AmbientContext, BurstArea, BurstContext } from './types'
