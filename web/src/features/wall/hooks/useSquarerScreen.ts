import { useSyncExternalStore } from 'react'

/**
 * Narrower than 16:10: a 4:3 or 5:4 projector, or a wall on its end. The stylesheets ask the
 * same question for the captions and the invitation (`max-aspect-ratio: 3/2`).
 */
const QUERY = '(max-aspect-ratio: 3/2)'

const subscribe = (notify: () => void): (() => void) => {
  if (typeof window.matchMedia !== 'function') return () => undefined
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', notify)
  return () => list.removeEventListener('change', notify)
}

const getSnapshot = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches

/** Whether the screen is squarer than a wide one, and again when the window changes. */
export const useSquarerScreen = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, () => false)
