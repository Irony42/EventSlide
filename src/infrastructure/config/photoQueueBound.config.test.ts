import { describe, expect, it } from 'vitest'
import { loadConfig } from './env'

/**
 * **The bound on photograph requests waiting at the processing gate is derived, not set.** Twice the
 * resolved photo total (`MAX_CONCURRENT_UPLOAD_REQUESTS`), so there is no second figure to keep in
 * agreement with it. It does not follow the per-event figure or the clip bucket.
 */
describe('uploads.maxQueuedPhotoRequests', () => {
  const dev = { NODE_ENV: 'development' }

  it('is 8 by default, twice the default of 4 upload slots', () => {
    expect(loadConfig(dev).uploads.maxQueuedPhotoRequests).toBe(8)
  })

  it('follows the photograph total: 12 slots give 24', () => {
    expect(
      loadConfig({ ...dev, MAX_CONCURRENT_UPLOAD_REQUESTS: '12' }).uploads.maxQueuedPhotoRequests,
    ).toBe(24)
  })

  it('is 2 with a single slot', () => {
    expect(
      loadConfig({ ...dev, MAX_CONCURRENT_UPLOAD_REQUESTS: '1' }).uploads.maxQueuedPhotoRequests,
    ).toBe(2)
  })

  it('ignores the per-event figure and the clip bucket', () => {
    const config = loadConfig({
      ...dev,
      MAX_CONCURRENT_UPLOAD_REQUESTS: '6',
      MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT: '2',
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS: '9',
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT: '3',
    })

    expect(config.uploads.maxQueuedPhotoRequests).toBe(12)
  })

  it('is a plain number of the config, with no variable of its own', () => {
    // A stray MAX_QUEUED_PHOTO_REQUESTS is not read.
    expect(
      loadConfig({ ...dev, MAX_QUEUED_PHOTO_REQUESTS: '99' }).uploads.maxQueuedPhotoRequests,
    ).toBe(8)
  })
})
