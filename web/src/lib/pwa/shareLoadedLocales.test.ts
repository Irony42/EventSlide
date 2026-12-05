import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SUPPORTED_LOCALES } from '../i18n/locale'
import { evictLocale, loadEveryLocale, registerLocale } from '../i18n/localeTables'
import { fr } from '../i18n/fr'
import { LOCALE_CHUNKS_MESSAGE } from '../offline/names'
import { loadedScriptUrls, shareLoadedLocales } from './shareLoadedLocales'

/**
 * A guest's first visit: the page fetches its language table before the worker controls it, so the
 * worker never saw that request and cannot have kept it. Once the worker controls the page, the page
 * tells it which scripts it loaded and the worker stores the language tables among them.
 */

interface FakeContainer {
  controller: { postMessage: ReturnType<typeof vi.fn> } | null
  listeners: Array<() => void>
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
}

const aContainer = (controlled: boolean): FakeContainer => {
  const container: FakeContainer = {
    controller: controlled ? { postMessage: vi.fn() } : null,
    listeners: [],
    addEventListener: (_type, listener) => container.listeners.push(listener),
    removeEventListener: (_type, listener) => {
      container.listeners = container.listeners.filter((l) => l !== listener)
    },
  }
  return container
}

const asContainer = (c: FakeContainer): ServiceWorkerContainer =>
  c as unknown as ServiceWorkerContainer

beforeEach(() => {
  // The test setup loads every table; a French page has none of the lazy ones.
  for (const locale of SUPPORTED_LOCALES) evictLocale(locale)
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    { name: `${window.location.origin}/assets/index-a1.js` },
    { name: `${window.location.origin}/assets/it-h1.js` },
    { name: 'https://elsewhere.example/x.js' },
    { name: `${window.location.origin}/assets/index-a1.css` },
  ] as unknown as PerformanceEntryList)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await loadEveryLocale()
})

describe('loadedScriptUrls', () => {
  it('lists the same-origin scripts this page loaded, as paths', () => {
    expect(loadedScriptUrls()).toEqual(['/assets/index-a1.js', '/assets/it-h1.js'])
  })
})

describe('shareLoadedLocales', () => {
  it('posts the loaded scripts to a worker that already controls the page', () => {
    registerLocale('it', fr)
    const container = aContainer(true)

    shareLoadedLocales(asContainer(container))

    expect(container.controller?.postMessage).toHaveBeenCalledWith({
      type: LOCALE_CHUNKS_MESSAGE,
      urls: ['/assets/index-a1.js', '/assets/it-h1.js'],
    })
  })

  it('waits for the worker to take control on a first visit, then posts once', () => {
    registerLocale('it', fr)
    const container = aContainer(false)

    shareLoadedLocales(asContainer(container))
    expect(container.listeners).toHaveLength(1)

    container.controller = { postMessage: vi.fn() }
    container.listeners[0]?.()

    expect(container.controller.postMessage).toHaveBeenCalledTimes(1)
    expect(container.listeners).toHaveLength(0)
  })

  it('sends nothing when the page is in French (no lazy table was loaded)', () => {
    const container = aContainer(true)

    shareLoadedLocales(asContainer(container))

    expect(container.controller?.postMessage).not.toHaveBeenCalled()
    expect(container.listeners).toHaveLength(0)
  })

  it('does nothing in a browser with no service workers', () => {
    registerLocale('it', fr)

    expect(() => shareLoadedLocales(undefined)).not.toThrow()
  })
})

describe('shareLoadedLocales, called twice', () => {
  it('posts once: registration and start-up both call it', () => {
    registerLocale('it', fr)
    const container = aContainer(true)

    shareLoadedLocales(asContainer(container))
    shareLoadedLocales(asContainer(container))

    expect(container.controller?.postMessage).toHaveBeenCalledTimes(1)
  })
})
