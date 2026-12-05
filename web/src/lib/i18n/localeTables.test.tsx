import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deferred } from '../../testing/deferred'
import { de } from './de'
import { useAnnounceLocale } from './deferredLocale'
import { fr } from './fr'
import { withFrenchFallback } from './frenchFallback'
import { DeferredLocale, LocaleOverride, LocaleProvider } from './LocaleProvider'
import {
  LOCALE_WAIT_MS,
  evictLocale,
  isLocaleLoaded,
  loadEveryLocale,
  loadLocale,
  localeLoaders,
  translationsFor,
  type LazyLocale,
} from './localeTables'
import { readStoredLocale } from './localePreference'
import { startLocale } from './startLocale'
import { TRANSLATIONS, registerAllTables } from './testing/allTables'
import { useEveryLocale } from './useEveryLocale'
import { useLocale, useTranslations } from './useTranslations'
import type { Locale } from './locale'
import type { UiText } from './translations'

/**
 * Languages other than French are fetched, not bundled: what the app shows while a table is on
 * the way, and when it never arrives. Ring 5; the "network" is a loader the test holds open.
 *
 * `testing/setup.ts` registers every table before each file, so each test evicts the language it
 * is about and puts the real loaders back afterwards.
 */

const REAL_LOADERS = { ...localeLoaders }
const LAZY: readonly LazyLocale[] = ['de', 'en', 'es', 'it', 'nl', 'pt']

/** A loader the test settles by hand, counting how many times it was asked. */
const heldLoader = (locale: LazyLocale) => {
  const held = deferred<UiText>()
  const calls = { count: 0 }
  localeLoaders[locale] = () => {
    calls.count += 1
    return held.promise
  }
  return { held, calls }
}

beforeEach(() => {
  for (const locale of LAZY) evictLocale(locale)
})

afterEach(() => {
  Object.assign(localeLoaders, REAL_LOADERS)
  // Back to the state `setup.ts` made, for the next test of this file.
  for (const locale of LAZY) evictLocale(locale)
  registerAllTables()
})

/** One sentence of the active table, and the controls that change the language. */
function Screen() {
  const { locale, setLocale } = useLocale()
  const text = useTranslations()
  return (
    <div>
      <p>{text.upload.send}</p>
      <p data-testid="locale">{locale}</p>
      <button type="button" onClick={() => setLocale('de')}>
        wechseln
      </button>
      <button type="button" onClick={() => setLocale('es')}>
        cambiar
      </button>
    </div>
  )
}

describe('the language tables', () => {
  it('has French in memory before anything is loaded, because the others are laid over it', () => {
    expect(isLocaleLoaded('fr')).toBe(true)
    expect(translationsFor('fr')).toBe(fr)
  })

  it('answers French for a language that is not in memory rather than throwing', () => {
    expect(isLocaleLoaded('de')).toBe(false)
    expect(translationsFor('de')).toBe(fr)
  })

  it.each(LAZY)('loads %s as its table with French laid underneath', async (locale) => {
    const table = await loadLocale(locale)

    expect(isLocaleLoaded(locale)).toBe(true)
    expect(translationsFor(locale)).toBe(table)
    expect(table).toEqual(TRANSLATIONS[locale])
  })

  it('shares one request between callers that ask for the same language at once', async () => {
    const { held, calls } = heldLoader('de')

    const first = loadLocale('de')
    const second = loadLocale('de')
    held.resolve(withFrenchFallback(de))
    await Promise.all([first, second])
    await loadLocale('de')

    expect(calls.count).toBe(1)
  })

  it('tries again after a request failed, because a guest retries by choosing the language again', async () => {
    const { held, calls } = heldLoader('de')
    held.reject(new Error('offline'))

    await expect(loadLocale('de')).rejects.toThrow('offline')
    expect(isLocaleLoaded('de')).toBe(false)

    const retry = deferred<UiText>()
    localeLoaders.de = () => {
      calls.count += 1
      return retry.promise
    }
    retry.resolve(withFrenchFallback(de))
    await loadLocale('de')

    expect(calls.count).toBe(2)
    expect(isLocaleLoaded('de')).toBe(true)
  })

  it('loads every language for the page that writes in a language its reader does not read', async () => {
    await loadEveryLocale()

    for (const locale of LAZY) expect(isLocaleLoaded(locale)).toBe(true)
  })
})

describe('starting the app', () => {
  it('waits for the detected language before the first render, so it never paints French first', async () => {
    const { held } = heldLoader('de')
    let settled = false

    const started = startLocale(() => 'de').then((locale) => {
      settled = true
      return locale
    })
    await Promise.resolve()
    expect(settled).toBe(false)

    held.resolve(withFrenchFallback(de))
    expect(await started).toBe('de')
    expect(isLocaleLoaded('de')).toBe(true)
  })

  it('starts in French when the detected language cannot be fetched, rather than not at all', async () => {
    const { held } = heldLoader('de')
    held.reject(new Error('offline'))

    expect(await startLocale(() => 'de')).toBe('fr')
  })

  it('starts in French when the detected language is still not here after the wait, rather than on a blank page', async () => {
    vi.useFakeTimers()
    try {
      heldLoader('de')
      const started = startLocale(() => 'de')

      await vi.advanceTimersByTimeAsync(LOCALE_WAIT_MS)

      expect(await started).toBe('fr')
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts in French without a request', async () => {
    const { calls } = heldLoader('de')

    expect(await startLocale(() => 'fr')).toBe('fr')
    expect(calls.count).toBe(0)
  })
})

describe('choosing a language at runtime', () => {
  it('stays in the current language until the new table has arrived, never going through French', async () => {
    const { held } = heldLoader('de')
    render(
      <LocaleProvider initialLocale="fr">
        <Screen />
      </LocaleProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'wechseln' }))

    expect(screen.getByTestId('locale')).toHaveTextContent('fr')
    expect(readStoredLocale()).toBeNull()

    await act(async () => {
      held.resolve(withFrenchFallback(de))
      await held.promise
    })

    expect(screen.getByTestId('locale')).toHaveTextContent('de')
    expect(screen.getByText(TRANSLATIONS.de.upload.send)).toBeInTheDocument()
    expect(readStoredLocale()).toBe('de')
  })

  it('drops a table that arrives after a later choice', async () => {
    const slowGerman = heldLoader('de')
    const spanish = deferred<UiText>()
    localeLoaders.es = () => spanish.promise
    render(
      <LocaleProvider initialLocale="fr">
        <Screen />
      </LocaleProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'wechseln' }))
    await userEvent.click(screen.getByRole('button', { name: 'cambiar' }))
    await act(async () => {
      spanish.resolve(TRANSLATIONS.es)
      await spanish.promise
    })
    await act(async () => {
      slowGerman.held.resolve(TRANSLATIONS.de)
      await slowGerman.held.promise
    })

    expect(screen.getByTestId('locale')).toHaveTextContent('es')
    expect(readStoredLocale()).toBe('es')
  })

  it('keeps the language, and stores nothing, when the new table cannot be fetched', async () => {
    const { held } = heldLoader('de')
    render(
      <LocaleProvider initialLocale="fr">
        <Screen />
      </LocaleProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'wechseln' }))
    await act(async () => {
      held.reject(new Error('offline'))
      await held.promise.catch(() => undefined)
    })

    expect(screen.getByTestId('locale')).toHaveTextContent('fr')
    expect(readStoredLocale()).toBeNull()
  })

  it('renders nothing, not French, for a language whose table nobody loaded, until it arrives', async () => {
    const { held } = heldLoader('de')
    const { container } = render(
      <LocaleProvider initialLocale="de">
        <Screen />
      </LocaleProvider>,
    )

    expect(container).toBeEmptyDOMElement()

    await act(async () => {
      held.resolve(withFrenchFallback(de))
      await held.promise
    })

    expect(screen.getByText(TRANSLATIONS.de.upload.send)).toBeInTheDocument()
  })
})

describe('a surface in a language of its own', () => {
  it('holds a LocaleOverride back until its table arrives, then renders it in that language', async () => {
    const { held } = heldLoader('es')
    const { container } = render(
      <LocaleProvider initialLocale="fr">
        <LocaleOverride locale="es">
          <Screen />
        </LocaleOverride>
      </LocaleProvider>,
    )

    expect(container).toBeEmptyDOMElement()

    await act(async () => {
      held.resolve(TRANSLATIONS.es)
      await held.promise
    })

    expect(screen.getByText(TRANSLATIONS.es.upload.send)).toBeInTheDocument()
  })

  it('falls back to French, rather than blank, when the table of a LocaleOverride cannot be fetched', async () => {
    const { held } = heldLoader('es')
    render(
      <LocaleProvider initialLocale="fr">
        <LocaleOverride locale="es">
          <Screen />
        </LocaleOverride>
      </LocaleProvider>,
    )

    await act(async () => {
      held.reject(new Error('offline'))
      await held.promise.catch(() => undefined)
    })

    expect(screen.getByText(fr.upload.send)).toBeInTheDocument()
  })

  /** The wall's shape: it renders, fetches, and announces its language afterwards. */
  function Announcing({ locale }: { readonly locale: Locale }) {
    const announce = useAnnounceLocale()
    useEffect(() => {
      announce(locale)
    }, [locale, announce])
    return <Screen />
  }

  it('keeps the wall hidden, not unmounted, until the announced language has arrived', async () => {
    const { held } = heldLoader('es')
    const { container } = render(
      <LocaleProvider initialLocale="fr">
        <DeferredLocale>
          <Announcing locale="es" />
        </DeferredLocale>
      </LocaleProvider>,
    )

    // Mounted (its data and its announcement are what the wait is for), and not visible: the
    // room never reads French on a wall set to Spanish.
    expect(screen.getByTestId('locale')).toHaveTextContent('fr')
    expect(container.firstElementChild).toHaveStyle({ visibility: 'hidden' })

    await act(async () => {
      held.resolve(TRANSLATIONS.es)
      await held.promise
    })

    expect(screen.getByTestId('locale')).toHaveTextContent('es')
    expect(container.firstElementChild).toHaveStyle({ visibility: 'visible' })
  })

  it('drops an announcement that a later one has replaced before its table arrived', async () => {
    const slowSpanish = heldLoader('es')
    function Twice() {
      const announce = useAnnounceLocale()
      return (
        <>
          <button
            type="button"
            onClick={() => {
              announce('es')
              announce('it')
            }}
          >
            both
          </button>
          <Screen />
        </>
      )
    }
    render(
      <LocaleProvider initialLocale="fr">
        <DeferredLocale>
          <Twice />
        </DeferredLocale>
      </LocaleProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'both' }))
    await act(async () => {
      slowSpanish.held.resolve(TRANSLATIONS.es)
      await slowSpanish.held.promise
    })

    expect(screen.getByTestId('locale')).toHaveTextContent('it')
  })

  it('shows the wall in the fallback when its language is still not here after the wait', async () => {
    vi.useFakeTimers()
    try {
      heldLoader('es')
      const { container } = render(
        <LocaleProvider initialLocale="fr">
          <DeferredLocale>
            <Announcing locale="es" />
          </DeferredLocale>
        </LocaleProvider>,
      )
      expect(container.firstElementChild).toHaveStyle({ visibility: 'hidden' })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(LOCALE_WAIT_MS)
      })

      expect(container.firstElementChild).toHaveStyle({ visibility: 'visible' })
      expect(screen.getByTestId('locale')).toHaveTextContent('fr')
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the wall in French when its language cannot be fetched, rather than never', async () => {
    const { held } = heldLoader('es')
    const { container } = render(
      <LocaleProvider initialLocale="fr">
        <DeferredLocale>
          <Announcing locale="es" />
        </DeferredLocale>
      </LocaleProvider>,
    )

    await act(async () => {
      held.reject(new Error('offline'))
      await held.promise.catch(() => undefined)
    })

    expect(container.firstElementChild).toHaveStyle({ visibility: 'visible' })
    expect(screen.getByText(fr.upload.send)).toBeInTheDocument()
  })
})

describe('the host page that writes in every language', () => {
  function Probe() {
    return <p>{useEveryLocale() ? 'ready' : 'waiting'}</p>
  }

  it('waits for every table, and no longer', async () => {
    const { held } = heldLoader('it')
    render(<Probe />)

    expect(screen.getByText('waiting')).toBeInTheDocument()

    await act(async () => {
      held.resolve(TRANSLATIONS.it)
      await held.promise
    })

    expect(await screen.findByText('ready')).toBeInTheDocument()
  })
})
