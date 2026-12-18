import { describe, expect, it } from 'vitest'
import { CLIENT_LOCALES } from '../clients/clientLocale'
import { pathsOfKind, shapeViolations } from './overviewShape'
import {
  GUEST_LOCALE_METRICS,
  RHYTHM_MAX_POINTS,
  RHYTHM_SLOT_MS,
  SITE_CLIENT_STATS_SHAPE,
  guestLocaleCounts,
  guestLocaleMetric,
  rhythmWindow,
} from './clientStats'

const slot = (index: number, count: number) => ({ start: new Date(index * RHYTHM_SLOT_MS), count })

describe('rhythmWindow', () => {
  it('is empty for an evening with no send', () => {
    expect(rhythmWindow([])).toEqual({ start: null, counts: [] })
  })

  it('fills the quiet slots between two busy ones with zeros', () => {
    const rhythm = rhythmWindow([slot(1000, 3), slot(1003, 5)])

    expect(rhythm.counts).toEqual([3, 0, 0, 5])
    expect(rhythm.start).toEqual(new Date(1000 * RHYTHM_SLOT_MS))
  })

  it('does not depend on the order the slots arrive in', () => {
    expect(rhythmWindow([slot(1003, 5), slot(1000, 3)]).counts).toEqual([3, 0, 0, 5])
  })

  it('adds two entries that fall in the same slot', () => {
    expect(rhythmWindow([slot(7, 2), slot(7, 4)]).counts).toEqual([6])
  })

  it('keeps a whole evening of exactly the maximum', () => {
    const rhythm = rhythmWindow([slot(0, 1), slot(RHYTHM_MAX_POINTS - 1, 1)])

    expect(rhythm.counts).toHaveLength(RHYTHM_MAX_POINTS)
  })

  it('cuts a long evening to the window centred on its busiest slot', () => {
    const rhythm = rhythmWindow([
      slot(0, 1),
      slot(200 - RHYTHM_MAX_POINTS / 2, 1),
      slot(200, 9),
      slot(200 + RHYTHM_MAX_POINTS / 2 - 1, 1),
      slot(400, 2),
    ])

    expect(rhythm.counts).toHaveLength(RHYTHM_MAX_POINTS)
    expect(rhythm.counts).toContain(9)
    expect(rhythm.start).toEqual(new Date((200 - RHYTHM_MAX_POINTS / 2) * RHYTHM_SLOT_MS))
  })

  it('trims the window to its first and last busy slot when a stray one is far away', () => {
    const rhythm = rhythmWindow([slot(100, 2), slot(103, 9), slot(104, 1), slot(900, 1)])

    expect(rhythm.counts).toEqual([2, 0, 0, 9, 1])
    expect(rhythm.start).toEqual(new Date(100 * RHYTHM_SLOT_MS))
  })

  it('trims the empty slots before the peak as well', () => {
    const rhythm = rhythmWindow([slot(0, 1), slot(500, 9), slot(502, 4)])

    expect(rhythm.counts).toEqual([9, 0, 4])
    expect(rhythm.start).toEqual(new Date(500 * RHYTHM_SLOT_MS))
  })

  it('clamps the window to the start of the evening when the peak is early', () => {
    const rhythm = rhythmWindow([slot(0, 9), slot(300, 1)])

    expect(rhythm.start).toEqual(new Date(0))
    expect(rhythm.counts[0]).toBe(9)
  })

  it('clamps the window to the end of the evening when the peak is late', () => {
    const rhythm = rhythmWindow([slot(0, 1), slot(300 - RHYTHM_MAX_POINTS + 1, 1), slot(300, 9)])

    expect(rhythm.counts).toHaveLength(RHYTHM_MAX_POINTS)
    expect(rhythm.counts[RHYTHM_MAX_POINTS - 1]).toBe(9)
  })

  it('takes the first of two equal peaks', () => {
    const rhythm = rhythmWindow([slot(0, 5), slot(300, 5)])

    expect(rhythm.start).toEqual(new Date(0))
    expect(rhythm.counts).toEqual([5])
  })
})

describe('guest languages', () => {
  it('names one metric per language', () => {
    expect(guestLocaleMetric('fr')).toBe('guestLocale:fr')
    expect(GUEST_LOCALE_METRICS).toEqual(CLIENT_LOCALES.map((l) => `guestLocale:${l}`))
  })

  it('is null while nothing is counted, which is not zero guests', () => {
    expect(guestLocaleCounts(new Map())).toBeNull()
  })

  it('gives every language a figure once any is counted', () => {
    const counts = guestLocaleCounts(new Map([['guestLocale:fr', 4]]))

    expect(counts).toEqual({ fr: 4, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 })
  })
})

describe('SITE_CLIENT_STATS_SHAPE', () => {
  it('carries no free text field', () => {
    expect(pathsOfKind(SITE_CLIENT_STATS_SHAPE, 'label')).toEqual([])
  })

  it('accepts a full answer and refuses a stray key', () => {
    const answer = {
      totals: {
        photos: 1,
        hostPhotos: 0,
        clips: 0,
        hostClips: 0,
        clipDurationMs: 0,
        guests: 1,
        telegramGuests: 0,
        senders: 1,
        reactions: 0,
        guestLocales: null,
      },
      events: [
        {
          eventId: 'e1',
          clips: 0,
          guests: 1,
          senders: 1,
          reactions: 0,
          peakPerMinute: 1,
          invitationLanguage: null,
          rhythmStart: new Date(0),
          rhythm: [1],
        },
      ],
    }

    expect(shapeViolations(SITE_CLIENT_STATS_SHAPE, answer)).toEqual([])
    expect(
      shapeViolations(SITE_CLIENT_STATS_SHAPE, { ...answer, caption: 'x' }).map((v) => v.problem),
    ).toEqual(['unexpectedKey'])
  })
})
