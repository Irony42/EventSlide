import { describe, expect, it } from 'vitest'
import { asEventId } from '../../domain/shared/ids'
import { createLiveLoadRegistry } from './liveLoadRegistry'

describe('the live load registry', () => {
  const sources = {
    photoProcessing: { inUse: () => 2, waiting: () => 5, limit: 2 },
    streams: () => ({
      open: 9,
      wallScreens: 3,
      walls: [{ eventId: asEventId('evt'), screens: 3 }],
    }),
  }

  it('reads the gates it was given, and zero uploads until the server binds its limiters', () => {
    const registry = createLiveLoadRegistry(sources)
    expect(registry.reader.read()).toEqual({
      uploads: { photosInFlight: 0, photosMax: 0, clipsInFlight: 0, clipsMax: 0 },
      photoProcessing: { running: 2, limit: 2, waiting: 5 },
      streams: { open: 9, wallScreens: 3, walls: [{ eventId: 'evt', screens: 3 }] },
    })
  })

  it('reads the upload limiters live once bound', () => {
    const registry = createLiveLoadRegistry(sources)
    let photos = 1
    registry.bindUploads({
      photos: { inUse: () => photos, max: 12 },
      clips: { inUse: () => 0, max: 3 },
    })
    expect(registry.reader.read().uploads).toEqual({
      photosInFlight: 1,
      photosMax: 12,
      clipsInFlight: 0,
      clipsMax: 3,
    })
    photos = 4
    expect(registry.reader.read().uploads.photosInFlight).toBe(4)
  })
})
