/**
 * `GuestFxLayer` is downloaded after the guest's page has painted: the decor (and the particle
 * engine under it) is never part of the guest's first download. One `import()`, kept for the page's
 * life; `peekGuestFxLayer()` answers synchronously once it has arrived.
 */
import type * as GuestFxLayerModuleNs from './GuestFxLayer'

type GuestFxLayerModule = typeof GuestFxLayerModuleNs

let loaded: GuestFxLayerModule | undefined
let loading: Promise<GuestFxLayerModule> | undefined

export const loadGuestFxLayer = (): Promise<GuestFxLayerModule> => {
  loading ??= import('./GuestFxLayer').then(
    (module) => {
      loaded = module
      return module
    },
    (error: unknown) => {
      // A failed download (the venue Wi-Fi dropped) may be tried again by the next mount.
      loading = undefined
      throw error
    },
  )
  return loading
}

export const peekGuestFxLayer = (): GuestFxLayerModule | undefined => loaded
