import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import {
  EMPTY_WALL_REMOTE,
  FEATURE_SECONDS,
  QR_HIDDEN_MS,
  featureFor,
  hideQrFor,
  pause,
  resume,
  showQr,
  unfeature,
  wallRemoteAt,
  type WallRemoteState,
} from './wallRemote'

const NOW = 1_000_000
const photo = asPhotoId('p-1')

const featured = (state: WallRemoteState, seconds: number, nowMs = NOW): WallRemoteState => {
  const result = featureFor(state, photo, seconds, nowMs)
  if (!result.ok) throw new Error('expected a valid duration')
  return result.value
}

describe('wallRemoteAt: an empty state', () => {
  it('says the wall is running, nothing featured and the QR card shown', () => {
    expect(wallRemoteAt(EMPTY_WALL_REMOTE, NOW)).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
    })
  })
})

describe('the pause', () => {
  it('starts at the instant it was asked and says since when', () => {
    const state = pause(EMPTY_WALL_REMOTE, NOW)
    expect(wallRemoteAt(state, NOW)).toMatchObject({ paused: true, pausedSinceMs: NOW })
  })

  it('has no effect when the wall is already paused: the start of the first stays', () => {
    const first = pause(EMPTY_WALL_REMOTE, NOW)
    const second = pause(first, NOW + 60_000)
    expect(second).toBe(first)
    expect(wallRemoteAt(second, NOW + 60_000).pausedSinceMs).toBe(NOW)
  })

  it('does not put itself out with time: a day later the wall is still paused', () => {
    const state = pause(EMPTY_WALL_REMOTE, NOW)
    expect(wallRemoteAt(state, NOW + 24 * 3_600_000).paused).toBe(true)
  })

  it('stops at resume, and resuming a wall that runs changes nothing', () => {
    const resumed = resume(pause(EMPTY_WALL_REMOTE, NOW))
    expect(wallRemoteAt(resumed, NOW)).toEqual(wallRemoteAt(EMPTY_WALL_REMOTE, NOW))
    expect(resume(EMPTY_WALL_REMOTE)).toEqual(EMPTY_WALL_REMOTE)
  })

  it('leaves the featured photograph and the QR card alone', () => {
    const state = hideQrFor(featured(EMPTY_WALL_REMOTE, 30), NOW)
    const paused = pause(state, NOW)
    expect(paused.featured).toEqual(state.featured)
    expect(paused.qrHiddenUntilMs).toBe(state.qrHiddenUntilMs)
    expect(resume(paused).featured).toEqual(state.featured)
  })
})

describe('the featured photograph', () => {
  it('is featured for the seconds asked, and only the four durations are accepted', () => {
    for (const seconds of FEATURE_SECONDS) {
      expect(wallRemoteAt(featured(EMPTY_WALL_REMOTE, seconds), NOW).featured).toEqual({
        photoId: photo,
        untilMs: NOW + seconds * 1000,
      })
    }
    expect([...FEATURE_SECONDS]).toEqual([15, 30, 60, 600])
  })

  it('refuses any other duration with wallRemote.durationInvalid, and keeps the state', () => {
    for (const seconds of [0, 1, 14, 16, 45, 599, 601, 3600, -30, 30.5, Number.NaN]) {
      const result = featureFor(EMPTY_WALL_REMOTE, photo, seconds, NOW)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.code).toBe('wallRemote.durationInvalid')
        expect(result.error.kind).toBe('invalid')
      }
    }
  })

  it('is judged at the instant asked: a second before the deadline it is featured, at it, it is not', () => {
    const state = featured(EMPTY_WALL_REMOTE, 30)
    const until = NOW + 30_000
    expect(wallRemoteAt(state, until - 1).featured).not.toBeNull()
    expect(wallRemoteAt(state, until).featured).toBeNull()
    expect(wallRemoteAt(state, until + 1).featured).toBeNull()
  })

  it('is replaced by the next one: one photograph at a time', () => {
    const other = asPhotoId('p-2')
    const first = featured(EMPTY_WALL_REMOTE, 30)
    const second = featureFor(first, other, 15, NOW + 5000)
    expect(second.ok && wallRemoteAt(second.value, NOW + 5000).featured).toEqual({
      photoId: other,
      untilMs: NOW + 20_000,
    })
  })

  it('is taken off at once by unfeature, whatever time is left', () => {
    const state = unfeature(featured(EMPTY_WALL_REMOTE, 600))
    expect(wallRemoteAt(state, NOW).featured).toBeNull()
    expect(unfeature(EMPTY_WALL_REMOTE)).toEqual(EMPTY_WALL_REMOTE)
  })
})

describe('the QR card', () => {
  it('is hidden for ten minutes, then comes back by itself', () => {
    const state = hideQrFor(EMPTY_WALL_REMOTE, NOW)
    const until = NOW + QR_HIDDEN_MS
    expect(QR_HIDDEN_MS).toBe(600_000)
    expect(wallRemoteAt(state, until - 1)).toMatchObject({ qrHidden: true, qrHiddenUntilMs: until })
    expect(wallRemoteAt(state, until)).toEqual({ paused: false, featured: null, qrHidden: false })
  })

  it('is not hidden again while it is hidden: the ten minutes are not extended by a double tap', () => {
    const first = hideQrFor(EMPTY_WALL_REMOTE, NOW)
    expect(hideQrFor(first, NOW + 1000)).toBe(first)
  })

  it('can be hidden again once its time is over', () => {
    const first = hideQrFor(EMPTY_WALL_REMOTE, NOW)
    const later = NOW + QR_HIDDEN_MS
    expect(hideQrFor(first, later).qrHiddenUntilMs).toBe(later + QR_HIDDEN_MS)
  })

  it('is shown again at once by showQr', () => {
    const state = showQr(hideQrFor(EMPTY_WALL_REMOTE, NOW))
    expect(wallRemoteAt(state, NOW).qrHidden).toBe(false)
    expect(showQr(EMPTY_WALL_REMOTE)).toEqual(EMPTY_WALL_REMOTE)
  })
})
