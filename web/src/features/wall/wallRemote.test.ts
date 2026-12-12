import { describe, expect, it } from 'vitest'
import { wallRemoteAt } from './wallRemote'

const NOW = Date.parse('2026-12-02T21:00:00.000Z')
const iso = (ms: number): string => new Date(ms).toISOString()

describe('what the wall remote control says at one instant of the server clock', () => {
  it('says nothing for a server that sent no remote', () => {
    expect(wallRemoteAt(undefined, NOW)).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
      nextChangeMs: null,
    })
  })

  it('features the photograph until its deadline, which belongs to the state after it', () => {
    const remote = {
      paused: false,
      featured: { photoId: 'p1', until: iso(NOW + 1_000) },
      qrHiddenUntil: null,
      moment: null,
    }

    expect(wallRemoteAt(remote, NOW).featured).toEqual({ photoId: 'p1', untilMs: NOW + 1_000 })
    expect(wallRemoteAt(remote, NOW + 999).featured).not.toBeNull()
    expect(wallRemoteAt(remote, NOW + 1_000).featured).toBeNull()
    expect(wallRemoteAt(remote, NOW + 1_001).featured).toBeNull()
  })

  it('hides the card until its deadline, which belongs to the state after it', () => {
    const remote = { paused: false, featured: null, qrHiddenUntil: iso(NOW + 1_000), moment: null }

    expect(wallRemoteAt(remote, NOW + 999).qrHidden).toBe(true)
    expect(wallRemoteAt(remote, NOW + 1_000).qrHidden).toBe(false)
  })

  it('never lets the pause expire, however late it is', () => {
    const remote = { paused: true, featured: null, qrHiddenUntil: null, moment: null }

    expect(wallRemoteAt(remote, NOW).paused).toBe(true)
    expect(wallRemoteAt(remote, NOW + 24 * 60 * 60_000).paused).toBe(true)
    expect(wallRemoteAt(remote, NOW + 24 * 60 * 60_000).nextChangeMs).toBeNull()
  })

  it('names the nearest deadline still ahead, and none once both have passed', () => {
    const remote = {
      paused: false,
      featured: { photoId: 'p1', until: iso(NOW + 30_000) },
      qrHiddenUntil: iso(NOW + 10_000),
      moment: null,
    }

    expect(wallRemoteAt(remote, NOW).nextChangeMs).toBe(NOW + 10_000)
    expect(wallRemoteAt(remote, NOW + 10_000).nextChangeMs).toBe(NOW + 30_000)
    expect(wallRemoteAt(remote, NOW + 30_000).nextChangeMs).toBeNull()
  })

  it('does not obey a deadline it cannot read', () => {
    const remote = {
      paused: false,
      featured: { photoId: 'p1', until: 'soon' },
      qrHiddenUntil: 'later',
      moment: null,
    }

    expect(wallRemoteAt(remote, NOW)).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
      nextChangeMs: null,
    })
  })
})
