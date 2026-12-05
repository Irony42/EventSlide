import { DEFAULT_LOCALE, type Locale } from './locale'
import { LOCALE_WAIT_MS, loadLocale } from './localeTables'
import { detectLocale } from './localePreference'

/**
 * The language to start in, **with its table already in memory.**
 *
 * `main.tsx` awaits this before the first render, which is what lets `LocaleProvider` stay
 * synchronous and the first paint be in the reader's language: the alternative is a French
 * join screen repainted in German once a chunk arrives, the flash `LocaleProvider.test.tsx`
 * pins against. French costs nothing (it is in the entry chunk); any other language costs one
 * round trip for its chunk, taken before the first paint instead of after it.
 *
 * If the chunk cannot be fetched, or has not arrived after `LOCALE_WAIT_MS` (no connection, and the service worker has no copy), the
 * app starts in French rather than not at all: readable beats blank, and the picker still
 * offers the language, which is tried again when it is chosen.
 */
export const startLocale = async (detect: () => Locale = detectLocale): Promise<Locale> => {
  const wanted = detect()
  let timer: ReturnType<typeof setTimeout> | undefined
  const stalled = new Promise<Locale>((resolve) => {
    timer = setTimeout(() => resolve(DEFAULT_LOCALE), LOCALE_WAIT_MS)
  })
  try {
    return await Promise.race([loadLocale(wanted).then(() => wanted), stalled])
  } catch {
    return DEFAULT_LOCALE
  } finally {
    clearTimeout(timer)
  }
}
