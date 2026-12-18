import { describe, expect, it } from 'vitest'
import { asClientId, asEventId } from '../../../domain/shared/ids'
import type { SiteClientStats } from '../../../domain/site/clientStats'
import type { SitePageRequest } from '../../ports/siteOverview'
import { makeGetSiteClientStats } from './getSiteClientStats'
import { DEFAULT_SITE_PAGE_SIZE, MAX_SITE_PAGE_SIZE } from './sitePageLimit'

const STATS: SiteClientStats = {
  totals: {
    photos: 0,
    hostPhotos: 0,
    clips: 0,
    hostClips: 0,
    clipDurationMs: 0,
    guests: 0,
    telegramGuests: 0,
    senders: 0,
    reactions: 0,
    guestLocales: null,
  },
  events: [],
}

const CLIENT = asClientId('client-a')

const setup = (answer: SiteClientStats | null) => {
  const pages: SitePageRequest<ReturnType<typeof asEventId>>[] = []
  const getStats = makeGetSiteClientStats({
    stats: {
      read: async (_client, page) => {
        pages.push(page)
        return answer
      },
    },
  })
  return { getStats, pages }
}

describe('getSiteClientStats', () => {
  it('answers what the reader says, with the default page size', async () => {
    const { getStats, pages } = setup(STATS)

    const result = await getStats({ clientId: CLIENT })

    expect(result.ok && result.value).toEqual(STATS)
    expect(pages).toEqual([{ limit: DEFAULT_SITE_PAGE_SIZE }])
  })

  it('hands the cursor and the limit on, as /events does', async () => {
    const { getStats, pages } = setup(STATS)

    await getStats({ clientId: CLIENT, after: asEventId('e-1'), limit: 7 })

    expect(pages).toEqual([{ after: 'e-1', limit: 7 }])
  })

  it('is client.notFound for a client that is not there', async () => {
    const { getStats } = setup(null)

    const result = await getStats({ clientId: CLIENT })

    expect(!result.ok && result.error.code).toBe('client.notFound')
    expect(!result.ok && result.error.kind).toBe('notFound')
  })

  it('refuses a page size over the maximum before reading anything', async () => {
    const { getStats, pages } = setup(STATS)

    const result = await getStats({ clientId: CLIENT, limit: MAX_SITE_PAGE_SIZE + 1 })

    expect(!result.ok && result.error.code).toBe('site.pageLimitInvalid')
    expect(pages).toEqual([])
  })
})
