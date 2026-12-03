import { describe, expect, it } from 'vitest'
import { offersFeedLink } from './feedLink'

describe('offersFeedLink', () => {
  it('is always offered while the evening takes photos', () => {
    expect(offersFeedLink(true, [])).toBe(true)
  })

  it('is not offered on a closed evening to a guest with nothing on the feed', () => {
    expect(offersFeedLink(false, [])).toBe(false)
    expect(offersFeedLink(false, [{ status: 'pending' }, { status: 'rejected' }])).toBe(false)
  })

  it('is offered on a closed evening to a guest whose photograph is on the feed', () => {
    expect(offersFeedLink(false, [{ status: 'rejected' }, { status: 'published' }])).toBe(true)
  })
})
