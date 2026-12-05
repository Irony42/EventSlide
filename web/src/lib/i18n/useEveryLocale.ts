import { useEffect, useState } from 'react'
import { everyLocaleLoaded, loadEveryLocale } from './localeTables'

/**
 * Whether every language's table is in memory, loading them if not.
 *
 * For the host's invitation page only. The invitation card, its image and its e-mail are written
 * in the **invitation's** language by plain functions (`inviteCardOf`, `emailDraftOf`,
 * `shareTextOf`) that call `translationsFor(lang)` synchronously, for a language the host does not
 * read and may change with one click. They cannot wait, so the page waits once, before it renders
 * them. A static import of the six tables from those modules would do the same without a wait,
 * and was tried: the bundler then puts them in a chunk the guest's first load also reaches
 * (measured: no saving at all), so it is a request here instead.
 *
 * `false` while loading, and also when a request failed: the page shows its own loading state
 * rather than a French card for a German invitation.
 */
export const useEveryLocale = (): boolean => {
  const [, setTick] = useState(0)
  const ready = everyLocaleLoaded()

  useEffect(() => {
    if (ready) return
    let live = true
    loadEveryLocale().then(
      () => {
        if (live) setTick((tick) => tick + 1)
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [ready])

  return ready
}
