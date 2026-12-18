import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import {
  GUEST_LOCALES,
  GUEST_LOCALE_METRICS,
  STATS_METRICS,
  guestLocaleMetric,
  isGuestLocale,
  isQuotaRefusal,
  refusalMetricOfCode,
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

describe('refusals', () => {
  it('names the quota refusals of the event and of its client, and no other', () => {
    expect(isQuotaRefusal('event.quotaExceeded')).toBe(true)
    expect(isQuotaRefusal('client.storageFull')).toBe(true)
    expect(isQuotaRefusal('event.photoLimitReached')).toBe(false)
    expect(isQuotaRefusal('photo.pixelBudgetExceeded')).toBe(false)
  })

  it('maps a busy answer and a too-large one to their counters, and nothing else', () => {
    expect(refusalMetricOfCode('upload.busy')).toBe('uploadBusy')
    expect(refusalMetricOfCode('clip.queueFull')).toBe('uploadBusy')
    expect(refusalMetricOfCode('upload.tooLarge')).toBe('uploadTooLarge')
    expect(refusalMetricOfCode('event.quotaExceeded')).toBeNull()
    expect(refusalMetricOfCode('upload.timedOut')).toBeNull()
  })
})
