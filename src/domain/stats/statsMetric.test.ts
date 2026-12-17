import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import {
  GUEST_LOCALES,
  GUEST_LOCALE_METRICS,
  STATS_METRICS,
  guestLocaleMetric,
  isGuestLocale,
} from './statsMetric'

describe('STATS_METRICS', () => {
  it('names exactly the counters the box knows, each once', () => {
    expect([...STATS_METRICS]).toEqual([
      'galleryViews',
      'galleryArchiveDownloads',
      'guestSaves',
      'guestLocale:fr',
      'guestLocale:en',
      'guestLocale:de',
      'guestLocale:es',
      'guestLocale:it',
      'guestLocale:nl',
      'guestLocale:pt',
      'uploadBusy',
      'uploadTooLarge',
      'uploadQuotaReached',
    ])
    expect(new Set(STATS_METRICS).size).toBe(STATS_METRICS.length)
  })

  it('fits the 40 characters the table allows a metric', () => {
    for (const metric of STATS_METRICS) expect(metric.length).toBeLessThanOrEqual(40)
  })
})

describe('guest locales', () => {
  it('are the seven languages of the guest picker, in the statistics order', () => {
    expect([...GUEST_LOCALES].sort()).toEqual([...EVENT_LANGUAGES].sort())
    expect(GUEST_LOCALES).toHaveLength(7)
  })

  it('has one metric per language', () => {
    expect(GUEST_LOCALE_METRICS).toEqual(GUEST_LOCALES.map(guestLocaleMetric))
    expect(guestLocaleMetric('pt')).toBe('guestLocale:pt')
  })

  it('recognises a language and nothing else', () => {
    expect(isGuestLocale('de')).toBe(true)
    expect(isGuestLocale('xx')).toBe(false)
    expect(isGuestLocale(undefined)).toBe(false)
    expect(isGuestLocale('guestLocale:fr')).toBe(false)
  })
})
