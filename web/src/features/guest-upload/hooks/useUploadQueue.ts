import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { ApiError, isAbortError } from '../../../lib/http'
import { messageForCode, type UiText } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { isUnreadSend, shouldQueue } from '../../../lib/offline/outboxPolicy'
import { busyWaitMs, NO_BUSY_WAITS, pauseFor, type BusyWaits } from './busyWait'
import { downscaleImage } from './downscaleImage'
import { pressProgress, summarizeBatch, type BatchSummary } from './queueBatch'
import type { UploadResponse } from '../../../lib/api/dto'
import type { DrainReport } from '../../../lib/offline/drainOutbox'
import type { OutboxHandOff } from '../../../lib/offline/outbox'

/**
 * The upload queue: the one piece of state this feature genuinely owns.
 *
 * It is view-state, not a rule. Whether a file is an acceptable photo, how large it
 * may be and how many a guest may send are all the server's answers — the queue only
 * decides what the guest can see and press while those answers are on their way.
 */

export type UploadItemState =
  | 'pending'
  | 'preparing'
  | 'uploading'
  | 'done'
  /** Success, not failure: the same bytes are already in this event. */
  | 'duplicate'
  /**
   * Not failure either: the photo is on the device and will go up by itself.
   *
   * This is the state 1.0 and early 2.0 had no word for. A dropped connection left a
   * row saying "Échec" with a button, which only helps a guest still looking at their
   * phone — and at 21:30 at a wedding they are not.
   */
  | 'queued'
  | 'failed'

export interface UploadItem {
  readonly id: string
  readonly file: File
  readonly previewUrl: string
  readonly state: UploadItemState
  /** 0-100, from the transport's upload progress events. */
  readonly progress: number
  /** A sentence in the language on screen when it failed, ready to render. `null` while nothing has failed. */
  readonly error: string | null
  readonly photoId: string | null
  /** Whether offering "Réessayer" would be honest. A client fault fails again. */
  readonly retryable: boolean
  /** The outbox entry holding these bytes, while the row is `queued`. */
  readonly outboxId: string | null
  /**
   * The mission that was selected when the guest picked this photo, `null` for none.
   *
   * Captured per row, never per batch: a guest who picks one photo for mission A and the next for
   * mission B must see each photo land on its own mission. Kept for the retries and the outbox.
   */
  readonly missionId: string | null
  /**
   * The caption of the batch this photo was sent in, set when the guest presses "Envoyer".
   *
   * Per row for the reason the mission is: a retry pressed after a later batch went out must
   * still carry the words this photo was first sent with, not the latest batch's.
   */
  readonly caption: string | null
  /** The challenge (spec 18) of the batch this photo was sent in, kept on the row like the caption. */
  readonly challengeId: string | null
}

/**
 * The half of {@link useOutbox} this hook needs.
 *
 * Narrowed on purpose: the queue stores a photo, forgets one, says whether storing is possible
 * and registers what it owes for the hand-over on leaving. It has no business draining, counting
 * or closing anything.
 */
export interface UploadOutbox {
  readonly ready: boolean
  readonly enqueue: (
    file: File,
    caption: string | null,
    missionId: string | null,
    challengeId?: string | null,
  ) => Promise<string | null>
  readonly discard: (entryId: string) => Promise<void>
  /**
   * Where the queue registers what it still owes the server, for the outbox to keep if the
   * guest leaves the screen mid-send (INV-1). Optional: an outbox that does not offer it
   * leaves the queue exactly as it was, cancelling on unmount.
   */
  readonly keepOnLeave?: (provider: (() => readonly OutboxHandOff[]) | null) => void
}

/** What a run of the queue ended with, for the screen to decide what to clear. */
export interface SettledOutcome {
  /**
   * Every row is in the event or safely stored on the phone (`done`, `duplicate` or `queued`),
   * and there is at least one: nothing failed and nothing is still to send. The one moment the
   * caption of the batch has done its job. A single failure keeps it `false`, because the retry
   * sends the same caption again and the guest must still see it.
   */
  readonly allSent: boolean
  /**
   * The caption this batch was sent with (`null` for none), as it was when the guest pressed
   * "Envoyer". The field stays editable while the photos go, so what it holds now may be what the
   * guest has since written for the next ones: the screen clears it only if it still says this.
   */
  readonly caption: string | null
}

export interface UploadQueueOptions {
  readonly slug: string
  /**
   * Shrinks a photo before it goes up. Injected because jsdom has no canvas, which is
   * the only reason this hook can be tested at all; the default is the real thing.
   */
  readonly resize?: (file: File) => Promise<File>
  /**
   * Waits before a photo is sent again after a `429` (see `busyWait.ts`), rejecting with an
   * `AbortError` when the signal aborts. Injected so a test does not sit through real seconds;
   * the default is the real timer.
   */
  readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>
  /** Called when a batch has finished, whatever the outcome, and says how it went. */
  readonly onSettled?: (outcome: SettledOutcome) => void
  /**
   * Where a photo goes when the network will not take it. Absent — the kill switch is
   * off, or the store never opened — and the queue reports failures exactly as it did
   * before the outbox existed.
   */
  readonly outbox?: UploadOutbox
}

export interface UploadQueue {
  readonly items: readonly UploadItem[]
  /** Whether the rows are finished and all of them arrived, and the counts. See `summarizeBatch`. */
  readonly batch: BatchSummary
  readonly sending: boolean
  /** How many photos a press of "Envoyer" would actually send. */
  readonly sendableCount: number
  /**
   * How far the photos of the last press have gone, 0 to 1, while it is being sent; `null` when
   * nothing is. See `pressProgress`.
   */
  readonly sendProgress: number | null
  /** Adds photos, each carrying `missionId`: the mission selected at the moment they were picked. */
  readonly add: (files: readonly File[], missionId?: string | null) => void
  readonly remove: (id: string) => void
  /** Drops every row that has arrived, as picking the next photos would. Never one that has not. */
  readonly clearSettled: () => void
  readonly retry: (id: string) => void
  readonly send: (caption: string | null, challengeId?: string | null) => void
  /**
   * Reconciles the rows with what a drain just did.
   *
   * By entry id rather than by count: the outbox may hold photos from an earlier visit
   * that no row on this screen represents, and marking the wrong row "Envoyée" is the
   * one lie this surface must not tell.
   */
  readonly settle: (report: DrainReport) => void
}

/**
 * Why a row failed, in the words of a guest sending a photo. `event.notFound` is worded for a
 * code that opens nothing; here the guest typed none, and the evening is no longer served.
 */
const rowReason = (code: string | undefined, t: UiText): string =>
  code === 'event.notFound' ? t.upload.rowUnavailable : messageForCode(code, t)

const SETTLED: readonly UploadItemState[] = ['done', 'duplicate']

/** A row that no longer needs the caption: in the event, or kept on the phone to be sent. */
const SENT: readonly UploadItemState[] = ['done', 'duplicate', 'queued']

/** The rows still owed something, with the previews of the arrived ones let go of. */
const withoutSettled = (items: readonly UploadItem[]): readonly UploadItem[] =>
  items.filter((item) => {
    if (!SETTLED.includes(item.state)) return true
    URL.revokeObjectURL(item.previewUrl)
    return false
  })

export const useUploadQueue = (options: UploadQueueOptions): UploadQueue => {
  const { slug, resize = downscaleImage, pause = pauseFor, onSettled, outbox } = options
  const keepOnLeave = outbox?.keepOnLeave
  const t = useTranslations()
  const api = useApi()

  const [items, setItems] = useState<readonly UploadItem[]>([])
  const [sending, setSending] = useState(false)
  /** The rows the last press of "Envoyer" sent: what its progress is measured over. */
  const [pressed, setPressed] = useState<readonly string[]>([])

  /**
   * The queue, mirrored outside React state.
   *
   * The sequential runner has to read the queue as it is *now* — after a progress
   * event, after the guest removed the next photo in line — and a closure over the
   * rendered `items` is a snapshot of the past. One writer keeps the two from
   * drifting.
   */
  const itemsRef = useRef<readonly UploadItem[]>([])
  const controllers = useRef(new Map<string, AbortController>())
  const running = useRef(false)
  /**
   * The photos of the runs in progress that have not finished, by row id.
   *
   * What separates a photo the guest pressed "Envoyer" for from one they only picked: both are
   * `pending`, and only the first is owed to the server. Leaving the screen hands the first kind
   * to the outbox and drops the second, which the guest never asked to send.
   */
  const owed = useRef(new Set<string>())
  /**
   * The rows whose bytes are being written to the outbox right now, by row id.
   *
   * Such a row is still `preparing` or `uploading` and still in `owed` until the write lands, so
   * a guest leaving at that moment would have it handed over a second time: the outbox would hold
   * the photo twice and the wall would show it twice. The write itself is kept alive by the outbox
   * (it holds the store open for it), so the hand-over has nothing to add for these rows.
   */
  const storing = useRef(new Set<string>())
  /**
   * The shrunk bytes of a row, from the moment they exist until its attempt is over.
   *
   * What `useOutbox.keepOnLeave` writes if the screen unmounts mid-send. A local variable of
   * `uploadOne` would be out of reach at that moment, and the abort that the unmount triggers
   * ends the attempt, so the bytes are copied here before the first await after they are made.
   */
  const prepared = useRef(new Map<string, File>())
  /**
   * The caption of the last batch sent, for `onSettled` alone: it tells the screen which words to
   * keep or clear. What a photo itself is sent with is on its row, never here.
   */
  const lastCaption = useRef<string | null>(null)
  /**
   * The rows whose "Réessayer" was pressed while a run was in progress, sent when it ends.
   *
   * `run` returns at once when another is going, so a retry pressed during a send would leave its
   * row reading "En attente" with nothing left to send it.
   */
  const retryAfterRun = useRef<string[]>([])
  const lastId = useRef(0)
  /** What the current run has waited on a full box (see `busyWait.ts`). Cleared per run. */
  const busyWaits = useRef<BusyWaits>(NO_BUSY_WAITS)

  const commit = useCallback((next: readonly UploadItem[]) => {
    itemsRef.current = next
    setItems(next)
  }, [])

  const patch = useCallback(
    (id: string, changes: Partial<UploadItem>) => {
      commit(itemsRef.current.map((item) => (item.id === id ? { ...item, ...changes } : item)))
    },
    [commit],
  )

  const add = useCallback(
    (files: readonly File[], missionId: string | null = null) => {
      const arrived = files.map((file): UploadItem => {
        lastId.current += 1
        return {
          id: `upload-${lastId.current}`,
          file,
          previewUrl: URL.createObjectURL(file),
          state: 'pending',
          progress: 0,
          error: null,
          photoId: null,
          retryable: false,
          outboxId: null,
          missionId,
          caption: null,
          challengeId: null,
        }
      })

      // A photo that arrived is listed under "Vos envois" now, so leaving it here
      // would report it twice — and would shift every `upload-item-<n>` that the
      // guest and the e2e suite read positionally.
      commit([...withoutSettled(itemsRef.current), ...arrived])
    },
    [commit],
  )

  const clearSettled = useCallback(() => {
    commit(withoutSettled(itemsRef.current))
  }, [commit])

  const remove = useCallback(
    (id: string) => {
      // Aborted first: a removed row whose request kept running would spend the
      // guest's remaining bandwidth on a photo they just took back.
      controllers.current.get(id)?.abort()
      owed.current.delete(id)
      prepared.current.delete(id)
      retryAfterRun.current = retryAfterRun.current.filter((queued) => queued !== id)
      const target = itemsRef.current.find((item) => item.id === id)
      if (target !== undefined) {
        URL.revokeObjectURL(target.previewUrl)
        // A stored photo has to be forgotten as well as hidden. Removing only the row
        // would leave the bytes on the device, and the photo would appear on the wall
        // ten minutes later with nothing on screen to explain it.
        if (target.outboxId !== null) void outbox?.discard(target.outboxId)
      }
      commit(itemsRef.current.filter((item) => item.id !== id))
    },
    [commit, outbox],
  )

  /**
   * Hands a photo to the outbox and marks its row accordingly.
   *
   * Returns whether the outbox took it. It can refuse — the kill switch is off, the
   * store never opened, the browser is at its storage quota — and the caller must then
   * report the failure rather than promise a delivery nobody is left to make.
   *
   * One known limit, left in rather than papered over: a batch holds the `ready` it saw
   * when the guest pressed "Envoyer". A batch begun in the fraction of a second before
   * the database finishes opening therefore behaves as it did before the outbox existed
   * — an honest "Échec" with a retry button, not a silent loss. Reading through a ref
   * would close that window and is what `react-hooks/immutability` forbids here.
   */
  const storeForLater = useCallback(
    async (id: string, file: File): Promise<boolean> => {
      if (outbox === undefined || !outbox.ready) return false
      let entryId: string | null
      storing.current.add(id)
      try {
        const row = itemsRef.current.find((candidate) => candidate.id === id)
        entryId = await outbox.enqueue(
          file,
          row?.caption ?? null,
          row?.missionId ?? null,
          row?.challengeId ?? null,
        )
      } finally {
        storing.current.delete(id)
      }
      if (entryId === null) return false
      if (!itemsRef.current.some((candidate) => candidate.id === id)) return true
      patch(id, {
        state: 'queued',
        progress: 0,
        error: null,
        retryable: false,
        outboxId: entryId,
      })
      return true
    },
    [outbox, patch],
  )

  const uploadOne = useCallback(
    async (id: string) => {
      const item = itemsRef.current.find((candidate) => candidate.id === id)
      if (item === undefined) return

      patch(id, { state: 'preparing', progress: 0, error: null, retryable: false })
      // `resize` contracts never to lose a photo, but a rejected promise here would
      // leave the row stuck on "Préparation" for the rest of the evening.
      const shrunk = await resize(item.file).catch(() => item.file)
      if (!itemsRef.current.some((candidate) => candidate.id === id)) return
      prepared.current.set(id, shrunk)

      // Nothing to gain from an upload the browser already knows cannot leave the
      // device: the photo goes straight to the outbox, and the guest gets an honest
      // "en attente du réseau" instead of watching a progress bar fail.
      if (!navigator.onLine && (await storeForLater(id, shrunk))) {
        // The outbox holds the bytes now; the early return skips the `finally` below.
        prepared.current.delete(id)
        return
      }

      const controller = new AbortController()
      controllers.current.set(id, controller)
      patch(id, { state: 'uploading', progress: 0 })

      try {
        const send = () =>
          api.uploadPhotos(slug, {
            files: [shrunk],
            caption: item.caption,
            missionId: item.missionId,
            challengeId: item.challengeId,
            onProgress: (progress) => patch(id, { progress: progress.percent }),
            signal: controller.signal,
          })
        // A `429` is the box asking for a moment (every upload slot of the event is held,
        // often by a clip still leaving a phone), not a verdict on this photo: the row waits
        // its turn and goes again, and only a box that stays full past `BUSY_PATIENCE_MS`
        // reaches the guest. The wait is on this row's controller, so taking the photo back
        // or leaving the screen ends it like it ends a request. What was waited is the run's,
        // not the row's (`busyWaits`): the photos after one that gave up try once, not wait
        // two more minutes each against the same full box.
        let response: UploadResponse | undefined
        while (response === undefined) {
          try {
            response = await send()
          } catch (cause) {
            const wait = busyWaitMs(cause, busyWaits.current)
            if (wait === null) throw cause
            patch(id, { progress: 0 })
            await pause(wait, controller.signal)
            busyWaits.current = {
              attempts: busyWaits.current.attempts + 1,
              waitedMs: busyWaits.current.waitedMs + wait,
            }
          }
        }
        // Through: the box has room again, and the next wait starts from the first rung.
        busyWaits.current = NO_BUSY_WAITS

        const outcome = response.results[0]
        if (outcome === undefined) {
          patch(id, { state: 'failed', progress: 0, error: t.errors.unknown, retryable: true })
          return
        }
        if (outcome.status === 'rejected') {
          // The server judged the file itself: an unsupported format, too many pixels.
          // The same bytes fail the same way, so no retry is offered for it.
          patch(id, { state: 'failed', error: rowReason(outcome.code, t), retryable: false })
          return
        }
        patch(id, {
          state: outcome.status === 'duplicate' ? 'duplicate' : 'done',
          progress: 100,
          photoId: outcome.photoId,
          error: null,
          retryable: false,
        })
      } catch (cause) {
        // An abort is this hook's own doing — the guest removed the row, or the screen
        // unmounted — and in both cases there is no row left to report it on.
        if (isAbortError(cause)) return

        // A dropped connection or a server that could not answer is not this photo's
        // fault, so it is kept rather than reported. This is the whole feature: the
        // photo now arrives whether or not the guest is still looking at their phone.
        const status = cause instanceof ApiError ? cause.status : 0
        const unread = isUnreadSend(cause)
        if ((shouldQueue(status) || unread) && (await storeForLater(id, shrunk))) return

        patch(id, {
          state: 'failed',
          progress: 0,
          error: rowReason(cause instanceof ApiError ? cause.code : undefined, t),
          // A dropped connection is worth another press. A request the server refused
          // on its merits is not: it fails identically the second time.
          retryable: unread || !(cause instanceof ApiError && cause.isClientFault),
        })
      } finally {
        controllers.current.delete(id)
        prepared.current.delete(id)
      }
    },
    [api, patch, pause, resize, slug, storeForLater, t],
  )

  const run = useCallback(
    async (ids: readonly string[]) => {
      if (running.current || ids.length === 0) return
      running.current = true
      busyWaits.current = NO_BUSY_WAITS
      setSending(true)
      try {
        // A retry pressed while this run was going had nowhere to start: it joins the run, as
        // another pass once the rows in hand are done.
        let batch = ids
        while (batch.length > 0) {
          for (const id of batch) owed.current.add(id)
          // One at a time, deliberately. Four parallel uploads on a saturated venue
          // Wi-Fi finish later than four in a row, and they turn every progress bar
          // into a guess rather than a measurement.
          for (const id of batch) {
            await uploadOne(id)
            owed.current.delete(id)
          }
          batch = retryAfterRun.current.splice(0)
        }
      } finally {
        // Whatever is left in line when the run ends abnormally is not sent behind the guest's back.
        retryAfterRun.current = []
        running.current = false
        setSending(false)
        // Read from the mirror: the rendered `items` is a snapshot of the past.
        const rows = itemsRef.current
        onSettled?.({
          allSent: rows.length > 0 && rows.every((item) => SENT.includes(item.state)),
          caption: lastCaption.current,
        })
      }
    },
    [onSettled, uploadOne],
  )

  const send = useCallback(
    (batchCaption: string | null, batchChallenge: string | null = null) => {
      // One caption for the batch, kept for the retries: a guest who wrote one and then
      // lost the connection must not lose it. The mission is not here: each row carries
      // the one that was selected when it was picked.
      lastCaption.current = batchCaption
      // Not the rows a retry has already put in line: they keep the words they were first sent with.
      const ids = itemsRef.current
        .filter((item) => item.state === 'pending' && !retryAfterRun.current.includes(item.id))
        .map((item) => item.id)
      setPressed(ids)
      commit(
        itemsRef.current.map((item) =>
          ids.includes(item.id)
            ? { ...item, caption: batchCaption, challengeId: batchChallenge }
            : item,
        ),
      )
      void run(ids)
    },
    [commit, run],
  )

  const retry = useCallback(
    (id: string) => {
      patch(id, { state: 'pending', progress: 0, error: null, retryable: false, outboxId: null })
      if (running.current) retryAfterRun.current.push(id)
      else void run([id])
    },
    [patch, run],
  )

  const settle = useCallback(
    (report: DrainReport) => {
      const sent = new Set(report.sent)
      const discarded = new Set(report.discarded)
      commit(
        itemsRef.current.map((item): UploadItem => {
          if (item.outboxId === null) return item
          if (sent.has(item.outboxId)) {
            return { ...item, state: 'done', progress: 100, error: null, outboxId: null }
          }
          if (discarded.has(item.outboxId)) {
            // Dropped by the outbox: expired, out of attempts, or refused on its
            // merits. Offering a retry would be dishonest for the third case and
            // pointless for the first two, so the row says so and stops.
            return {
              ...item,
              state: 'failed',
              progress: 0,
              error: t.upload.itemExpiredHint,
              retryable: false,
              outboxId: null,
            }
          }
          return item
        }),
      )
    },
    [commit, t],
  )

  /**
   * What the outbox keeps if the guest leaves while photos are on their way (INV-1).
   *
   * Taken at the moment of leaving and not before: a row that has since arrived is no longer owed.
   * The bytes and the caption are snapshotted here, because the abort the unmount triggers is
   * about to end every attempt and clear what they hold. A row whose bytes are not ready yet
   * (`pending`, or still `preparing`) is shrunk by the hand-over itself, with the same `resize`.
   * What is *not* handed over: a photo the guest picked and never pressed "Envoyer" for, a row
   * that already failed (it says so, with its retry, and the guest chose to leave it), a `queued`
   * row, which the outbox already holds, and a row whose write to the outbox is in flight, which
   * is about to be held and must not be written twice. None of the first three is in `owed`: a
   * row leaves it the moment its attempt ends, whatever the attempt ended with.
   */
  const handOff = useCallback((): readonly OutboxHandOff[] => {
    return itemsRef.current
      .filter((item) => owed.current.has(item.id) && !storing.current.has(item.id))
      .map((item): OutboxHandOff => {
        const ready = prepared.current.get(item.id)
        return {
          file: () =>
            ready === undefined ? resize(item.file).catch(() => item.file) : Promise.resolve(ready),
          caption: item.caption,
          missionId: item.missionId,
          challengeId: item.challengeId,
        }
      })
  }, [resize])

  useEffect(() => {
    keepOnLeave?.(handOff)
    return () => keepOnLeave?.(null)
  }, [keepOnLeave, handOff])

  useEffect(() => {
    const inFlight = controllers.current
    return () => {
      for (const controller of inFlight.values()) controller.abort()
      inFlight.clear()
      // Thirty photos selected is thirty full-resolution bitmaps pinned in memory
      // until the tab closes. 1.0 revoked none of them.
      for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl)
      itemsRef.current = []
    }
  }, [])

  const batch = useMemo(() => summarizeBatch(items), [items])
  const sendProgress = useMemo(
    () => (sending ? pressProgress(items, pressed) : null),
    [sending, items, pressed],
  )

  return {
    items,
    batch,
    sending,
    sendableCount: items.filter((item) => item.state === 'pending').length,
    sendProgress,
    add,
    remove,
    clearSettled,
    retry,
    send,
    settle,
  }
}
