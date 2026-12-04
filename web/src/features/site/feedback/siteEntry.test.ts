import { describe, expect, it } from 'vitest'
import type { SiteFeedbackDto } from '../../../lib/api/dto'
import { isCopyable, siteEntryOf, siteEntryText } from './siteEntry'

const aFeedback = (overrides: Partial<SiteFeedbackDto> = {}): SiteFeedbackDto => ({
  id: 'f-1',
  createdAt: '2026-12-04T10:00:00.000Z',
  rating: 4,
  text: 'Magique',
  locale: 'de',
  publish: true,
  signatureName: null,
  occasion: 'birthday',
  status: 'new',
  clientName: 'Client',
  eventName: 'Fest',
  photoCount: 12,
  ...overrides,
})

describe('the entry of the site’s testimonials file', () => {
  it('keeps the author’s words, language and signature, and the month only', () => {
    expect(siteEntryOf(aFeedback())).toEqual({
      id: 'f-1',
      lang: 'de',
      rating: 4,
      text: 'Magique',
      name: null,
      occasion: 'birthday',
      month: '2026-12',
    })
  })

  it('leaves out who the client is and which party it was', () => {
    expect(siteEntryText(aFeedback())).not.toMatch(/Client|Fest/)
  })

  it('is offered only for words the author agreed to publish and did not take back', () => {
    expect(isCopyable(aFeedback())).toBe(true)
    expect(isCopyable(aFeedback({ publish: false }))).toBe(false)
    expect(isCopyable(aFeedback({ status: 'withdrawn' }))).toBe(false)
    expect(isCopyable(aFeedback({ text: '  ' }))).toBe(false)
  })
})
