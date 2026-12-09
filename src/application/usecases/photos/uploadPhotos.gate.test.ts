import { beforeEach, describe, expect, it } from 'vitest'
import { TEST_SESSION_MS } from '../../../domain/preparation/testSession'
import type { PhotoAuthor } from '../../../domain/photos/photo'
import type { PhotoVariant } from '../../../domain/photos/mediaVariant'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asGuestId } from '../../../domain/shared/ids'
import type { Result } from '../../../domain/shared/result'
import type { RenderSpec, RenderedImage } from '../../ports/imageProcessor'
import { anEvent, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeContentHasher } from '../../testing/fakeContentHasher'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeImageProcessor, readTag, tagBytes } from '../../testing/fakeImageProcessor'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoProcessingGate, aPassThroughGate } from '../../testing/fakePhotoProcessingGate'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { FakeSecretTokens } from '../../testing/fakeSecretTokens'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import {
  makeUploadPhotos,
  type UploadFile,
  type UploadPhotos,
  type UploadPhotosDeps,
} from './uploadPhotos'

/**
 * **The processing gate in the upload** (`MAX_CONCURRENT_PHOTO_PROCESSING`): what it wraps, what it
 * leaves outside, and that its permit always comes back.
 *
 * Within one request the loop is sequential, so the gate only ever makes a photograph wait for the
 * photographs of *other* requests: every case below runs two requests of one file each against a
 * gate of one, with the first held open at the point under test. No sleep anywhere: a held step is a
 * deferred promise, and "has not happened yet" is asserted after the event loop has had every chance.
 */

const EVENT = asEventId('event-1')
const GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-1') }

/** Lets every continuation that is already due run, without a timer. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

interface Deferred {
  readonly promise: Promise<void>
  readonly open: () => void
}
const deferred = (): Deferred => {
  let open: () => void = () => undefined
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open }
}

describe('uploadPhotos: the photograph processing gate', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let media: InMemoryMediaStore
  let images: FakeImageProcessor
  let logger: CapturingLogger
  let clock: FakeClock
  let gate: FakePhotoProcessingGate
  let uploadPhotos: UploadPhotos
  /** One timeline for the readers, the image processor and the media store. */
  let timeline: string[]
  /** Steps a test holds open, by the name the timeline gives them. */
  let held: Map<string, Deferred>

  const build = (overrides: Partial<UploadPhotosDeps> = {}): UploadPhotos =>
    makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions: new FakeMissionRepository(photos),
      challenges: new FakeChallengeRepository(photos),
      media,
      imageProcessor: images,
      photoGate: gate,
      hasher: new FakeContentHasher(),
      bus: new RecordingEventBus(),
      clock,
      ids: new SequentialIdGenerator(),
      logger,
      limits: { maxPixels: 50_000_000 },
      ...overrides,
    })

  /** Notes `step` on the timeline, then waits if the test holds it open. */
  const pass = async (step: string): Promise<void> => {
    timeline.push(step)
    await held.get(step)?.promise
  }

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    media = new InMemoryMediaStore().forbidEnumeration('photo ingest')
    images = new FakeImageProcessor()
    logger = new CapturingLogger()
    clock = new FakeClock()
    gate = new FakePhotoProcessingGate(1)
    timeline = []
    held = new Map()
    events.seed(anEvent({ id: 'event-1' }))

    // The image processor and the media store note every call, and wait where a test holds them.
    const probe = images.probe.bind(images)
    images.probe = async (bytes) => {
      await pass(`probe:${readTag(bytes)}`)
      return probe(bytes)
    }
    const render = images.render.bind(images)
    images.render = async (
      bytes: Uint8Array,
      spec: RenderSpec,
    ): Promise<Result<RenderedImage, DomainError>> => {
      await pass(`render:${readTag(bytes)}`)
      return render(bytes, spec)
    }
    const put = media.put.bind(media)
    media.put = async (eventId, hash, variant: PhotoVariant, bytes) => {
      await pass(`put:${readTag(bytes).split('/')[0] ?? ''}:${variant}`)
      return put(eventId, hash, variant, bytes)
    }
    uploadPhotos = build()
  })

  /** A reader that notes when it is called, on the timeline. */
  const lazy = (tag: string): UploadFile => ({
    read: async () => {
      timeline.push(`read:${tag}`)
      return tagBytes(tag)
    },
    declaredName: `${tag}.jpg`,
  })

  const send = (...files: UploadFile[]) =>
    uploadPhotos({ eventId: EVENT, author: GUEST, files })

  const kinds = (result: Awaited<ReturnType<typeof send>>): string[] =>
    result.ok ? result.value.outcomes.map((outcome) => outcome.kind) : [`error:${result.error.code}`]

  describe('what the permit wraps', () => {
    it('reads a waiting request’s file only when its turn comes, not while the first photograph is rendering', async () => {
      held.set('render:a', deferred())

      const first = send(lazy('a'))
      await settle()
      const second = send(lazy('b'))
      await settle()

      // The first photograph is inside its renders; the second request waits and has read nothing.
      expect(timeline).toEqual(['read:a', 'probe:a', 'render:a'])
      expect(gate.waiting()).toBe(1)

      held.get('render:a')?.open()
      await Promise.all([first, second])

      // Every render of the first photograph (one note per variant) is over before the second is read.
      expect(timeline.filter((step) => step === 'render:a')).toHaveLength(3)
      expect(timeline.indexOf('read:b')).toBeGreaterThan(timeline.lastIndexOf('render:a'))
      expect(gate.peak).toBe(1)
    })

    it.each(['put:a:original', 'findByContentHash'])(
      'lets another photograph be read and rendered while this one is at %s, outside the permit',
      async (step) => {
        if (step === 'findByContentHash') {
          const find = photos.findByContentHash.bind(photos)
          photos.findByContentHash = async (eventId, hash) => {
            await pass('findByContentHash')
            return find(eventId, hash)
          }
        }
        held.set(step, deferred())
        // The second photograph's step is not the held one (its tag differs), so it runs through.
        const first = send(lazy('a'))
        await settle()
        const second = send(lazy('b'))
        await settle()

        // The first is parked after its renders; the second has been read and rendered already.
        expect(timeline).toContain('read:b')
        expect(timeline).toContain('render:b')
        expect(gate.running).toBe(0)

        held.get(step)?.open()
        await Promise.all([first, second])
      },
    )

    it('takes its turn once per file, so a request of three files lets another request in between', async () => {
      held.set('render:a2', deferred())

      const big = send(lazy('a1'), lazy('a2'), lazy('a3'))
      await settle()
      const small = send(lazy('b'))
      await settle()
      expect(gate.waiting()).toBe(1)

      held.get('render:a2')?.open()
      await Promise.all([big, small])

      // FIFO per file: `b` queued behind a2's permit and ran before a3 asked again.
      const reads = timeline.filter((step) => step.startsWith('read:'))
      expect(reads).toEqual(['read:a1', 'read:a2', 'read:b', 'read:a3'])
    })
  })

  describe('the permit comes back on every exit of the wrapped section', () => {
    const SCRIPTS: ReadonlyArray<
      readonly [string, (images: FakeImageProcessor) => UploadFile, string[]]
    > = [
      [
        'a probe refusal',
        (processor) => {
          processor.script('bad', { probeError: DomainError.invalid('image.unsupportedFormat') })
          return lazy('bad')
        },
        ['refused'],
      ],
      [
        'a pixel budget refusal',
        (processor) => {
          processor.script('huge', { width: 20_000, height: 20_000 })
          return lazy('huge')
        },
        ['refused'],
      ],
      [
        'a render refusal',
        (processor) => {
          processor.script('broken', { renderErrorAt: 'display' })
          return lazy('broken')
        },
        ['refused'],
      ],
      ['a read that fails', () => ({ read: () => Promise.reject(new Error('gone')), declaredName: 'x.jpg' }), ['error:photo.stagedReadFailed']],
    ]

    it.each(SCRIPTS)('after %s, a following request is served', async (_name, makeFile, expected) => {
      const first = await send(makeFile(images))
      const second = await send(lazy('fine'))

      expect(kinds(first)).toEqual(expected)
      expect(kinds(second)).toEqual(['stored'])
      expect(gate.running).toBe(0)
      expect(gate.waiting()).toBe(0)
    })

    it('after a render that throws, the request rejects as it always did and the next one is served', async () => {
      const render = images.render.bind(images)
      let throwOnce = true
      images.render = async (bytes, spec) => {
        if (throwOnce) {
          throwOnce = false
          throw new Error('sharp crashed')
        }
        return render(bytes, spec)
      }

      await expect(send(lazy('a'))).rejects.toThrow('sharp crashed')
      const next = await send(lazy('b'))

      expect(kinds(next)).toEqual(['stored'])
      expect(gate.running).toBe(0)
    })

    it('after a read that fails, a request that was waiting behind it still gets its turn', async () => {
      held.set('release-read', deferred())
      const failing: UploadFile = {
        read: async () => {
          await pass('release-read')
          throw new Error('gone')
        },
        declaredName: 'x.jpg',
      }

      const first = send(failing)
      await settle()
      const second = send(lazy('b'))
      await settle()
      expect(gate.waiting()).toBe(1)

      held.get('release-read')?.open()

      expect(kinds(await first)).toEqual(['error:photo.stagedReadFailed'])
      expect(kinds(await second)).toEqual(['stored'])
    })

    it('keeps the read failure as it was: it logs, removes what the request wrote and stores nothing', async () => {
      const result = await send(lazy('a'), { read: () => Promise.reject(new Error('gone')), declaredName: 'x.jpg' })

      expect(kinds(result)).toEqual(['error:photo.stagedReadFailed'])
      expect(logger.messages('error')).toEqual([
        'could not read a staged upload; removing what this upload wrote',
      ])
      expect((await photos.list(EVENT)).items).toEqual([])
    })
  })

  describe('what it does not change', () => {
    const batch = (): UploadFile[] => [
      lazy('a'),
      { bytes: tagBytes('b'), declaredName: 'b.jpg' },
      lazy('a'),
      lazy('c'),
    ]

    it('answers a batch with a duplicate in it, eager and lazy files mixed, as a gate that never waits does', async () => {
      const throughGate = await send(...batch())

      const freeEvents = new FakeEventRepository()
      freeEvents.seed(anEvent({ id: 'event-1' }))
      const freePhotos = new FakePhotoRepository()
      const free = build({
        events: freeEvents,
        photos: freePhotos,
        missions: new FakeMissionRepository(freePhotos),
        challenges: new FakeChallengeRepository(freePhotos),
        media: new InMemoryMediaStore().forbidEnumeration('photo ingest'),
        photoGate: aPassThroughGate(),
        imageProcessor: new FakeImageProcessor(),
      })
      const withoutGate = await free({ eventId: EVENT, author: GUEST, files: batch() })

      expect(kinds(throughGate)).toEqual(['stored', 'stored', 'duplicate', 'stored'])
      expect(kinds(withoutGate)).toEqual(kinds(throughGate))
      expect((await photos.list(EVENT)).items).toHaveLength(3)
    })

    it('keeps the rehearsal’s photograph behind the same gate, and stores it as before', async () => {
      const secretTokens = new FakeSecretTokens()
      const preparation = new FakePreparationRepository().withEvents(EVENT)
      await preparation.startTestSession(EVENT, secretTokens.digestOf('key'), atPlus(TEST_SESSION_MS))
      events.seed(anEvent({ id: 'event-1', status: 'draft' }))
      const rehearsal = build({ rehearsal: { preparation, secretTokens } })

      const result = await rehearsal({
        eventId: EVENT,
        author: GUEST,
        files: [lazy('r')],
        testToken: 'key',
        authorIsTest: true,
      })

      expect(result.ok && result.value.outcomes.map((outcome) => outcome.kind)).toEqual(['stored'])
      expect(gate.peak).toBe(1)
    })

    it('never takes the permit for a request refused before any file is ingested', async () => {
      const refused = await uploadPhotos({
        eventId: asEventId('nowhere'),
        author: GUEST,
        files: [lazy('a')],
      })

      expect(refused.ok).toBe(false)
      expect(gate.peak).toBe(0)
      expect(timeline).toEqual([])
    })
  })

  describe('what it says', () => {
    it('logs once, at debug, how long a file waited and how many were waiting ahead, and nothing at info', async () => {
      held.set('render:a', deferred())

      const first = send(lazy('a'))
      await settle()
      const second = send(lazy('b'))
      await settle()
      const third = send(lazy('c'))
      await settle()
      clock.advance(1_500)
      held.get('render:a')?.open()
      await Promise.all([first, second, third])

      const waited = logger.lines.filter(
        (line) => line.message === 'a photograph waited for its turn to be processed',
      )
      expect(waited.map((line) => line.level)).toEqual(['debug', 'debug'])
      expect(waited.map((line) => line.context)).toEqual([
        { eventId: EVENT, waitedMs: 1_500, waitingAhead: 0 },
        { eventId: EVENT, waitedMs: 1_500, waitingAhead: 1 },
      ])
      expect(logger.messages('info')).toEqual([])
    })

    it('says nothing for a file that did not wait', async () => {
      await send(lazy('a'))

      expect(logger.lines).toEqual([])
    })
  })
})

