import { describe, expect, it } from 'vitest'
import { receivedAt } from './receivedAt'

describe('receivedAt', () => {
  it('writes the first of the month as « 1er » in French, and only there', () => {
    const iso = new Date(2026, 11, 1, 18, 4).toISOString()

    expect(receivedAt(iso, 'fr')).toMatch(/^1er déc./u)
    expect(receivedAt(iso, 'en')).toMatch(/^Dec 1/u)
  })

  it('leaves the other days as they are', () => {
    expect(receivedAt(new Date(2026, 10, 22, 18, 4).toISOString(), 'fr')).toMatch(/^22 nov./u)
    expect(receivedAt(new Date(2026, 10, 11, 18, 4).toISOString(), 'fr')).toMatch(/^11 nov./u)
  })
})
