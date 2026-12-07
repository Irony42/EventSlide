import { useEffect, useState } from 'react'

/** How long the owner's key hint stays on the wall: long enough to read twice, short enough to be gone. */
export const OWNER_HINT_MS = 8_000

const storageKey = (slug: string): string => `eventslide.wall.ownerHint.${slug}`

/** `sessionStorage` can throw (a locked-down kiosk, a full quota): the hint is then simply shown again. */
const alreadySeen = (slug: string): boolean => {
  try {
    return window.sessionStorage.getItem(storageKey(slug)) !== null
  } catch {
    return false
  }
}

const markSeen = (slug: string): void => {
  try {
    window.sessionStorage.setItem(storageKey(slug), '1')
  } catch {
    // Nothing to keep: the worst case is the same few seconds on the next reload.
  }
}

/**
 * Whether the wall's owner is being told, right now, how to go full screen and reach the settings.
 *
 * The bar of controls is drawn only while a pointer moves and the key shortcuts are written nowhere
 * on the wall, so the host who has just opened the projector's address finds a picture and nothing
 * that says what to do next (UX pass 07/12, G6). The hint is for the owner alone (the page mounts it
 * with the owner's controls), lasts {@link OWNER_HINT_MS}, and is not shown again in the same tab
 * session: an unattended projector that reloads itself in the night does not show it to the room again (a browser restarted with its owner session still valid would show it once more).
 */
export const useOwnerHint = (slug: string): boolean => {
  const [over, setOver] = useState(() => slug === '' || alreadySeen(slug))

  useEffect(() => {
    if (over) return
    // The mark is written when the hint ends, not when it starts: React's development double-mount
    // would otherwise find it already written and show nothing at all.
    const timer = window.setTimeout(() => {
      markSeen(slug)
      setOver(true)
    }, OWNER_HINT_MS)
    return () => window.clearTimeout(timer)
  }, [over, slug])

  return !over
}
