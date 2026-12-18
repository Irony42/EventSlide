import { describe, expect, it } from 'vitest'
import {
  average,
  clipLength,
  localeShares,
  reactionsPerPhoto,
  rhythmPeak,
  senderShare,
  sendsPerSender,
  sharePercent,
  statsByEvent,
  type ClientTotals,
} from './clientStatsFigures'

const totals = (overrides: Partial<ClientTotals> = {}): ClientTotals => ({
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
  ...overrides,
})

describe('the client figures', () => {
  it('is a dash (null) and never NaN when there is nothing to divide by', () => {
    expect(sharePercent(3, 0)).toBeNull()
    expect(average(3, 0)).toBeNull()
    expect(senderShare(totals())).toBeNull()
    expect(sendsPerSender(totals())).toBeNull()
    expect(reactionsPerPhoto(totals())).toBeNull()
  })

  it('never prints a share of senders above 100 %, whatever the counts say', () => {
    expect(senderShare(totals({ guests: 10, senders: 14 }))).toBe(100)
  })

  it('rounds the share of guests who send', () => {
    expect(senderShare(totals({ guests: 186, senders: 130 }))).toBe(70)
  })

  it('counts a sender’s photographs and clips, not the host’s', () => {
    expect(
      sendsPerSender(totals({ photos: 110, hostPhotos: 10, clips: 25, hostClips: 5, senders: 40 })),
    ).toBe(3)
  })

  it('counts reactions per photograph and clip', () => {
    expect(reactionsPerPhoto(totals({ photos: 80, clips: 20, reactions: 150 }))).toBe(1.5)
  })

  it('tells a clip length in minutes from a minute up and in seconds under it', () => {
    expect(clipLength(59_000)).toEqual({ unit: 'seconds', value: 59 })
    expect(clipLength(60_000)).toEqual({ unit: 'minutes', value: 1 })
    expect(clipLength(12 * 60_000 + 20_000)).toEqual({ unit: 'minutes', value: 12 })
  })

  it('ranks the languages by share and leaves out the unused ones, or null when not counted', () => {
    expect(localeShares(null)).toBeNull()
    expect(localeShares({ fr: 16, en: 84, de: 0, es: 0, it: 0, nl: 0, pt: 0 })).toEqual([
      { locale: 'en', percent: 84 },
      { locale: 'fr', percent: 16 },
    ])
    expect(localeShares({ fr: 0, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 })).toEqual([])
  })

  it('finds an event’s figures by id, none when the figures were not read', () => {
    expect(statsByEvent(null).size).toBe(0)
    const row = {
      eventId: 'e1',
      clips: 0,
      guests: 0,
      senders: 0,
      reactions: 0,
      peakPerMinute: 0,
      invitationLanguage: null,
      rhythmStart: null,
      rhythm: [],
    }
    expect(statsByEvent({ totals: totals(), events: [row] }).get('e1')).toBe(row)
  })

  it('reads the peak of a rhythm, 0 for none', () => {
    expect(rhythmPeak([])).toBe(0)
    expect(rhythmPeak([2, 9, 4])).toBe(9)
  })
})
