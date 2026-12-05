import { describe, expect, it } from 'vitest'
import type { SiteActivationDto } from '../../lib/api/dto'
import { funnelBlocks, shareOf } from './activationFigures'

const FUNNEL: SiteActivationDto = {
  period: '30d',
  since: null,
  asOf: '2026-12-05T12:00:00.000Z',
  finishedMinPhotos: 10,
  accounts: { created: 8, withEvent: 3 },
  events: { created: 4, withGuestPhoto: 2, finished: 1, shared: 0 },
}

describe('shareOf', () => {
  it('is a percentage with one decimal', () => {
    expect(shareOf(1, 3)).toBe(33.3)
    expect(shareOf(3, 8)).toBe(37.5)
  })

  it('has no share of nothing', () => {
    expect(shareOf(0, 0)).toBeNull()
  })
})

describe('funnelBlocks', () => {
  it('takes every line as a share of the first line of its own block', () => {
    const { accounts, events } = funnelBlocks(FUNNEL)

    expect(accounts.map((line) => [line.key, line.count, line.share])).toEqual([
      ['accountsCreated', 8, 100],
      ['accountsWithEvent', 3, 37.5],
    ])
    expect(events.map((line) => [line.key, line.count, line.share])).toEqual([
      ['eventsCreated', 4, 100],
      ['eventsWithGuestPhoto', 2, 50],
      ['eventsFinished', 1, 25],
      ['eventsShared', 0, 0],
    ])
  })

  it('has no share anywhere when nothing was created', () => {
    const { accounts, events } = funnelBlocks({
      ...FUNNEL,
      accounts: { created: 0, withEvent: 0 },
      events: { created: 0, withGuestPhoto: 0, finished: 0, shared: 0 },
    })

    expect([...accounts, ...events].map((line) => line.share)).toEqual(Array(6).fill(null))
  })
})
