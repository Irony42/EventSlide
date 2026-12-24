import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { useToast } from '../../../design-system/components/useToast'
import { ApiError, asError, isAbortError } from '../../../lib/http'
import { messageForCode, type UiText } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useReadScheduler } from '../../../lib/realtime/useReadScheduler'
import { useEventStream, type StreamSignal } from '../../../lib/realtime/useEventStream'
import type { ModerationPhotoDto } from '../../../lib/api/dto'

/** How many photos the event page offers: the one to remove is the one that just went by. */
export const REMOVER_COUNT = 4

/** The wall reads again this long after a signal; the page follows at the same pace. */
export const REMOVER_READ_DEBOUNCE_MS = 250

/** How many removals stay undoable at once: a host who tapped twice can take both back. */
const MAX_NOTICES = REMOVER_COUNT

export interface RemovalEntry {
  readonly key: number
  readonly photoId: string
  readonly author: string
  /** Said before the reveal, when the photo was set aside rather than taken off a screen. */
  readonly beforeReveal: boolean
}

export interface RemoveFromScreen {
  /** `null` until the first answer. Absence is not emptiness. */
  readonly photos: readonly ModerationPhotoDto[] | null
  /** A failure of the first read, or a refused session: never an empty grid standing in for it. */
  readonly error: Error | null
  readonly notices: readonly RemovalEntry[]
  readonly retry: () => void
  readonly remove: (photo: ModerationPhotoDto) => void
  readonly reject: (photo: ModerationPhotoDto) => void
  readonly toggleHighlight: (photo: ModerationPhotoDto) => void
  readonly undo: (key: number) => void
  readonly dismiss: (key: number) => void
}

const failureMessage = (cause: unknown, fallback: string, text: UiText): string =>
  cause instanceof ApiError ? messageForCode(cause.code, text) : fallback

/**
 * The page's reading of the photos on the wall, and the one decision it takes (spec 39).
 *
 * The photos are `status=published`, **newest publication first** (`by=published`, the instant of the
 * review, which is the upload in automatic publication): what has just reached the screen, also in
 * manual publication, where a photo approved now may have been uploaded long ago. The wall cycles
 * through older photos too, so this is what has just *appeared*, not what is showing now. The decision is **`hide`**, by identifier, and it is visible at once: the photo leaves
 * the list before the server answers and stays out of every read that started before the answer
 * (a read in flight would otherwise put it back under the thumb). A refusal puts it back and says so.
 *
 * `enabled` false reads nothing and opens no stream (a folded block costs nothing).
 */
export const useRemoveFromScreen = (
  slug: string,
  enabled: boolean,
  beforeReveal = false,
  /** How many photos to read: the screen's remote offers more than the event page (spec 55, 3.4). */
  limit: number = REMOVER_COUNT,
): RemoveFromScreen => {
  const api = useApi()
  const text = useTranslations()
  const toast = useToast()

  const [rows, setRows] = useState<readonly ModerationPhotoDto[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  /** Taken off by this page: id -> the number of reads started when the server answered, `null` before. */
  const [removed, setRemoved] = useState<ReadonlyMap<string, number | null>>(new Map())
  const [notices, setNotices] = useState<readonly RemovalEntry[]>([])
  const readsStarted = useRef(0)
  const loaded = useRef(false)
  const noticeKey = useRef(0)

  const read = useCallback(async () => {
    readsStarted.current += 1
    const number = readsStarted.current
    try {
      const response = await api.moderationQueue(slug, {
        status: 'published',
        limit,
        by: 'published',
      })
      loaded.current = true
      setRows(response.items.filter((item) => item.status === 'published'))
      setError(null)
      // A read that started after a decision was answered is the server's own account of it.
      setRemoved((current) => {
        const next = new Map(current)
        for (const [id, settled] of current) {
          if (settled !== null && number > settled) next.delete(id)
        }
        return next.size === current.size ? current : next
      })
    } catch (cause) {
      if (isAbortError(cause)) return
      // After a first answer, a blip keeps the last good photos; a refused session is said.
      const refused = cause instanceof ApiError && (cause.status === 401 || cause.status === 403)
      if (loaded.current && !refused) return
      setError(asError(cause))
    }
  }, [api, slug, limit])

  const reads = useReadScheduler(read, { debounceMs: REMOVER_READ_DEBOUNCE_MS })

  useEffect(() => {
    if (enabled) reads.request({ immediate: true })
  }, [enabled, reads])

  const onSignal = useCallback(
    (signal: StreamSignal) => {
      if (signal.type.startsWith('photo.')) reads.request()
    },
    [reads],
  )
  const onReconnect = useCallback(() => reads.request({ immediate: true }), [reads])
  const streamUrl = useMemo(
    () => (enabled ? api.moderationStreamUrl(slug) : null),
    [api, slug, enabled],
  )
  useEventStream({
    url: streamUrl,
    onSignal,
    onReconnect,
    // A fresh stream replays nothing: what changed since the first read is read here, by the same path as a reconnection.
    onFirstOpen: onReconnect,
  })

  const forget = useCallback((id: string) => {
    setRemoved((current) => {
      if (!current.has(id)) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }, [])

  /** One decision, visible at once, settled by the answer. */
  const decide = useCallback(
    (photo: ModerationPhotoDto, decision: 'hide' | 'reject') => {
      setRemoved((current) => new Map(current).set(photo.id, null))
      api.moderate(slug, photo.id, decision).then(
        () => {
          setRemoved((current) => new Map(current).set(photo.id, readsStarted.current))
          if (decision === 'hide') {
            noticeKey.current += 1
            const entry: RemovalEntry = {
              key: noticeKey.current,
              photoId: photo.id,
              author: photo.authorName ?? text.moderation.anonymousInName,
              beforeReveal,
            }
            setNotices((current) =>
              [...current.filter((n) => n.photoId !== photo.id), entry].slice(-MAX_NOTICES),
            )
          }
          reads.request({ immediate: true })
        },
        (cause: unknown) => {
          forget(photo.id)
          toast.show(failureMessage(cause, text.removeFromScreen.removeFailed, text), {
            tone: 'danger',
          })
          reads.request({ immediate: true })
        },
      )
    },
    [api, slug, text, toast, reads, forget, beforeReveal],
  )

  const remove = useCallback((photo: ModerationPhotoDto) => decide(photo, 'hide'), [decide])
  const reject = useCallback((photo: ModerationPhotoDto) => decide(photo, 'reject'), [decide])

  const toggleHighlight = useCallback(
    (photo: ModerationPhotoDto) => {
      const call = photo.highlighted === true ? api.unhighlightPhoto : api.highlightPhoto
      call(slug, photo.id).then(
        () => reads.request({ immediate: true }),
        (cause: unknown) =>
          toast.show(failureMessage(cause, text.errors.unknown, text), { tone: 'danger' }),
      )
    },
    [api, slug, text, toast, reads],
  )

  const dismiss = useCallback(
    (key: number) => setNotices((current) => current.filter((n) => n.key !== key)),
    [],
  )

  const undo = useCallback(
    (key: number) => {
      const entry = notices.find((n) => n.key === key)
      dismiss(key)
      if (entry === undefined) return
      // The precondition is what makes this an undo and not a republication: a photo another
      // moderator rejected or hid again meanwhile is left as they left it (409).
      api.moderate(slug, entry.photoId, 'publish', 'hidden').then(
        () => {
          forget(entry.photoId)
          reads.request({ immediate: true })
        },
        (cause: unknown) =>
          toast.show(failureMessage(cause, text.removeFromScreen.restoreFailed, text), {
            tone: 'danger',
          }),
      )
    },
    [api, slug, notices, dismiss, forget, reads, text, toast],
  )

  const photos = useMemo(
    () => (rows === null ? null : rows.filter((row) => !removed.has(row.id))),
    [rows, removed],
  )

  const retry = useCallback(() => {
    setError(null)
    reads.request({ immediate: true })
  }, [reads])

  return { photos, error, notices, retry, remove, reject, toggleHighlight, undo, dismiss }
}
