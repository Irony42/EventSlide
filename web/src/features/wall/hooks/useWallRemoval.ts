import { useCallback, useEffect, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { ApiError } from '../../../lib/http'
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
  /**
   * The discreet notice, if one is up: `removed`, or `changed` when the undo found the photo moved by
   * somebody else and left it so. Neither carries a word about the photo or its author.
   */
  readonly notice: 'removed' | 'changed' | null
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
  const [notice, setNotice] = useState<WallRemoval['notice']>(null)

  useEffect(
    () => () => {
      if (undoTimer.current !== null) clearTimeout(undoTimer.current)
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    },
    [],
  )

  const showNotice = useCallback((kind: 'removed' | 'changed') => {
    setNotice(kind)
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), WALL_REMOVED_NOTICE_MS)
  }, [])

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
        showNotice('removed')
      },
      () => {
        // Said nowhere on a projector: the room is not told that something failed. The photo is
        // still up, which is the answer the host reads.
        inFlight.current = false
      },
    )
  }, [api, slug, showNotice])

  const undo = useCallback(() => {
    const id = last.current
    if (id === null || inFlight.current) return
    inFlight.current = true
    last.current = null
    setNotice(null)
    // The precondition makes it an undo: a photo rejected or hidden again by somebody else meanwhile
    // stays as they left it (409), and the owner is told it was not restored.
    api.moderate(slug, id, 'publish', 'hidden').then(
      () => {
        inFlight.current = false
      },
      (cause: unknown) => {
        inFlight.current = false
        if (cause instanceof ApiError && cause.code === 'moderation.statusChanged') {
          showNotice('changed')
        }
      },
    )
  }, [api, slug, showNotice])

  return owner ? { remove, undo, notice } : { remove: undefined, undo: undefined, notice }
}
