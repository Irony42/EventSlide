import { useSyncExternalStore } from 'react'

/**
 * The widths (and the phone on its side) at which the book takes its phone shape (spec 53, P17): narrow, or a
 * short screen under a finger. A computer keeps its two columns.
 */
export const BOOK_PHONE_QUERY =
  '(max-width: 40rem), (max-height: 30rem) and (max-width: 64rem) and (pointer: coarse)'

const subscribe = (changed: () => void): (() => void) => {
  const list = window.matchMedia(BOOK_PHONE_QUERY)
  list.addEventListener?.('change', changed)
  return () => list.removeEventListener?.('change', changed)
}

const matches = (): boolean => window.matchMedia(BOOK_PHONE_QUERY).matches

export function useBookPhone(): boolean {
  return useSyncExternalStore(subscribe, matches, () => false)
}
