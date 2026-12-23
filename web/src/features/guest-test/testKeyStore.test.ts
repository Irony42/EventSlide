import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TEST_KEY_TTL_MS,
  expireTestKey,
  markTestSent,
  readTestLink,
  saveTestKey,
} from './testKeyStore'

/**
 * The rehearsal's key in the tab (spec 54, 1.3): it survives a reload, and nothing else. It is a
 * secret, so it goes as soon as it has served or can serve no more.
 */
const NOW = Date.parse('2026-12-02T17:00:00.000Z')
const everything = (): string =>
  Object.keys(window.sessionStorage)
    .map((name) => window.sessionStorage.getItem(name))
    .join()

beforeEach(() => window.sessionStorage.clear())

describe('the key of a rehearsal, kept for a reload', () => {
  it('knows nothing of a test it was never given', () => {
    expect(readTestLink('camille', NOW)).toEqual({ status: 'none' })
  })

  it('gives the key back to the same event, until twenty minutes have passed', () => {
    saveTestKey('camille', 'the-key', NOW)

    expect(readTestLink('camille', NOW + TEST_KEY_TTL_MS - 1)).toEqual({
      status: 'key',
      key: 'the-key',
      until: NOW + TEST_KEY_TTL_MS,
    })
    expect(readTestLink('camille', NOW + TEST_KEY_TTL_MS)).toEqual({ status: 'expired' })
    expect(readTestLink('other', NOW)).toEqual({ status: 'none' })
  })

  it.each([
    [
      'the photograph is sent',
      () => markTestSent('camille', NOW + 1),
      { status: 'sent', until: NOW + 1 },
    ],
    ['it has expired', () => expireTestKey('camille'), { status: 'expired' }],
  ] as const)('forgets the key once %s, and remembers only that', (_when, act, left) => {
    saveTestKey('camille', 'the-secret-key', NOW)

    act()

    expect(readTestLink('camille', NOW)).toEqual(left)
    expect(everything()).not.toContain('the-secret-key')
  })

  it('forgets that the photograph was sent once the test’s time is over', () => {
    markTestSent('camille', NOW)

    expect(readTestLink('camille', NOW)).toEqual({ status: 'none' })
  })

  it('keeps the key in the tab only, never for the next one', () => {
    saveTestKey('camille', 'the-key', NOW)

    expect(window.localStorage.length).toBe(0)
  })

  it('reads what it cannot understand as nothing', () => {
    window.sessionStorage.setItem('eventslide.guestTest.camille', '{"status":"key"}')

    expect(readTestLink('camille', NOW)).toEqual({ status: 'none' })
  })

  it('goes on without storage, where a browser refuses it', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    expect(() => saveTestKey('camille', 'the-key', NOW)).not.toThrow()
    expect(readTestLink('camille', NOW)).toEqual({ status: 'none' })
    spy.mockRestore()
  })
})
