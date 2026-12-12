/**
 * The door a page goes through to an ambiance's wall scenes: one `import()` per key, so the wall
 * downloads the ambiance it wears and a guest's phone (the festive four's `FxLayer`) downloads
 * nothing of the others. All thirteen together are about 70 kB of minified code, which is what
 * pushed the guest's first paint over the 400 kB budget of `web/vite.config.ts` when they were
 * imported at once.
 *
 * **This file must never import `ambiances/index.ts` or `scenes.ts`**, nor `ambiances/<key>.ts`
 * other than through `import()`: the bundler (Rolldown) links a chunk to every module it imports,
 * used or not, so one static import of the eager `AMBIANCES` puts all thirteen back before the first
 * paint. `lazyRegistry.test.ts` reads the imports of the page-side modules and fails on one.
 *
 * - `loadAmbiance(key)` -> `Promise<AmbianceFx>`, once per page; `peekAmbiance(key)` once loaded.
 * - `hidesStaticGarland(key)`: answered without loading anything (the wall asks before it draws).
 * - `confined(fx)`: the rule every burst obeys, applied here and by the eager `AMBIANCES` alike.
 */
import type { FxAmbiance } from './particles'
import { confineBurst } from './ambiances/confine'
import type { AmbianceFx } from './ambiances/types'

/**
 * The ambiance with its burst kept inside the area it is given (`confine.ts`): the one place the rule
 * is applied, so no ambiance can forget it.
 */
export const confined = <T extends AmbianceFx>(fx: T): T => ({
  ...fx,
  fire: (ctx) => fx.fire(confineBurst(ctx)),
})

/** One `import()` per key: the bundler cuts one chunk per ambiance. */
const LOADERS = {
  veillee: async () => confined((await import('./ambiances/veillee')).veilleeFx),
  flocons: async () => confined((await import('./ambiances/flocons')).floconsFx),
  minuit: async () => confined((await import('./ambiances/minuit')).minuitFx),
  champagne: async () => confined((await import('./ambiances/champagne')).champagneFx),
  eventslide: async () => confined((await import('./ambiances/eventslide')).eventslideFx),
  guinguette: async () => confined((await import('./ambiances/guinguette')).guinguetteFx),
  riviera: async () => confined((await import('./ambiances/riviera')).rivieraFx),
  champs: async () => confined((await import('./ambiances/champs')).champsFx),
  bivouac: async () => confined((await import('./ambiances/bivouac')).bivouacFx),
  cabaret: async () => confined((await import('./ambiances/cabaret')).cabaretFx),
  noces: async () => confined((await import('./ambiances/noces')).nocesFx),
  billetdoux: async () => confined((await import('./ambiances/billetdoux')).billetdouxFx),
  sortilege: async () => confined((await import('./ambiances/sortilege')).sortilegeFx),
} as const satisfies Record<FxAmbiance, () => Promise<AmbianceFx>>

const loaded = new Map<FxAmbiance, AmbianceFx>()
const loading = new Map<FxAmbiance, Promise<AmbianceFx>>()

/** The ambiance's wall scenes, downloaded on first use and kept for the page's life. */
export const loadAmbiance = (ambiance: FxAmbiance): Promise<AmbianceFx> => {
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

/** The ambiance's wall scenes if `loadAmbiance` has already brought them, else `undefined`. */
export const peekAmbiance = (ambiance: FxAmbiance): AmbianceFx | undefined => loaded.get(ambiance)

/**
 * The ambiances whose static ornament garland hides while their ambient decor is mounted: each
 * entry's `hidesStaticGarland: true`, written out because the wall asks before it has loaded the
 * scenes. `lazyRegistry.test.ts` fails when this table and the entries' flags disagree.
 */
const HIDES_STATIC_GARLAND = {
  veillee: true,
  flocons: false,
  minuit: false,
  champagne: false,
  eventslide: false,
  guinguette: true,
  riviera: false,
  champs: false,
  bivouac: false,
  cabaret: false,
  noces: false,
  billetdoux: false,
  sortilege: false,
} as const satisfies Record<FxAmbiance, boolean>

/** Whether the ambiance's static ornament garland hides while its ambient decor is mounted. */
export const hidesStaticGarland = (ambiance: FxAmbiance): boolean => HIDES_STATIC_GARLAND[ambiance]
