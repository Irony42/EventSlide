import { withFrenchFallback } from './frenchFallback'
import { fr } from './fr'
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from './locale'
import type { UiText } from './translations'

/**
 * Which languages' tables are in memory, and how the others arrive.
 *
 * **Only French is in the guest's first chunk.** Each table is ~200 kB of source and
 * 58 to 65 kB gzipped; six of them were 371 kB of the 601 kB the guest downloaded before
 * anything rendered. Every other language is its own chunk, fetched by `loadLocale`.
 * French stays eager because it is the fallback — `frenchFallback.ts` lays it under every
 * other table, so it has to be there whatever else is — and because the guests who read it
 * should not pay a second round trip for nothing.
 *
 * **Who makes sure a table is here before it is read** (`translationsFor` is synchronous,
 * and a missing table answers French rather than throwing):
 *
 * - the guest's and host's own language: `startLocale.ts` loads it before `main.tsx`
 *   renders, so the first paint is already in it — no flash of French on a German phone;
 * - a runtime switch (`LocaleProvider.setLocale`): the old language stays up until the new
 *   table has arrived, then the state changes in one step;
 * - a surface in another language (`LocaleOverride`, the wall's `DeferredLocale`): they
 *   wait for the table, see `useLocaleStatus.ts`;
 * - the host console's invitation page, which writes a card in *the invitation's* language from
 *   plain functions: it waits for `useEveryLocale` before it renders them.
 * - the host console's Table screen, which writes a few words of the paper itself (the table's label,
 *   the examples): it reads the print language's table and renders again when `useLocaleStatus` says so.
 *
 * **Offline.** The service worker precaches the static graph and **none** of these chunks: a guest reads
 * one language, and six tables are ~370 kB gzipped. It keeps the one the page actually loads, the first
 * time it is loaded online (`respondFromLocaleCache` in `web/src/lib/pwa/precachePlan.ts`, cache-first
 * because the file name is hashed). A language never loaded on this device is not there offline:
 * `startLocale` then starts in French and `setLocale` keeps the current language.
 */

/** The languages that are not in the first chunk. */
export type LazyLocale = Exclude<Locale, typeof DEFAULT_LOCALE>

/**
 * One loader per lazy language. Written out rather than a template string, so the bundler
 * sees each specifier and gives every table its own chunk.
 *
 * Mutable on purpose, for tests only: `localeTables.test.ts` swaps an entry for a promise it
 * controls, to hold a table "on the network" and observe what the app shows meanwhile.
 */
export const localeLoaders: Record<LazyLocale, () => Promise<UiText>> = {
  de: async () => withFrenchFallback((await import('./de')).de),
  en: async () => withFrenchFallback((await import('./en')).en),
  es: async () => withFrenchFallback((await import('./es')).es),
  it: async () => withFrenchFallback((await import('./it')).it),
  nl: async () => withFrenchFallback((await import('./nl')).nl),
  pt: async () => withFrenchFallback((await import('./pt')).pt),
}

const tables = new Map<Locale, UiText>([[DEFAULT_LOCALE, fr]])
const inflight = new Map<Locale, Promise<UiText>>()

export const isLocaleLoaded = (locale: Locale): boolean => tables.has(locale)

/**
 * The table for a language that is in memory; **French for one that is not.** French and
 * not a throw, because a sentence in the wrong language is a bug a person can read past and
 * a render that throws is a white screen on a projector. The callers above exist so that
 * this never happens; `localeTables.test.ts` and the provider tests are what notice if one
 * of them stops.
 */
export const translationsFor = (locale: Locale): UiText => tables.get(locale) ?? fr

/** Puts a table in memory, French laid under it already. A table already there stays. */
export const registerLocale = (locale: Locale, table: UiText): UiText => {
  const present = tables.get(locale)
  if (present !== undefined) return present
  tables.set(locale, table)
  return table
}

/**
 * Brings a language's table into memory, once: concurrent callers share one request, and a
 * failed request is forgotten so the next call tries again (a guest on venue Wi-Fi retries
 * by picking the language again).
 */
export const loadLocale = (locale: Locale): Promise<UiText> => {
  const present = tables.get(locale)
  if (present !== undefined) return Promise.resolve(present)
  const pending = inflight.get(locale)
  if (pending !== undefined) return pending
  // `fr` is always present, so what reaches the loaders is a lazy language.
  const load = localeLoaders[locale as LazyLocale]
  const request = load().then(
    (table) => {
      inflight.delete(locale)
      return registerLocale(locale, table)
    },
    (cause: unknown) => {
      inflight.delete(locale)
      throw cause
    },
  )
  inflight.set(locale, request)
  return request
}

/**
 * How long a surface waits for a table before it shows French instead. A request that fails is
 * answered at once; one that **stalls** (venue Wi-Fi that is up but dead) is not, and a guest or a
 * projector must not sit on a blank page for it. The request carries on and the table is kept if
 * it lands.
 */
export const LOCALE_WAIT_MS = 4000

/** Test seam: forgets a language, so the next read has to load it again. French stays. */
export const evictLocale = (locale: Locale): void => {
  if (locale !== DEFAULT_LOCALE) tables.delete(locale)
  inflight.delete(locale)
}

/** Every language the app has. */
const EVERY_LOCALE = SUPPORTED_LOCALES

export const everyLocaleLoaded = (): boolean => EVERY_LOCALE.every(isLocaleLoaded)

/** Loads every table, for the host's invitation tools (see {@link useEveryLocale}). */
export const loadEveryLocale = async (): Promise<void> => {
  await Promise.all(EVERY_LOCALE.map(loadLocale))
}
