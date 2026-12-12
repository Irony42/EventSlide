import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import {
  EMPTY_WALL_REMOTE,
  FEATURE_SECONDS,
  QR_HIDDEN_MS,
  featureFor,
  endMoment,
  hideQrFor,
  launchMoment,
  momentShownFor,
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
      moment: null,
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
    expect(wallRemoteAt(state, until)).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
      moment: null,
    })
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

describe('the host moment', () => {
  it('starts on a host ambiance, for its catalogue length, and reads back until then', () => {
    const result = launchMoment(EMPTY_WALL_REMOTE, 'noces', true, NOW)
    if (!result.ok) throw new Error('expected ok')
    expect(result.value.moment).toEqual({ kind: 'maries', startedAtMs: NOW, untilMs: NOW + 18_000 })
    expect(wallRemoteAt(result.value, NOW + 17_999).moment?.kind).toBe('maries')
  })

  it('is over at its deadline itself', () => {
    const result = launchMoment(EMPTY_WALL_REMOTE, 'noces', true, NOW)
    if (!result.ok) throw new Error('expected ok')
    expect(wallRemoteAt(result.value, NOW + 18_000).moment).toBeNull()
  })

  it('is refused with wallRemote.momentDisabled when the setting is off, before anything else', () => {
    const off = launchMoment(EMPTY_WALL_REMOTE, 'noces', false, NOW)
    expect(!off.ok && off.error.code).toBe('wallRemote.momentDisabled')
    const offAndNone = launchMoment(EMPTY_WALL_REMOTE, 'champs', false, NOW)
    expect(!offAndNone.ok && offAndNone.error.code).toBe('wallRemote.momentDisabled')
  })

  it.each(['eventslide', 'champs', 'custom', 'minuit', 'sortilege'])(
    'is refused with wallRemote.noMoment for %s',
    (ambiance) => {
      const result = launchMoment(EMPTY_WALL_REMOTE, ambiance, true, NOW)
      expect(!result.ok && result.error.code).toBe('wallRemote.noMoment')
    },
  )

  it('has no effect while one plays: no restart, no stretch; at the deadline it may start again', () => {
    const first = launchMoment(EMPTY_WALL_REMOTE, 'noces', true, NOW)
    if (!first.ok) throw new Error('expected ok')
    const again = launchMoment(first.value, 'noces', true, NOW + 5_000)
    expect(again.ok && again.value).toBe(first.value)
    const later = launchMoment(first.value, 'noces', true, NOW + 18_000)
    expect(later.ok && later.value.moment?.startedAtMs).toBe(NOW + 18_000)
  })

  it('starts the new ambiance’s moment at once while another kind is stored and unexpired', () => {
    // Noces launched « Vive les mariés », then the host switched the ambiance to Cabaret: the stored
    // maries plays nowhere any more, so « Lever de rideau » must start, not be answered as playing.
    const maries = launchMoment(EMPTY_WALL_REMOTE, 'noces', true, NOW)
    if (!maries.ok) throw new Error('expected ok')
    const rideau = launchMoment(maries.value, 'cabaret', true, NOW + 5_000)
    expect(rideau.ok && rideau.value.moment).toEqual({
      kind: 'rideau',
      startedAtMs: NOW + 5_000,
      untilMs: NOW + 5_000 + 11_000,
    })
  })

  it('is shown to a reader only while moments are on and when it is the ambiance’s own', () => {
    const maries = { kind: 'maries' as const, startedAtMs: NOW, untilMs: NOW + 18_000 }
    expect(momentShownFor(maries, 'noces', true)).toBe(maries)
    expect(momentShownFor(maries, 'noces', false)).toBeNull()
    expect(momentShownFor(maries, 'cabaret', true)).toBeNull()
    expect(momentShownFor(maries, 'champs', true)).toBeNull()
    expect(momentShownFor(null, 'noces', true)).toBeNull()
  })

  it('ends at once, leaves the rest alone, and ending nothing changes nothing', () => {
    const paused = pause(EMPTY_WALL_REMOTE, NOW)
    const started = launchMoment(paused, 'cabaret', true, NOW)
    if (!started.ok) throw new Error('expected ok')
    const ended = endMoment(started.value)
    expect(ended.moment).toBeNull()
    expect(ended.pausedAtMs).toBe(NOW)
    expect(endMoment(EMPTY_WALL_REMOTE)).toEqual(EMPTY_WALL_REMOTE)
  })
})
