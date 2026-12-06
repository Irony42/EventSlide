import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '../i18n/locale'
import { isLocaleLoaded } from '../i18n/localeTables'
import { LOCALE_CHUNKS_MESSAGE } from '../offline/names'

/**
 * Hands the worker the language table(s) this page loaded before the worker controlled it.
 *
 * The worker keeps a table when the page requests it through the worker (`respondFromLocaleCache`).
 * On a guest's first visit that never happens: the page fetches its table before the worker is
 * installed and in control, so the worker did not see the request, and nothing asks for the table
 * again until the offline reload, where the cache misses and the page starts in French. So once the
 * worker controls the page, the page lists the scripts it loaded and the worker fetches and stores
 * those that are language tables (its own list decides; see `storeLocaleChunks`). Only the tables
 * this page actually loaded are named, so this does not bring back the six-table download.
 *
 * Called after the registration and again once the page's table is in memory (the first can come
 * before the second); the second call is a no-op if the first already found a table.
 *
 * Sends nothing in French (no lazy table is in memory) or with no worker.
 */

/** Same-origin script paths the page has fetched so far (Resource Timing). */
export const loadedScriptUrls = (): string[] => {
  const paths: string[] = []
  for (const entry of performance.getEntriesByType('resource')) {
    let url: URL
    try {
      url = new URL(entry.name)
    } catch {
      continue
    }
    if (url.origin === window.location.origin && url.pathname.endsWith('.js')) {
      paths.push(url.pathname)
    }
  }
  return paths
}

const aLazyTableIsLoaded = (): boolean =>
  SUPPORTED_LOCALES.some((locale) => locale !== DEFAULT_LOCALE && isLocaleLoaded(locale))

/** Containers already handled, so the two call sites (registration and start-up) post once between them. */
const armed = new WeakSet<ServiceWorkerContainer>()

export const shareLoadedLocales = (
  container: ServiceWorkerContainer | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.serviceWorker,
): void => {
  if (container === undefined || armed.has(container) || !aLazyTableIsLoaded()) return
  armed.add(container)
  const post = (): void => {
    container.controller?.postMessage({ type: LOCALE_CHUNKS_MESSAGE, urls: loadedScriptUrls() })
  }
  if (container.controller !== null) {
    post()
    return
  }
  const onControl = (): void => {
    container.removeEventListener('controllerchange', onControl)
    post()
  }
  container.addEventListener('controllerchange', onControl)
}
