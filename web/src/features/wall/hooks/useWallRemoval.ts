import { useCallback, useEffect, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import type { WallItemDto } from '../../../lib/api/dto'

/** How long `Z` still puts the photo back: the same ten seconds as the phone's notice (spec 39). */
export const WALL_UNDO_MS = 10_000

/** How long the room sees the discreet confirmation: it must not show what was hidden. */
export const WALL_REMOVED_NOTICE_MS = 4_000

export interface WallRemoval {
  /** `X`: hide the photo on screen. `undefined` unless this browser holds the owner's session. */
  readonly remove: (() => void) | undefined
  /** `Z`: put back the last one removed here, inside the window. */
  readonly undo: (() => void) | undefined
  /** The confirmation is up. Carries no text about the photo or its author. */
  readonly noticeUp: boolean
}

/**
 * The owner's two keys on the projector's own keyboard (spec 39): `X` takes the photo on screen
 * off the wall, `Z` brings the last one back.
 *
 * **Absent without the owner's session**: the handlers are `undefined`, so a guest's key does
 * nothing at all and no request is made (the keyboard hook turns an absent handler into silence).
 * The decision is the console's own, `hide` by identifier; the server is the barrier whatever
 * this says. One decision at a time: a press while one is in flight is ignored.
 */
export const useWallRemoval = (
  slug: string,
  owner: boolean,
  current: WallItemDto | null,
): WallRemoval => {
  const api = useApi()
  const currentRef = useRef(current)
  useEffect(() => {
    currentRef.current = current
  })
  const inFlight = useRef(false)
  const last = useRef<string | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [noticeUp, setNoticeUp] = useState(false)

  useEffect(
    () => () => {
      if (undoTimer.current !== null) clearTimeout(undoTimer.current)
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    },
    [],
  )

  const remove = useCallback(() => {
    const photo = currentRef.current
    if (photo === null || inFlight.current) return
    inFlight.current = true
    api.moderate(slug, photo.id, 'hide').then(
      () => {
        inFlight.current = false
        last.current = photo.id
        if (undoTimer.current !== null) clearTimeout(undoTimer.current)
        undoTimer.current = setTimeout(() => {
          last.current = null
        }, WALL_UNDO_MS)
        setNoticeUp(true)
        if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
        noticeTimer.current = setTimeout(() => setNoticeUp(false), WALL_REMOVED_NOTICE_MS)
      },
      () => {
        // Said nowhere on a projector: the room is not told that something failed. The photo is
        // still up, which is the answer the host reads.
        inFlight.current = false
      },
    )
  }, [api, slug])

  const undo = useCallback(() => {
    const id = last.current
    if (id === null || inFlight.current) return
    inFlight.current = true
    last.current = null
    setNoticeUp(false)
    api.moderate(slug, id, 'publish').then(
      () => {
        inFlight.current = false
      },
      () => {
        inFlight.current = false
      },
    )
  }, [api, slug])

  return owner ? { remove, undo, noticeUp } : { remove: undefined, undo: undefined, noticeUp }
}
