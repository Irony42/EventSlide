/**
 * What the box is doing at this instant (spec 44, section 3.3), read from the gates that already
 * exist. **Read only**: each figure is a plain count taken from the gate that holds it
 * (`inUse()`), no reading takes a permit or changes how a gate behaves.
 */
export interface LiveLoad {
  readonly uploads: {
    readonly photosInFlight: number
    readonly photosMax: number
    readonly clipsInFlight: number
    readonly clipsMax: number
  }
  readonly photoProcessing: {
    readonly running: number
    readonly limit: number
    readonly waiting: number
  }
  readonly streams: { readonly open: number; readonly wallScreens: number }
}

export interface LiveLoadReader {
  read(): LiveLoad
}
