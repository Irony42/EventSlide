import type { LiveLoad, LiveLoadReader } from '../../application/ports/liveLoad'

/** A gate that can say how many slots are held and how many there are. */
export interface SlotGauge {
  readonly inUse: () => number
  readonly max: number
}

export interface LiveLoadSources {
  readonly photoProcessing: {
    readonly inUse: () => number
    readonly waiting: () => number
    readonly limit: number
  }
  readonly streams: () => { readonly open: number; readonly wallScreens: number }
}

export interface LiveLoadRegistry {
  readonly reader: LiveLoadReader
  /**
   * The two upload limiters are built by `buildServer`, after the container, so it hands their gauges
   * back here once. Until then (a server not yet built) the upload figures read zero.
   */
  bindUploads(gauges: { readonly photos: SlotGauge; readonly clips: SlotGauge }): void
}

const NO_GAUGE: SlotGauge = { inUse: () => 0, max: 0 }

/** Reads the gates the operator's monitor looks at, without taking a permit from any of them. */
export const createLiveLoadRegistry = (sources: LiveLoadSources): LiveLoadRegistry => {
  let photos = NO_GAUGE
  let clips = NO_GAUGE
  return {
    bindUploads: (gauges) => {
      photos = gauges.photos
      clips = gauges.clips
    },
    reader: {
      read: (): LiveLoad => ({
        uploads: {
          photosInFlight: photos.inUse(),
          photosMax: photos.max,
          clipsInFlight: clips.inUse(),
          clipsMax: clips.max,
        },
        photoProcessing: {
          running: sources.photoProcessing.inUse(),
          limit: sources.photoProcessing.limit,
          waiting: sources.photoProcessing.waiting(),
        },
        streams: sources.streams(),
      }),
    },
  }
}
