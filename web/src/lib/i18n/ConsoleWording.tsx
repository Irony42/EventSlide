import { useContext, useMemo, type ReactNode } from 'react'
import { localeContext, type LocaleState } from './localeContext'

export interface ConsoleWordingProps {
  /** Whether the reader is on the signed-in console. Elsewhere the guest's words stand. */
  readonly active: boolean
  readonly children: ReactNode
}

/**
 * The host's words for the codes whose sentence speaks to a guest.
 *
 * One code can reach both: `404 event.notFound` is a guest who typed a code that opens nothing,
 * and a host whose event is gone or whose access was withdrawn (the server answers both alike,
 * so the wording does not tell them apart either). The console lays `consoleErrors` over
 * `errors` here, once, so every `messageForCode` under it says the host's sentence.
 *
 * Always mounted, so that moving between a signed-in and an open address remounts nothing.
 */
export function ConsoleWording({ active, children }: ConsoleWordingProps) {
  const outer = useContext(localeContext)
  const value = useMemo<LocaleState>(
    () =>
      active
        ? {
            ...outer,
            text: { ...outer.text, errors: { ...outer.text.errors, ...outer.text.consoleErrors } },
          }
        : outer,
    [active, outer],
  )
  return <localeContext.Provider value={value}>{children}</localeContext.Provider>
}
