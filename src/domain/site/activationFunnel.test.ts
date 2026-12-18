import { describe, expect, it } from 'vitest'
import { MS_PER_DAY } from '../shared/time'
import { ACTIVATION_PERIODS, activationSince } from './activationFunnel'

const NOW = new Date('2026-12-05T12:00:00.000Z')

describe('activationSince', () => {
  it('starts the 7 day period a week before now', () => {
    expect(activationSince('7d', NOW)).toEqual(new Date(NOW.getTime() - 7 * MS_PER_DAY))
  })

  it('starts the 30 day period thirty days before now', () => {
    expect(activationSince('30d', NOW)).toEqual(new Date(NOW.getTime() - 30 * MS_PER_DAY))
  })

  it('starts the 90 day period ninety days before now', () => {
    expect(activationSince('90d', NOW)).toEqual(new Date(NOW.getTime() - 90 * MS_PER_DAY))
  })

  it('has no start for all time', () => {
    expect(activationSince('all', NOW)).toBeNull()
  })

  it('answers every period the wire accepts', () => {
    for (const period of ACTIVATION_PERIODS)
      expect(() => activationSince(period, NOW)).not.toThrow()
  })
})
