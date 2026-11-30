import { describe, expect, it } from 'vitest'
import {
  SIGNUP_DISK_PER_CLIENT_BYTES,
  SIGNUP_FRESH_CLIENT_DAYS,
  signupDiskAllowsOpening,
  signupDiskThreshold,
  signupFreshClientsSince,
} from './signupDiskGuard'

describe('signupDiskThreshold', () => {
  it('is the minimum free plus 5 GB for the newcomer on an empty box', () => {
    expect(signupDiskThreshold({ minFreeDiskBytes: 1_000, clientsReservingRoom: 0 })).toBe(
      1_000 + 5_000_000_000,
    )
  })

  it('adds 5 GB for each client that has an event not yet purged', () => {
    expect(signupDiskThreshold({ minFreeDiskBytes: 1_000, clientsReservingRoom: 3 })).toBe(
      1_000 + 4 * SIGNUP_DISK_PER_CLIENT_BYTES,
    )
  })

  it('is exactly 5 GB per client, as docs/costs.md says', () => {
    expect(SIGNUP_DISK_PER_CLIENT_BYTES).toBe(5_000_000_000)
  })
})

describe('signupFreshClientsSince', () => {
  it('is 30 days before now', () => {
    expect(signupFreshClientsSince(new Date('2026-12-31T12:00:00.000Z')).toISOString()).toBe(
      '2026-12-01T12:00:00.000Z',
    )
    expect(SIGNUP_FRESH_CLIENT_DAYS).toBe(30)
  })
})

describe('signupDiskAllowsOpening', () => {
  const GB = 1_000_000_000
  const base = { minFreeDiskBytes: 3 * GB, clientsReservingRoom: 4 }

  it('reserves the per-client room on the media disk only: a small database disk still opens', () => {
    // 3 GB + 5 GB x 5 = 28 GB on the media disk; 3 GB on the database's
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 52 * GB, otherFreeBytes: [10.4 * GB] }),
    ).toBe(true)
  })

  it('holds when the media disk is under the threshold, even one byte', () => {
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 28 * GB - 1, otherFreeBytes: [50 * GB] }),
    ).toBe(false)
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 28 * GB, otherFreeBytes: [50 * GB] }),
    ).toBe(true)
  })

  it('holds when another disk is under the minimum free, even one byte', () => {
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 52 * GB, otherFreeBytes: [3 * GB - 1] }),
    ).toBe(false)
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 52 * GB, otherFreeBytes: [3 * GB] }),
    ).toBe(true)
  })

  it('holds when a disk cannot be read', () => {
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: null, otherFreeBytes: [50 * GB] }),
    ).toBe(false)
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 52 * GB, otherFreeBytes: [null] }),
    ).toBe(false)
  })

  it('lets the media disk decide alone when there is no other disk', () => {
    expect(signupDiskAllowsOpening({ ...base, mediaFreeBytes: 28 * GB, otherFreeBytes: [] })).toBe(
      true,
    )
    expect(
      signupDiskAllowsOpening({ ...base, mediaFreeBytes: 28 * GB - 1, otherFreeBytes: [] }),
    ).toBe(false)
  })
})
