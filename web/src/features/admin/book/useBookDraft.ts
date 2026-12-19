import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookDraftDto, BookDraftEdit, BookPreviewDto } from '../../../lib/api/dto'
import { ApiError, isAbortError } from '../../../lib/http'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useEventStream, type StreamSignal } from '../../../lib/realtime/useEventStream'
import { useReadScheduler } from '../../../lib/realtime/useReadScheduler'
import { useApi } from '../../../lib/useApi'

/** The longest an undo stack grows: the host's last fifty gestures. */
export const BOOK_UNDO_DEPTH = 50
/** How long the draft waits for a burst of signals to end before it reads again. */
export const BOOK_DRAFT_SIGNAL_MS = 400
/** How long the preview waits after a change of revision (a second edit right behind the first costs one read). */
export const BOOK_DRAFT_PREVIEW_MS = 120

interface Step {
  /** The operation that undoes the step (the server made it). */
  readonly undo: BookDraftEdit
  /** The operation that does it again. */
  readonly redo: BookDraftEdit
}

export type BookDraftPhase = 'loading' | 'ready' | 'missing' | 'failed'

export type EditResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string; readonly conflict: boolean }

export interface BookDraftState {
  readonly phase: BookDraftPhase
  readonly draft: BookDraftDto | null
  /** The pages of `draft` as the book draws them. Kept on screen while the next ones are made. */
  readonly preview: BookPreviewDto | null
  /** Whether `preview` is the one of `draft`'s revision. */
  readonly settled: boolean
  readonly error: string | null
  /** A write is on its way (the line « Modifications enregistrées » says it is not). */
  readonly saving: boolean
  /** Set when the draft was read again because it changed elsewhere; the editor says so once. */
  readonly changedElsewhere: number
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** One operation. The operations run one after the other, each on the revision the last one made. */
  readonly apply: (edit: BookDraftEdit) => Promise<EditResult>
  readonly undo: () => Promise<EditResult>
  readonly redo: () => Promise<EditResult>
  readonly reload: () => void
  /** The next sixty of the tray. */
  readonly moreTray: () => void
  /** Drops the draft (« Revenir au livre automatique »). */
  readonly discard: () => Promise<EditResult>
}

/**
 * The host's draft of the book (spec 47), read from and written to the server.
 *
 * View-state only: the server decides what an operation does and what it undoes. This keeps
 * the revision the host last read, runs the operations one after the other (so two gestures in
 * a row never race on the revision), keeps the stacks of what to send to undo and redo, and
 * reads the draft again when it changed elsewhere (`book.draftChanged`, coalesced) or when the
 * server says the revision moved (`409 book.draftConflict`: the stacks are dropped, they were
 * made for a book that is no longer this one). The preview of the pages follows the revision.
 */
export const useBookDraft = (slug: string): BookDraftState => {
  const api = useApi()
  const t = useTranslations()
  const text = useRef(t)
  useEffect(() => {
    text.current = t
  }, [t])

  const [phase, setPhase] = useState<BookDraftPhase>('loading')
  const [draft, setDraft] = useState<BookDraftDto | null>(null)
  const [preview, setPreview] = useState<{ revision: number; value: BookPreviewDto } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(0)
  const [changedElsewhere, setChangedElsewhere] = useState(0)
  // The stacks live in a ref so that a toast's "Annuler", made before the next render, undoes what is on top now.
  const stacks = useRef<{ undo: readonly Step[]; redo: readonly Step[] }>({ undo: [], redo: [] })
  const [depth, setDepth] = useState({ undo: 0, redo: 0 })
  const setStacks = useCallback((undo: readonly Step[], redo: readonly Step[]) => {
    stacks.current = { undo, redo }
    setDepth({ undo: undo.length, redo: redo.length })
  }, [])
  const revision = useRef<number | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const accept = useCallback((next: BookDraftDto) => {
    revision.current = next.revision
    // The tray pages the host asked for stay when the draft is read again: the read brings the first page only.
    setDraft((current) => {
      const kept = current?.tray.photos ?? []
      if (kept.length <= next.tray.photos.length) return next
      const known = new Set(next.tray.photos.map((photo) => photo.id))
      const extra = kept
        .filter((photo) => !known.has(photo.id))
        .slice(0, Math.max(0, next.tray.total - next.tray.photos.length))
      return { ...next, tray: { ...next.tray, photos: [...next.tray.photos, ...extra] } }
    })
    setPhase('ready')
    setError(null)
  }, [])

  const fail = useCallback((cause: unknown): string => messageForError(cause, text.current), [])

  /** Reads the draft whole. `elsewhere`: the host did not ask for it, say so when it differs. */
  const read = useCallback(
    async (elsewhere: boolean): Promise<void> => {
      try {
        const next = await api.bookDraft(slug, 0)
        if (!alive.current) return
        // A read that raced an own write and lost is older than what the host has: dropped, and not said.
        if (elsewhere && revision.current !== null && next.revision < revision.current) return
        if (elsewhere && revision.current !== null && next.revision > revision.current) {
          setChangedElsewhere((n) => n + 1)
        }
        accept(next)
      } catch (cause) {
        if (!alive.current || isAbortError(cause)) return
        if (cause instanceof ApiError && cause.code === 'book.notFound') {
          revision.current = null
          setDraft(null)
          setPhase('missing')
          return
        }
        if (revision.current === null) setPhase('failed')
        setError(fail(cause))
      }
    },
    [api, slug, accept, fail],
  )

  const reads = useReadScheduler(() => read(true), { debounceMs: BOOK_DRAFT_SIGNAL_MS })
  // The first read of the page (nothing is known yet, so nothing can have changed elsewhere).
  useEffect(() => {
    reads.request({ immediate: true })
  }, [reads, slug])
  const onSignal = useCallback(
    (signal: StreamSignal) => {
      if (signal.type === 'book.draftChanged') reads.request()
    },
    [reads],
  )
  const onReconnect = useCallback(() => reads.request({ immediate: true }), [reads])
  const streamUrl = useMemo(() => api.moderationStreamUrl(slug), [api, slug])
  useEventStream({ url: streamUrl, onSignal, onReconnect })

  // The pages of the revision on screen.
  const shown = draft?.revision ?? null
  const [previewTries, setPreviewTries] = useState(0)
  useEffect(() => {
    if (shown === null) return undefined
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void api.bookDraftPreview(slug, controller.signal).then(
        (value) => setPreview({ revision: shown, value }),
        (cause: unknown) => {
          if (isAbortError(cause)) return
          if (cause instanceof ApiError && cause.code === 'book.notFound') return
          setError(fail(cause))
        },
      )
    }, BOOK_DRAFT_PREVIEW_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [api, slug, shown, previewTries, fail])

  /** Runs `job` after the ones already asked for. */
  const enqueue = useCallback(<T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job)
    queue.current = next.catch(() => undefined)
    return next
  }, [])

  /** Sends one operation on the revision of the moment. `null`: the draft is gone or not read yet. */
  const send = useCallback(
    async (edit: BookDraftEdit): Promise<{ result: EditResult; made?: Step }> => {
      const at = revision.current
      if (at === null) return { result: { ok: false, message: '', conflict: false } }
      setSaving((n) => n + 1)
      try {
        const next = await api.editBookDraft(slug, at, edit)
        const { inverse, ...fresh } = next
        if (alive.current) accept(fresh)
        return { result: { ok: true }, made: { undo: inverse, redo: edit } }
      } catch (cause) {
        const conflict = cause instanceof ApiError && cause.code === 'book.draftConflict'
        if (conflict && alive.current) {
          // The book moved under the host's hands: what was to be undone belongs to a book that is gone.
          setStacks([], [])
          setChangedElsewhere((n) => n + 1)
          await read(false)
        }
        return { result: { ok: false, message: fail(cause), conflict } }
      } finally {
        if (alive.current) setSaving((n) => n - 1)
      }
    },
    [api, slug, accept, read, fail, setStacks],
  )

  const apply = useCallback(
    (edit: BookDraftEdit): Promise<EditResult> =>
      enqueue(async () => {
        const { result, made } = await send(edit)
        if (made !== undefined && alive.current) {
          setStacks([...stacks.current.undo, made].slice(-BOOK_UNDO_DEPTH), [])
        }
        return result
      }),
    [enqueue, send, setStacks],
  )

  const undo = useCallback(
    (): Promise<EditResult> =>
      enqueue(async () => {
        const step = stacks.current.undo[stacks.current.undo.length - 1]
        if (step === undefined) return { ok: true }
        const { result, made } = await send(step.undo)
        if (made !== undefined && alive.current) {
          setStacks(stacks.current.undo.slice(0, -1), [
            ...stacks.current.redo,
            { undo: made.undo, redo: step.redo },
          ])
        }
        return result
      }),
    [enqueue, send, setStacks],
  )

  const redo = useCallback(
    (): Promise<EditResult> =>
      enqueue(async () => {
        const step = stacks.current.redo[stacks.current.redo.length - 1]
        if (step === undefined) return { ok: true }
        const { result, made } = await send(step.redo)
        if (made !== undefined && alive.current) {
          setStacks(
            [...stacks.current.undo, { undo: made.undo, redo: step.redo }],
            stacks.current.redo.slice(0, -1),
          )
        }
        return result
      }),
    [enqueue, send, setStacks],
  )

  const reload = useCallback(() => {
    setPhase((current) => (current === 'failed' ? 'loading' : current))
    setPreviewTries((n) => n + 1)
    void read(false)
  }, [read])

  const moreTray = useCallback(() => {
    const offset = draft?.tray.photos.length ?? 0
    if (draft === null || offset >= draft.tray.total) return
    void api.bookDraft(slug, offset).then(
      (page) => {
        if (!alive.current) return
        setDraft((current) =>
          current === null || current.revision !== page.revision
            ? current
            : {
                ...current,
                tray: {
                  total: page.tray.total,
                  photos: [
                    ...current.tray.photos,
                    ...page.tray.photos.filter(
                      (photo) => !current.tray.photos.some((known) => known.id === photo.id),
                    ),
                  ],
                },
              },
        )
      },
      (cause: unknown) => {
        if (alive.current && !isAbortError(cause)) setError(fail(cause))
      },
    )
  }, [api, slug, draft, fail])

  const discard = useCallback(
    (): Promise<EditResult> =>
      enqueue(async () => {
        try {
          await api.deleteBookDraft(slug)
          if (alive.current) {
            revision.current = null
            setDraft(null)
            setPreview(null)
            setStacks([], [])
            setPhase('missing')
          }
          return { ok: true } as const
        } catch (cause) {
          return { ok: false, message: fail(cause), conflict: false } as const
        }
      }),
    [api, slug, enqueue, fail, setStacks],
  )

  return {
    phase,
    draft,
    preview: preview?.value ?? null,
    settled: preview !== null && draft !== null && preview.revision === draft.revision,
    error,
    saving: saving > 0,
    changedElsewhere,
    canUndo: depth.undo > 0,
    canRedo: depth.redo > 0,
    apply,
    undo,
    redo,
    reload,
    moreTray,
    discard,
  }
}
