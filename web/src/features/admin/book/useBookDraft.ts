import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  BookDraftDto,
  BookEdit,
  BookOptionsV2,
  BookPreviewDto,
  RecomposeReport,
} from '../../../lib/api/dto'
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
/**
 * How long a text waits after the last key before it is written: the write limiter lets 120 operations through a
 * minute, and a caption typed letter by letter would spend them in a few seconds.
 */
export const BOOK_DRAFT_TEXT_MS = 700

/**
 * What to send to go back, and what to send to go forward again: always an operation the server made (the `inverse` of the
 * one before it). The host's own operation is never sent twice: it would give its pages new ids, and the steps made after
 * it name the ids of the first time.
 */
interface Stacks {
  readonly undo: readonly BookEdit[]
  readonly redo: readonly BookEdit[]
}

export type BookDraftPhase = 'loading' | 'ready' | 'missing' | 'failed'

export type EditResult =
  /**
   * `step`: what undoes the operation just made, the top of the undo stack until something else is done. Absent when a
   * text was typed while it was on its way.
   */
  | { readonly ok: true; readonly step?: BookEdit | undefined }
  /** `gone`: what the operation wrote on has left the book's album or chapters, it can never be made. */
  | {
      readonly ok: false
      readonly message: string
      readonly conflict: boolean
      readonly gone?: boolean
    }

/** What a change of settings costs (`report`), and whether it was made (`dryRun` is only asked). */
export type RecomposeResult =
  | { readonly ok: true; readonly report: RecomposeReport }
  | { readonly ok: false; readonly message: string; readonly conflict: boolean }

export interface BookDraftState {
  readonly phase: BookDraftPhase
  readonly draft: BookDraftDto | null
  /** The pages of `draft` as the book draws them. Kept on screen while the next ones are made. */
  readonly preview: BookPreviewDto | null
  /** The draft holds no photograph any more: there are no pages to draw, and nothing failed. */
  readonly empty: boolean
  /** Whether `preview` (or `empty`) is what the server said of `draft`'s revision. */
  readonly settled: boolean
  readonly error: string | null
  /** A write is on its way (the line « Modifications enregistrées » says it is not). */
  readonly saving: boolean
  /** Set when the draft was read again because it changed elsewhere; the editor says so once. */
  readonly changedElsewhere: number
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** What `undo` would send now, `null` with nothing to undo. */
  readonly undoTop: BookEdit | null
  /**
   * The typed texts that could not be written: what the host typed, and why one of them failed. Each stays until that
   * same text is written (another operation that succeeds says nothing of it) or is given up.
   */
  readonly unsaved: { readonly message: string; readonly edits: readonly BookEdit[] } | null
  /** Set when an unsaved text was given up because there is nowhere left to write it; the editor says so once. */
  readonly lost: { readonly count: number; readonly message: string }
  /** Sends the unsaved texts again. */
  readonly retryUnsaved: () => void
  /** One operation. The operations run one after the other, each on the revision the last one made. */
  readonly apply: (edit: BookEdit) => Promise<EditResult>
  readonly undo: () => Promise<EditResult>
  readonly redo: () => Promise<EditResult>
  readonly reload: () => void
  /** The next sixty of the tray. */
  readonly moreTray: () => void
  /**
   * New settings (the whole of the options). `dryRun`: only what it would cost, the draft on screen is not touched. Made
   * for real, the draft is the recomposed one and the undo stacks go: they were made for a plan that is gone.
   */
  readonly recompose: (options: BookOptionsV2, dryRun: boolean) => Promise<RecomposeResult>
  /** A text being typed: written ${BOOK_DRAFT_TEXT_MS} ms after the last key of the same `key`, as one operation. */
  readonly type: (key: string, edit: BookEdit) => void
  /** The text typed under `key` is not written after all (the host chose something else, or emptied the field). */
  readonly cancelTyping: (key: string) => void
  /** Writes the texts still waiting for the end of the typing, at once. */
  readonly flushTyping: () => void
  /** Drops the draft (« Revenir au livre automatique »). */
  readonly discard: () => Promise<EditResult>
}

/** A text whose photograph or chapter is not there any more: sent again, it would be refused again. */
const targetIsGone = (edit: BookEdit, cause: unknown): boolean =>
  cause instanceof ApiError &&
  cause.code === 'book.editInvalid' &&
  ((edit.op === 'setCaption' && cause.details['reason'] === 'photo') ||
    (edit.op === 'setChapterText' && cause.details['reason'] === 'chapter'))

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
  const [preview, setPreview] = useState<{
    revision: number
    /** `null`: the server said that revision has no photograph left. */
    value: BookPreviewDto | null
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(0)
  const [changedElsewhere, setChangedElsewhere] = useState(0)
  // The stacks live in a ref so that a toast's "Annuler", made before the next render, undoes what is on top now.
  const stacks = useRef<Stacks>({ undo: [], redo: [] })
  const [depth, setDepth] = useState<{ undo: number; redo: number; top: BookEdit | null }>({
    undo: 0,
    redo: 0,
    top: null,
  })
  const setStacks = useCallback((undo: readonly BookEdit[], redo: readonly BookEdit[]) => {
    stacks.current = { undo, redo }
    setDepth({ undo: undo.length, redo: redo.length, top: undo.at(-1) ?? null })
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
          if (cause instanceof ApiError && cause.code === 'book.empty') {
            setPreview({ revision: shown, value: null })
            return
          }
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

  /** Sends one operation on the revision of the moment. `refused`: the book cannot take it, now or later. */
  const send = useCallback(
    async (
      edit: BookEdit,
    ): Promise<{ result: EditResult; inverse?: BookEdit; refused?: boolean }> => {
      const at = revision.current
      if (at === null) return { result: { ok: false, message: '', conflict: false } }
      setSaving((n) => n + 1)
      try {
        const next = await api.editBookDraft(slug, at, edit)
        const { inverse, ...fresh } = next
        if (alive.current) accept(fresh)
        return { result: { ok: true }, inverse }
      } catch (cause) {
        const conflict = cause instanceof ApiError && cause.code === 'book.draftConflict'
        if (conflict && alive.current) {
          // The book moved under the host's hands: what was to be undone belongs to a book that is gone.
          setStacks([], [])
          setChangedElsewhere((n) => n + 1)
          await read(false)
        }
        const refused = cause instanceof ApiError && (cause.status === 400 || cause.status === 413)
        const gone = targetIsGone(edit, cause)
        return { result: { ok: false, message: fail(cause), conflict, gone }, refused }
      } finally {
        if (alive.current) setSaving((n) => n - 1)
      }
    },
    [api, slug, accept, read, fail, setStacks],
  )

  /** How many keys have gone into a text: an operation answered after one is no longer the last thing done. */
  const keys = useRef(0)
  const apply = useCallback(
    (edit: BookEdit): Promise<EditResult> => {
      const typedBefore = keys.current
      return enqueue(async () => {
        const { result, inverse } = await send(edit)
        if (inverse !== undefined && alive.current) {
          setStacks([...stacks.current.undo, inverse].slice(-BOOK_UNDO_DEPTH), [])
        }
        if (!result.ok) return result
        return { ok: true, step: keys.current === typedBefore ? inverse : undefined }
      })
    },
    [enqueue, send, setStacks],
  )

  /**
   * Sends the top of one stack; what the server answers as its undo goes on the other. A step the server refuses (400: the
   * guest took the photograph back, say; 413: too large to send) would be refused again, so it goes and the ones under it
   * can be reached. Any
   * other failure (the network, a limit) leaves it there to be tried again.
   */
  const travel = useCallback(
    (from: keyof Stacks): Promise<EditResult> =>
      enqueue(async () => {
        const step = stacks.current[from].at(-1)
        if (step === undefined) return { ok: true }
        const { result, inverse, refused } = await send(step)
        if (alive.current && (inverse !== undefined || refused === true)) {
          const to = from === 'undo' ? 'redo' : 'undo'
          const left = stacks.current[from].slice(0, -1)
          const gained =
            inverse === undefined ? stacks.current[to] : [...stacks.current[to], inverse]
          if (from === 'undo') setStacks(left, gained)
          else setStacks(gained, left)
        }
        return result
      }),
    [enqueue, send, setStacks],
  )
  const undo = useCallback(() => travel('undo'), [travel])
  const redo = useCallback(() => travel('redo'), [travel])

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

  const recompose = useCallback(
    (options: BookOptionsV2, dryRun: boolean): Promise<RecomposeResult> =>
      enqueue(async (): Promise<RecomposeResult> => {
        const at = revision.current
        if (at === null) return { ok: false, message: '', conflict: false }
        setSaving((n) => n + 1)
        try {
          const answer = await api.recomposeBookDraft(slug, at, options, dryRun)
          // A dry run is a question: its draft is the one that would be, never the one that is.
          if (!dryRun) {
            const { dryRun: _asked, report: _cost, ...fresh } = answer
            if (alive.current) {
              accept(fresh)
              setStacks([], [])
            }
          }
          return { ok: true, report: answer.report }
        } catch (cause) {
          const conflict = cause instanceof ApiError && cause.code === 'book.draftConflict'
          if (conflict && alive.current) {
            setStacks([], [])
            setChangedElsewhere((n) => n + 1)
            await read(false)
          }
          return { ok: false, message: fail(cause), conflict }
        } finally {
          if (alive.current) setSaving((n) => n - 1)
        }
      }),
    [api, slug, enqueue, accept, read, fail, setStacks],
  )

  const typing = useRef(new Map<string, { edit: BookEdit; seq: number; timer: number }>())
  // The last thing said about each text: the answer to an older writing of it says nothing of this one.
  const latest = useRef(new Map<string, number>())
  const [failures, setFailures] = useState<
    Readonly<Record<string, { readonly edit: BookEdit; readonly message: string }>>
  >({})
  const [lost, setLost] = useState({ count: 0, message: '' })
  const renew = useCallback((key: string): number => {
    const seq = (latest.current.get(key) ?? 0) + 1
    latest.current.set(key, seq)
    return seq
  }, [])
  const forget = useCallback((key: string) => {
    setFailures((current) => {
      if (current[key] === undefined) return current
      const { [key]: _gone, ...rest } = current
      return rest
    })
  }, [])
  const write = useCallback(
    (key: string, edit: BookEdit, seq: number): void => {
      void apply(edit).then((result) => {
        if (!alive.current || latest.current.get(key) !== seq) return
        if (result.ok) forget(key)
        else if (result.gone === true) {
          forget(key)
          setLost(({ count }) => ({ count: count + 1, message: result.message }))
        } else {
          setFailures((current) => ({ ...current, [key]: { edit, message: result.message } }))
        }
      })
    },
    [apply, forget],
  )
  const type = useCallback(
    (key: string, edit: BookEdit) => {
      const waiting = typing.current.get(key)
      if (waiting !== undefined) window.clearTimeout(waiting.timer)
      const seq = renew(key)
      keys.current += 1
      // A text already in failure follows the keys: what is unsaved is what the field holds.
      setFailures((current) => {
        const failed = current[key]
        return failed === undefined ? current : { ...current, [key]: { ...failed, edit } }
      })
      const timer = window.setTimeout(() => {
        typing.current.delete(key)
        write(key, edit, seq)
      }, BOOK_DRAFT_TEXT_MS)
      typing.current.set(key, { edit, seq, timer })
    },
    [renew, write],
  )
  const cancelTyping = useCallback(
    (key: string) => {
      const waiting = typing.current.get(key)
      if (waiting !== undefined) window.clearTimeout(waiting.timer)
      typing.current.delete(key)
      renew(key)
      forget(key)
    },
    [renew, forget],
  )
  const flushTyping = useCallback(() => {
    const waiting = [...typing.current]
    typing.current.clear()
    for (const [key, { edit, seq, timer }] of waiting) {
      window.clearTimeout(timer)
      write(key, edit, seq)
    }
  }, [write])
  const retryUnsaved = useCallback(() => {
    for (const [key, { edit }] of Object.entries(failures)) {
      // A newer text is waiting for the end of the typing: it writes itself.
      if (!typing.current.has(key)) write(key, edit, renew(key))
    }
  }, [failures, write, renew])

  // A page of text that is gone (an undo, another screen) has nothing left to save.
  const unsaved = useMemo(() => {
    const left = Object.values(failures).filter(
      ({ edit }) =>
        edit.op !== 'setTextPage' ||
        draft?.edits.textPages.some((page) => page.id === edit.id) !== false,
    )
    const first = left[0]
    return first === undefined
      ? null
      : { message: first.message, edits: left.map((failure) => failure.edit) }
  }, [failures, draft])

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
            setFailures({})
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
    empty: preview !== null && preview.value === null,
    settled: preview !== null && draft !== null && preview.revision === draft.revision,
    error,
    saving: saving > 0,
    changedElsewhere,
    canUndo: depth.undo > 0,
    canRedo: depth.redo > 0,
    undoTop: depth.top,
    unsaved,
    lost,
    retryUnsaved,
    apply,
    undo,
    redo,
    reload,
    moreTray,
    recompose,
    type,
    cancelTyping,
    flushTyping,
    discard,
  }
}
