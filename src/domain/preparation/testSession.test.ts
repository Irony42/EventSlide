import { describe, expect, it } from 'vitest'
import {
  TEST_SESSION_MS,
  isTestSessionOpen,
  testSessionExpiry,
  testState,
  type TestFacts,
} from './testSession'

const NOW = new Date('2026-12-02T18:00:00.000Z')
const OPEN = { expiresAt: new Date(NOW.getTime() + 60_000) }
const SENT = new Date('2026-12-02T17:55:00.000Z')

const facts = (overrides: Partial<TestFacts> = {}): TestFacts => ({
  session: OPEN,
  now: NOW,
  photo: null,
  wallServedAt: null,
  ...overrides,
})

describe('the rehearsal clock', () => {
  it('lasts twenty minutes', () => {
    expect(TEST_SESSION_MS).toBe(20 * 60 * 1000)
    expect(testSessionExpiry(NOW).getTime() - NOW.getTime()).toBe(1_200_000)
  })

  it('is open until its expiry and closed at the very instant of it', () => {
    expect(isTestSessionOpen({ expiresAt: new Date(NOW.getTime() + 1) }, NOW)).toBe(true)
    expect(isTestSessionOpen({ expiresAt: NOW }, NOW)).toBe(false)
    expect(isTestSessionOpen({ expiresAt: new Date(NOW.getTime() - 1) }, NOW)).toBe(false)
  })

  it('is closed when there is no session', () => {
    expect(isTestSessionOpen(null, NOW)).toBe(false)
  })
})

describe('testState', () => {
  it('is none with no session and none once it has expired', () => {
    expect(testState(facts({ session: null }))).toBe('none')
    expect(testState(facts({ session: { expiresAt: NOW } }))).toBe('none')
  })

  it('is none even if a photograph is still there: the sweep has not run yet', () => {
    const photo = { status: 'published', createdAt: SENT } as const
    expect(testState(facts({ session: { expiresAt: NOW }, photo }))).toBe('none')
  })

  it('waits for a photograph while the session is open', () => {
    expect(testState(facts())).toBe('waiting')
  })

  it('is pending when the photograph awaits a decision', () => {
    expect(testState(facts({ photo: { status: 'pending', createdAt: SENT } }))).toBe('pending')
  })

  it('is published once it may be shown, and not yet on the wall', () => {
    expect(testState(facts({ photo: { status: 'published', createdAt: SENT } }))).toBe('published')
  })

  it.each(['rejected', 'hidden'] as const)('is rejected when the photograph is %s', (status) => {
    expect(testState(facts({ photo: { status, createdAt: SENT } }))).toBe('rejected')
  })

  it('is on the wall once the wall served this photograph, at or after its own date', () => {
    const photo = { status: 'published', createdAt: SENT } as const
    expect(testState(facts({ photo, wallServedAt: SENT }))).toBe('onWall')
    expect(testState(facts({ photo, wallServedAt: new Date(SENT.getTime() + 1) }))).toBe('onWall')
  })

  it('does not take an earlier rehearsal’s wall date for this photograph', () => {
    const photo = { status: 'published', createdAt: SENT } as const
    expect(testState(facts({ photo, wallServedAt: new Date(SENT.getTime() - 1) }))).toBe(
      'published',
    )
  })

  it('is not on the wall for a photograph that is not published, whatever the date', () => {
    expect(
      testState(facts({ photo: { status: 'pending', createdAt: SENT }, wallServedAt: NOW })),
    ).toBe('pending')
  })
})
