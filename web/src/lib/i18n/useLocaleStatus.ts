import { useEffect, useState } from 'react'
import { isLocaleLoaded, loadLocale } from './localeTables'
import type { Locale } from './locale'

/**
 * Whether the table for a language can be read yet, starting the request if it is not there.
 *
 * `'loading'` while it is on the way, `'ready'` once it is in memory, and `'failed'` when the
 * request was refused (offline): the caller then renders with French, which is what
 * `translationsFor` answers for a table it does not have. A surface in a language nobody
 * chose holds its children back while loading, because a blank beat is shorter than a
 * wrong language and, unlike one, is not read as a bug.
 */
export type LocaleStatus = 'loading' | 'ready' | 'failed'

export const useLocaleStatus = (locale: Locale): LocaleStatus => {
  const [failed, setFailed] = useState<Locale | null>(null)
  const [, setTick] = useState(0)
  const loaded = isLocaleLoaded(locale)

  useEffect(() => {
    if (loaded) return
    let live = true
    loadLocale(locale).then(
      () => {
        if (live) setTick((tick) => tick + 1)
      },
      () => {
        if (live) setFailed(locale)
      },
    )
    return () => {
      live = false
    }
  }, [locale, loaded])

  if (loaded) return 'ready'
  return failed === locale ? 'failed' : 'loading'
}
