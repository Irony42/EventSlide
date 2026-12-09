import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClipWorker, type ClipWorkerDeps } from './clipWorker'
import { FakeClock } from '../application/testing/fakeClock'
import { RecordingEventBus } from '../application/testing/recordingEventBus'
import { asClipJobId, asEventId, asGuestbookEntryId, asPhotoId } from '../domain/shared/ids'
import { DomainError } from '../domain/shared/errors'
import { ok, type Result } from '../domain/shared/result'
import { CapturingLogger } from '../application/testing/capturingLogger'
import type { RecoverClipJobsReport } from '../application/usecases/clips/recoverClipJobs'
import type { TranscodeNextClipOutcome } from '../application/usecases/clips/transcodeNextClip'
import type { TranscodeNextReelOutcome } from '../application/usecases/highlights/transcodeNextReel'
import type { TranscodeNextVoiceOutcome } from '../application/usecases/guestbook/transcodeNextVoice'

/**
 * The drain loop, driven from a test.
 *
 * `src/main` is excluded from the coverage gates — it is wiring, and the gate would only
 * measure how much of `container.ts` a test happened to execute. That exclusion is
 * exactly why this file is explicit: nothing else fails if the worker stops draining,
 * runs two encoders at once, never recovers a job a crash left behind, or holds the
 * process open at `docker stop`. The symptom of the first is a guest watching "en cours
 * de traitement" for the rest of the evening.
 *
 * What a pass decides — which failures come back, how long the backoff is, whether a clip
 * fits the quota — is `transcodeNextClip`'s own tests' business. This asserts only what
 * the composition root adds around it.
 */

const INTERVAL_MS = 15_000
const AT = new Date('2026-09-11T20:00:00.000Z')

const EVENT = asEventId('evt-wedding')

const transcoded = (id: string): TranscodeNextClipOutcome => ({
  kind: 'transcoded',
  clipJobId: asClipJobId(id),
  eventId: EVENT,
  photoId: asPhotoId(`${id}-photo`),
  recovered: false,
})

const failed = (id: string): TranscodeNextClipOutcome => ({
  kind: 'failed',
  clipJobId: asClipJobId(id),
  eventId: EVENT,
  code: 'clip.noVideoStream',
  willRetry: false,
})

const IDLE: TranscodeNextClipOutcome = { kind: 'idle' }

/**
 * A queue as a list of outcomes, handed out one at a time and `idle` once it is empty.
 *
 * `calls` is what the overlap assertions read: two drains running at once would take two
 * jobs from it at once, which is the single thing this module exists to prevent.
 */
const queueOf = (...outcomes: readonly TranscodeNextClipOutcome[]) => {
  const pending = [...outcomes]
  const state = {
    calls: 0,
    take: async (): Promise<Result<TranscodeNextClipOutcome, DomainError>> => {
      state.calls += 1
      return ok(pending.shift() ?? IDLE)
    },
  }
  return state
}

const noRecovery = async (): Promise<RecoverClipJobsReport> => ({ requeued: 0, abandoned: 0 })

const build = (overrides: Partial<ClipWorkerDeps> = {}) => {
  const clock = new FakeClock(AT)
  const bus = new RecordingEventBus()
  const logger = new CapturingLogger()
  const { lines } = logger

  const worker = createClipWorker({
    transcodeNext: async () => ok(IDLE),
    recover: noRecovery,
    bus,
    logger,
    clock,
    intervalMs: INTERVAL_MS,
    ...overrides,
  })

  return { worker, bus, clock, lines }
}

describe('clipWorker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('runOnce', () => {
    it('drains the queue rather than taking one clip per pass', async () => {
      // Ten guests filming the first dance is the normal case, and one clip per interval
      // is a queue that never empties.
      const queue = queueOf(transcoded('a'), transcoded('b'), transcoded('c'))
      const { worker } = build({ transcodeNext: queue.take })

      const outcome = await worker.runOnce()

      expect(outcome.status).toBe('completed')
      expect(outcome.status === 'completed' && outcome.report).toEqual({
        transcoded: 3,
        voices: 0,
        failed: 0,
        rendered: 0,
      })
    })

    it('stops as soon as nothing is due, without a spin', async () => {
      const queue = queueOf(transcoded('a'))
      const { worker } = build({ transcodeNext: queue.take })

      await worker.runOnce()

      // One taking the clip, one learning the queue is empty. Never more.
      expect(queue.calls).toBe(2)
    })

    it('counts what failed as well as what landed', async () => {
      const queue = queueOf(transcoded('a'), failed('b'))
      const { worker } = build({ transcodeNext: queue.take })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report).toEqual({
        transcoded: 1,
        voices: 0,
        failed: 1,
        rendered: 0,
      })
    })

    it('answers an empty queue without saying anything', async () => {
      // Every fifteen seconds, all evening. "Nothing was due" is not news.
      const { worker, lines } = build()

      await worker.runOnce()

      expect(lines).toEqual([])
    })

    it('never runs two drains at once', async () => {
      // Two drains would each claim a job — the claim is atomic, so they would not fight
      // over one — and then run two encoders on a box whose whole design assumes one.
      let release: (() => void) | undefined
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      let calls = 0
      const { worker } = build({
        transcodeNext: async () => {
          calls += 1
          await held
          return ok(IDLE)
        },
      })

      const first = worker.runOnce()
      const second = await worker.runOnce()

      expect(second.status).toBe('skipped')
      expect(calls).toBe(1)
      release?.()
      await first
    })

    it('runs again once the previous drain has finished', async () => {
      const queue = queueOf(transcoded('a'))
      const { worker } = build({ transcodeNext: queue.take })

      await worker.runOnce()
      const second = await worker.runOnce()

      expect(second.status).toBe('completed')
    })

    it('survives a pass that rejects, rather than taking the process down', async () => {
      // A timer callback that rejected would be an unhandled rejection (logged and counted by
      // `shutdown.ts`, no longer fatal), a vaguer line than the pass's own error: the pass catches
      // and reports it itself, and one clip that could not be read costs a skipped drain.
      const { worker, lines } = build({
        transcodeNext: async () => {
          throw new Error('database is locked')
        },
      })

      const outcome = await worker.runOnce()

      expect(outcome.status).toBe('failed')
      expect(lines.some((line) => line.level === 'error')).toBe(true)
    })

    it('survives a pass that throws before it returns a promise', async () => {
      const { worker } = build({
        transcodeNext: (): never => {
          throw new Error('thrown synchronously')
        },
      })

      await expect(worker.runOnce()).resolves.toEqual(expect.objectContaining({ status: 'failed' }))
    })

    it('stops the drain when a pass answers with a refusal rather than an outcome', async () => {
      // A `Result` failure means a repository handed back something impossible. The next
      // pass meets the same row, so hammering it would fill a log instead of a queue.
      let calls = 0
      const { worker, lines } = build({
        transcodeNext: async () => {
          calls += 1
          return { ok: false as const, error: DomainError.conflict('clipJob.illegalTransition') }
        },
      })

      await worker.runOnce()

      expect(calls).toBe(1)
      expect(lines.some((line) => line.level === 'error')).toBe(true)
    })

    it('yields after a bounded number of clips, so shutdown can interrupt it', async () => {
      const queue = queueOf(
        ...Array.from({ length: 10 }, (_unused, index) => transcoded(`c${index}`)),
      )
      const { worker } = build({ transcodeNext: queue.take, maxPerDrain: 2 })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report.transcoded).toBe(2)
    })
  })

  describe('the highlight reel (spec 08)', () => {
    const rendered: TranscodeNextReelOutcome = { kind: 'rendered', eventId: EVENT }
    const stale: TranscodeNextReelOutcome = { kind: 'stale', eventId: EVENT }
    const reelFailed: TranscodeNextReelOutcome = {
      kind: 'failed',
      eventId: EVENT,
      code: 'reel.renderFailed',
      willRetry: true,
    }
    const reelQueue = (...outcomes: readonly TranscodeNextReelOutcome[]) => {
      const pending = [...outcomes]
      const state = {
        calls: 0,
        take: async (): Promise<Result<TranscodeNextReelOutcome, DomainError>> => {
          state.calls += 1
          return ok(pending.shift() ?? { kind: 'idle' })
        },
      }
      return state
    }

    it('makes a montage only when no clip is due, and looks at the clips again after each one', async () => {
      const order: string[] = []
      const clips = [transcoded('a'), IDLE, transcoded('b'), IDLE]
      const reels: TranscodeNextReelOutcome[] = [rendered, rendered]
      const { worker } = build({
        transcodeNext: async () => {
          order.push('clip')
          return ok(clips.shift() ?? IDLE)
        },
        transcodeNextReel: async () => {
          order.push('reel')
          return ok(reels.shift() ?? { kind: 'idle' })
        },
      })

      const outcome = await worker.runOnce()

      expect(order).toEqual(['clip', 'clip', 'reel', 'clip', 'clip', 'reel', 'clip', 'reel'])
      expect(outcome.status === 'completed' && outcome.report).toEqual({
        transcoded: 2,
        voices: 0,
        failed: 0,
        rendered: 2,
      })
    })

    it('counts a failed montage, and does not count a stale one as made', async () => {
      const reels = reelQueue(reelFailed, stale, rendered)
      const { worker } = build({ transcodeNextReel: reels.take })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report).toEqual({
        transcoded: 0,
        voices: 0,
        failed: 1,
        rendered: 1,
      })
    })

    it('stops the drain when a reel pass answers with a refusal', async () => {
      const { worker, lines } = build({
        transcodeNextReel: async () => ({ ok: false, error: DomainError.unexpected('reel.boom') }),
      })

      await worker.runOnce()

      expect(lines.some((line) => line.level === 'error')).toBe(true)
    })

    it('wakes on a queued montage, and recovers interrupted ones at start', async () => {
      const reels = reelQueue()
      const recoverReels = vi.fn(async () => ({ requeued: 0, cleaned: 0 }))
      const { worker, bus } = build({ transcodeNextReel: reels.take, recoverReels })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = reels.calls

      bus.publish({ type: 'reel.queued', eventId: EVENT })
      await vi.advanceTimersByTimeAsync(0)

      expect(recoverReels).toHaveBeenCalledTimes(1)
      expect(reels.calls).toBeGreaterThan(before)
      worker.stop()
    })

    it('is the clip worker it always was when no reel step is given', async () => {
      const queue = queueOf(transcoded('a'))
      const { worker } = build({ transcodeNext: queue.take })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report.rendered).toBe(0)
    })
  })

  describe('voice messages (spec 25)', () => {
    const voiceDone = (id: string): TranscodeNextVoiceOutcome => ({
      kind: 'transcoded',
      entryId: asGuestbookEntryId(id),
      eventId: EVENT,
    })
    const voiceFailed: TranscodeNextVoiceOutcome = {
      kind: 'failed',
      entryId: asGuestbookEntryId('x'),
      eventId: EVENT,
      code: 'voice.corrupt',
      willRetry: false,
    }
    const voiceRetired: TranscodeNextVoiceOutcome = {
      kind: 'retired',
      entryId: asGuestbookEntryId('x'),
      eventId: EVENT,
    }
    const voiceQueue = (...outcomes: readonly TranscodeNextVoiceOutcome[]) => {
      const pending = [...outcomes]
      const state = {
        calls: 0,
        take: async (): Promise<Result<TranscodeNextVoiceOutcome, DomainError>> => {
          state.calls += 1
          return ok(pending.shift() ?? { kind: 'idle' })
        },
      }
      return state
    }

    /** Both queues as ordered lists, and the order in which work was **done** (idle looks are not work). */
    const twoQueues = (
      voices: readonly TranscodeNextVoiceOutcome[],
      clips: readonly TranscodeNextClipOutcome[],
    ) => {
      const done: string[] = []
      const pendingVoices = [...voices]
      const pendingClips = [...clips]
      return {
        done,
        transcodeNextVoice: async (): Promise<Result<TranscodeNextVoiceOutcome, DomainError>> => {
          const next = pendingVoices.shift() ?? { kind: 'idle' as const }
          if (next.kind !== 'idle') done.push('voice')
          return ok(next)
        },
        transcodeNext: async (): Promise<Result<TranscodeNextClipOutcome, DomainError>> => {
          const next = pendingClips.shift() ?? IDLE
          if (next.kind !== 'idle') done.push('clip')
          return ok(next)
        },
      }
    }

    it('takes a voice first, then a clip, when both are due', async () => {
      const { done, ...steps } = twoQueues([voiceDone('a')], [transcoded('c1')])
      const { worker } = build(steps)

      await worker.runOnce()

      expect(done).toEqual(['voice', 'clip'])
    })

    it('does not let a burst of voices hold a clip back by more than one voice', async () => {
      // Sixty people sending at the end of a meal, and a clip among them: the clip waits for
      // one voice, not for the sixty. maxPerDrain cannot promise that, it restarts every drain.
      const burst = Array.from({ length: 6 }, (_, n) => voiceDone(`v${n}`))
      const { done, ...steps } = twoQueues(burst, [transcoded('c1')])
      const { worker } = build(steps)

      await worker.runOnce()

      expect(done.slice(0, 2)).toEqual(['voice', 'clip'])
      expect(done.filter((step) => step === 'voice')).toHaveLength(6)
    })

    it('does not let a burst of clips starve the voices either', async () => {
      const clips = Array.from({ length: 4 }, (_, n) => transcoded(`c${n}`))
      const { done, ...steps } = twoQueues([voiceDone('v1'), voiceDone('v2')], clips)
      const { worker } = build(steps)

      await worker.runOnce()

      expect(done).toEqual(['voice', 'clip', 'voice', 'clip', 'clip', 'clip'])
    })

    it('carries on with the other queue at once when the one it asked has nothing due', async () => {
      const { done, ...steps } = twoQueues([voiceDone('v1'), voiceDone('v2'), voiceDone('v3')], [])
      const { worker } = build(steps)

      await worker.runOnce()

      expect(done).toEqual(['voice', 'voice', 'voice'])
    })

    it('makes a montage only once both the voices and the clips are empty', async () => {
      const order: string[] = []
      const voices = [voiceDone('v1')]
      const clips = [transcoded('c1')]
      const { worker } = build({
        transcodeNextVoice: async () => {
          const next = voices.shift() ?? { kind: 'idle' as const }
          if (next.kind !== 'idle') order.push('voice')
          return ok(next)
        },
        transcodeNext: async () => {
          const next = clips.shift() ?? IDLE
          if (next.kind !== 'idle') order.push('clip')
          return ok(next)
        },
        transcodeNextReel: async () => {
          order.push('reel')
          return ok({ kind: 'idle' })
        },
      })

      await worker.runOnce()

      expect(order).toEqual(['voice', 'clip', 'reel'])
    })

    it('counts the voices made, counts a failed one as failed, and counts an erased one as nothing', async () => {
      const voices = voiceQueue(voiceDone('a'), voiceFailed, voiceRetired, voiceDone('b'))
      const { worker } = build({ transcodeNextVoice: voices.take })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report).toEqual({
        transcoded: 0,
        voices: 2,
        failed: 1,
        rendered: 0,
      })
    })

    it('stops the drain when a voice pass answers with a refusal rather than an outcome', async () => {
      const { worker, lines } = build({
        transcodeNextVoice: async () => ({
          ok: false,
          error: DomainError.unexpected('voice.boom'),
        }),
      })

      await worker.runOnce()

      expect(lines.some((line) => line.level === 'error')).toBe(true)
    })

    it('wakes on a staged voice message rather than waiting for the next tick', async () => {
      const voices = voiceQueue()
      const { worker, bus } = build({ transcodeNextVoice: voices.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = voices.calls

      bus.publish({ type: 'voice.queued', eventId: EVENT })
      await vi.advanceTimersByTimeAsync(0)

      expect(voices.calls).toBeGreaterThan(before)
      worker.stop()
    })

    it('does not wake on the console signal: a voice that became ready is not work', async () => {
      const voices = voiceQueue()
      const { worker, bus } = build({ transcodeNextVoice: voices.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = voices.calls

      bus.publish({ type: 'guestbook.voice', eventId: EVENT })
      await vi.advanceTimersByTimeAsync(0)

      expect(voices.calls).toBe(before)
      worker.stop()
    })

    it('recovers interrupted voice messages at start, even when recovering the clips fails', async () => {
      const recoverVoices = vi.fn(async () => ({ requeued: 1, abandoned: 0 }))
      const { worker, lines } = build({
        recover: async () => {
          throw new Error('database is locked')
        },
        recoverVoices,
        transcodeNextVoice: voiceQueue().take,
      })

      worker.start()
      await vi.advanceTimersByTimeAsync(0)

      expect(recoverVoices).toHaveBeenCalledTimes(1)
      expect(lines.some((line) => line.level === 'error')).toBe(true)
      worker.stop()
    })

    it('is the clip worker it always was when no voice step is given', async () => {
      const queue = queueOf(transcoded('a'))
      const { worker } = build({ transcodeNext: queue.take })

      const outcome = await worker.runOnce()

      expect(outcome.status === 'completed' && outcome.report.voices).toBe(0)
    })
  })

  describe('start', () => {
    it('recovers interrupted jobs and drains immediately, not one interval from now', async () => {
      // The opposite of the two sweeps, deliberately: a restart that leaves a guest's
      // clip in a queue for an interval has lost their clip for that long, and a row
      // still marked `running` is invisible to everything until this puts it back.
      const recovered: string[] = []
      const queue = queueOf(transcoded('a'))
      const { worker } = build({
        transcodeNext: queue.take,
        recover: async () => {
          recovered.push('recovered')
          return { requeued: 1, abandoned: 0 }
        },
      })

      worker.start()
      await vi.advanceTimersByTimeAsync(0)

      expect(recovered).toEqual(['recovered'])
      expect(queue.calls).toBeGreaterThan(0)
      worker.stop()
    })

    it('drains anyway when recovery itself fails', async () => {
      // An unrecovered job is picked up at the next boot; refusing to start the worker
      // over it would strand every *new* clip as well.
      const queue = queueOf(transcoded('a'))
      const { worker, lines } = build({
        transcodeNext: queue.take,
        recover: async () => {
          throw new Error('database is locked')
        },
      })

      worker.start()
      await vi.advanceTimersByTimeAsync(0)

      expect(lines.some((line) => line.level === 'error')).toBe(true)
      expect(queue.calls).toBeGreaterThan(0)
      worker.stop()
    })

    it('wakes on a staged clip rather than waiting for the next tick', async () => {
      // A clip uploaded at 22:03 must not wait for a timer sized for an idle evening.
      const queue = queueOf(transcoded('a'))
      const { worker, bus } = build({ transcodeNext: queue.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = queue.calls

      bus.publish({ type: 'clip.queued', eventId: EVENT, clipJobId: asClipJobId('a') })
      await vi.advanceTimersByTimeAsync(0)

      expect(queue.calls).toBeGreaterThan(before)
      worker.stop()
    })

    it('ignores every other fact on the bus', async () => {
      const queue = queueOf()
      const { worker, bus } = build({ transcodeNext: queue.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = queue.calls

      bus.publish({ type: 'photo.uploaded', eventId: EVENT, photoId: asPhotoId('p1') })
      await vi.advanceTimersByTimeAsync(0)

      expect(queue.calls).toBe(before)
      worker.stop()
    })

    it('keeps draining on a tick, as the backstop for an announcement nobody heard', async () => {
      const queue = queueOf()
      const { worker } = build({ transcodeNext: queue.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = queue.calls

      await vi.advanceTimersByTimeAsync(INTERVAL_MS)

      expect(queue.calls).toBeGreaterThan(before)
      worker.stop()
    })

    it('is idempotent, so a second start leaves one timer and one subscription', async () => {
      // The observable half is the subscription: a second listener on the bus would be a
      // second drain attempt per upload, and `stop()` releases only the one it holds — so
      // the leak would outlive the worker.
      const queue = queueOf()
      const { worker, bus } = build({ transcodeNext: queue.take })

      worker.start()
      worker.start()
      await vi.advanceTimersByTimeAsync(0)

      expect(bus.globalSubscriberCount()).toBe(1)

      worker.stop()
      expect(bus.globalSubscriberCount()).toBe(0)
    })
  })

  describe('stop', () => {
    it('drains again when it is started after a stop, which the stopping flag would otherwise forbid', async () => {
      // `stop` raises a flag that makes a drain in flight break out of its loop; a restart has
      // to lower it, or the second life of the worker takes no clip at all.
      const queue = queueOf()
      const { worker, bus } = build({ transcodeNext: queue.take })
      worker.start()
      worker.stop()
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      const before = queue.calls

      bus.publish({ type: 'clip.queued', eventId: EVENT, clipJobId: asClipJobId('job-1') })
      await vi.advanceTimersByTimeAsync(0)

      expect(queue.calls).toBeGreaterThan(before)
      worker.stop()
    })

    it('stops the timer', async () => {
      const queue = queueOf()
      const { worker } = build({ transcodeNext: queue.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      worker.stop()
      const after = queue.calls

      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5)

      expect(queue.calls).toBe(after)
    })

    it('stops listening to the bus', async () => {
      const queue = queueOf()
      const { worker, bus } = build({ transcodeNext: queue.take })
      worker.start()
      await vi.advanceTimersByTimeAsync(0)
      worker.stop()
      const after = queue.calls

      bus.publish({ type: 'clip.queued', eventId: EVENT, clipJobId: asClipJobId('a') })
      await vi.advanceTimersByTimeAsync(0)

      expect(queue.calls).toBe(after)
      expect(bus.globalSubscriberCount()).toBe(0)
    })

    it('says so when a transcode was in flight, and does not wait for it', async () => {
      // Safe to abandon: the clip being encoded is `running`, so the next boot's recovery
      // puts it back. What is *not* left to chance is the encoder process itself, which
      // the transcoder's own `close()` kills from `container.dispose()`.
      let release: (() => void) | undefined
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      const { worker, lines } = build({
        transcodeNext: async () => {
          await held
          return ok(IDLE)
        },
      })

      const running = worker.runOnce()
      worker.stop()

      expect(lines.some((line) => line.level === 'warn')).toBe(true)
      release?.()
      await running
    })

    it('is idempotent, and safe before start', () => {
      const { worker } = build()

      expect(() => {
        worker.stop()
        worker.stop()
      }).not.toThrow()
    })
  })
})
