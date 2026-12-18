import { useCallback, useState } from 'react'

/**
 * The two ways a host says "not now" to the album card, and where each is kept.
 *
 * **"Plus tard"** lasts the tab session (`sessionStorage`): a host who says later means "when I am at my
 * computer", and the card is back on the next visit. **"Non merci"** is for good and **per device**
 * (`localStorage`): the card has no consequence for the guests, never comes back once a link exists, and the
 * host can always make the link from the "Partager l'album" menu, so the worst case of a device-local choice is
 * one more question on a second device. Both are keyed by the event's **id**, which does not change, and not by
 * its slug.
 *
 * Storage can throw (a locked-down browser, a full quota): the card is then simply shown, and a choice made in
 * that browser holds until the page is left. Only `'1'` is ever written: never the address, never the message.
 */

export const laterKey = (eventId: string): string => `eventslide.albumCard.later.${eventId}`
export const neverKey = (eventId: string): string => `eventslide.albumCard.dismissed.${eventId}`

const read = (storage: () => Storage, key: string): boolean => {
  try {
    return storage().getItem(key) === '1'
  } catch {
    return false
  }
}

const write = (storage: () => Storage, key: string): void => {
  try {
    storage().setItem(key, '1')
  } catch {
    // Nothing to keep: the card is asked once more.
  }
}

export interface AlbumCardDismissal {
  readonly later: boolean
  readonly never: boolean
  readonly dismissLater: () => void
  readonly dismissForGood: () => void
}

export const useAlbumCardDismissal = (eventId: string): AlbumCardDismissal => {
  // Read once per event id: a choice made here is held in state too, so it holds even when storage refuses it.
  const [stored, setStored] = useState(() => ({
    id: eventId,
    later: read(() => window.sessionStorage, laterKey(eventId)),
    never: read(() => window.localStorage, neverKey(eventId)),
  }))
  const current =
    stored.id === eventId
      ? stored
      : {
          id: eventId,
          later: read(() => window.sessionStorage, laterKey(eventId)),
          never: read(() => window.localStorage, neverKey(eventId)),
        }
  if (current !== stored) setStored(current)

  const dismissLater = useCallback(() => {
    write(() => window.sessionStorage, laterKey(eventId))
    setStored((state) => ({ ...state, id: eventId, later: true }))
  }, [eventId])

  const dismissForGood = useCallback(() => {
    write(() => window.localStorage, neverKey(eventId))
    setStored((state) => ({ ...state, id: eventId, never: true }))
  }, [eventId])

  return { later: current.later, never: current.never, dismissLater, dismissForGood }
}
