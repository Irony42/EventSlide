import { useCallback, useMemo, useRef, useState } from 'react'
import { announceLocaleContext } from './deferredLocale'
import { DEFAULT_LOCALE, type Locale } from './locale'
import { localeContext, type LocaleState } from './localeContext'
import { detectLocale, storeLocale } from './localePreference'
import { LOCALE_WAIT_MS, isLocaleLoaded, loadLocale, translationsFor } from './localeTables'
import { useLocaleStatus } from './useLocaleStatus'
import type { ReactNode } from 'react'

export interface LocaleProviderProps {
  /**
   * Starts in this language instead of detecting one.
   *
   * For tests, which must not depend on the machine's browser settings, and for `main.tsx`,
   * which passes what `startLocale` detected **and loaded**. Left out, the provider detects, and
   * renders nothing until that language's table is in memory. It is the *initial* value and
   * not a controlled prop — the picker still works underneath it, which is what lets a
   * component test drive a language change.
   */
  readonly initialLocale?: Locale
  readonly children: ReactNode
}

/**
 * The reader's language — a guest **and** a host — detected once and then owned by them.
 * One preference, one storage key, one picker.
 *
 * **An attribute on the *account* was rejected**, and the moderator on a borrowed phone
 * decides it: a language following the account would be written onto somebody else's
 * device and left there, while an owner lending their laptop for an hour would have to
 * sign out to change it. A language is a property of the reading, which is
 * `localePreference.ts`'s argument for `localStorage`.
 *
 * Detection runs in the `useState` initialiser rather than in an effect: an effect would
 * paint the join screen in French and repaint it in German, a visible flash of the wrong
 * language on a slow phone. `LocaleProvider.test.tsx` pins that.
 *
 * `<html lang>` is **not** set here — it belongs to `AppShell`, the innermost component
 * every screen renders through and so the only one that knows the language on screen.
 */
export function LocaleProvider({ initialLocale, children }: LocaleProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale ?? detectLocale())

  // The latest language asked for, so a slow table that arrives after a later choice is dropped.
  const asked = useRef(locale)

  /**
   * Changes the language **when its table is here**: the screen stays in the current language
   * until then and changes in one step, never through French. A table that cannot be fetched
   * leaves the language as it was and the choice unstored, so the picker can be used again.
   */
  const setLocale = useCallback((next: Locale) => {
    asked.current = next
    const apply = () => {
      if (asked.current !== next) return
      setLocaleState(next)
      storeLocale(next)
    }
    if (isLocaleLoaded(next)) apply()
    else loadLocale(next).then(apply, () => {})
  }, [])

  // The first render's own table is in memory (`startLocale.ts`); this only holds for a caller
  // that starts in a language nobody loaded, which renders nothing rather than French.
  const status = useLocaleStatus(locale)

  const value = useMemo<LocaleState>(
    // `status` is a dependency because the table is read from memory: when a request lands the
    // language has not changed but the table has.
    () => ({ locale, text: translationsFor(locale), setLocale }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, setLocale, status],
  )

  return (
    <localeContext.Provider value={value}>
      {status === 'loading' ? null : children}
    </localeContext.Provider>
  )
}

export interface LocaleOverrideProps {
  /** The language everything under this point renders in, whatever the reader chose. */
  readonly locale: Locale
  readonly children: ReactNode
}

/**
 * One surface, in a language nobody at that surface chose. What `FrenchSurface` became:
 * it used to answer "which half of the app is translated" and now answers "which surface
 * has a language of its own". There is exactly one, the projected wall.
 *
 * **The guard it inherits is the one worth keeping.** `Dialog`, `Field`, `Progress`,
 * `Toast` and the other shared primitives read the active table, so without a boundary at
 * the top of the surface a wall set to Italian renders a French "Fermer" inside its own
 * panel, taken from whatever the person who launched the projector had stored. Half a
 * screen in each language looks like a rendering bug rather than a setting, and is
 * invisible to every test run on a French machine.
 *
 * `setLocale` is a no-op rather than absent, so a shared control that happens to render
 * here does nothing instead of throwing on a projector.
 */
export function LocaleOverride({ locale, children }: LocaleOverrideProps) {
  const status = useLocaleStatus(locale)
  const value = useMemo<LocaleState>(
    // `status` is a dependency because the table is read from memory: when the request lands the
    // language has not changed but the table has.
    () => ({ locale, text: translationsFor(locale), setLocale: () => {} }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, status],
  )

  return (
    <localeContext.Provider value={value}>
      {status === 'loading' ? null : children}
    </localeContext.Provider>
  )
}

export interface DeferredLocaleProps {
  /**
   * The language until the surface has announced its own. The wall leaves it out (the default,
   * never the projector machine's); the invitation's page passes the **reader's**, because the one
   * answer it can give with no language of its own ("not available") is for them.
   */
  readonly fallback?: Locale
  readonly children: ReactNode
}

/**
 * A {@link LocaleOverride} whose language is not known until the surface underneath says
 * so. The projected wall, and nothing else — `deferredLocale.ts` has the argument.
 *
 * **Until the response lands, the default.** Not the browser's, which on a projector is
 * the laptop that was plugged in and is the answer this mechanism exists to avoid; and
 * not a guess, because before the response there is no event to have a language. Only a
 * visually-hidden spinner label renders in that window, so the room never watches the
 * wall change language.
 */
export function DeferredLocale({ fallback = DEFAULT_LOCALE, children }: DeferredLocaleProps) {
  const [announced, setAnnounced] = useState<Locale | null>(null)
  const [waiting, setWaiting] = useState(false)
  const latest = useRef<Locale | null>(null)

  /**
   * Takes the announced language **once its table is here**; until then the surface stays in the
   * fallback and is hidden (below), so the room never reads French on a wall set to Italian.
   * A table that cannot be fetched, or has not arrived after `LOCALE_WAIT_MS`, leaves the
   * wall in the fallback: the wrong language, but a wall.
   */
  const announce = useCallback((next: Locale | null) => {
    latest.current = next
    if (next === null || isLocaleLoaded(next)) {
      setWaiting(false)
      setAnnounced(next)
      return
    }
    setWaiting(true)
    const apply = () => {
      if (latest.current !== next) return
      setAnnounced(next)
      setWaiting(false)
    }
    // A failed or stalled request shows the wall in the fallback; a table that lands later is still taken.
    const giveUp = () => {
      if (latest.current === next) setWaiting(false)
    }
    window.setTimeout(giveUp, LOCALE_WAIT_MS)
    loadLocale(next).then(apply, giveUp)
  }, [])

  return (
    <announceLocaleContext.Provider value={announce}>
      {/* `display: contents` keeps the wrapper out of the layout, and `visibility` is inherited
          through it: the children stay mounted (their data fetch and their announcement are
          what this waits for) without being seen in the wrong language. */}
      <div style={{ display: 'contents', visibility: waiting ? 'hidden' : 'visible' }}>
        <LocaleOverride locale={announced ?? fallback}>{children}</LocaleOverride>
      </div>
    </announceLocaleContext.Provider>
  )
}
