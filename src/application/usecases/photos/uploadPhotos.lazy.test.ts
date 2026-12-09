import { beforeEach, describe, expect, it } from 'vitest'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asGuestId, asMissionId } from '../../../domain/shared/ids'
import type { PhotoAuthor } from '../../../domain/photos/photo'
import { anEvent } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeContentHasher } from '../../testing/fakeContentHasher'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeImageProcessor, tagBytes } from '../../testing/fakeImageProcessor'
import { aPassThroughGate } from '../../testing/fakePhotoProcessingGate'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { makeUploadPhotos, type UploadFile, type UploadPhotos } from './uploadPhotos'

/**
 * What only the **lazy** form of a file (`{ read }`) can get wrong. That it gives the same
 * outcomes as the eager one is held by running every case of `uploadPhotos.test.ts` and
 * `uploadPhotos.rehearsal.test.ts` once per form; here is the rest: when the reader is called,
 * how often, and what a reader that fails means.
 */

const EVENT = asEventId('event-1')
const GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-1') }

describe('uploadPhotos: files read lazily', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let media: InMemoryMediaStore
  let images: FakeImageProcessor
  let bus: RecordingEventBus
  let logger: CapturingLogger
  let uploadPhotos: UploadPhotos
  /** One timeline for the readers and the image processor, so their order can be asserted. */
  let timeline: string[]

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    media = new InMemoryMediaStore().forbidEnumeration('photo ingest')
    images = new FakeImageProcessor()
    bus = new RecordingEventBus()
    logger = new CapturingLogger()
    timeline = []
    uploadPhotos = makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions: new FakeMissionRepository(photos),
      challenges: new FakeChallengeRepository(photos),
      media,
      imageProcessor: images,
      photoGate: aPassThroughGate(),
      hasher: new FakeContentHasher(),
      bus,
      clock: new FakeClock(),
      ids: new SequentialIdGenerator(),
      logger,
      limits: { maxPixels: 50_000_000 },
    })
    events.seed(anEvent({ id: 'event-1' }))
  })

  /** A reader that notes when it is called, on the same timeline as the image processor. */
  const lazy = (tag: string, reads: string[] = []): UploadFile => ({
    read: async () => {
      reads.push(tag)
      timeline.push(`read:${tag}`)
      return tagBytes(tag)
    },
    declaredName: `${tag}.jpg`,
  })

  it('reads each file once, in order, and only when its turn comes', async () => {
    const reads: string[] = []
    // The processor's calls and the readers' go on one timeline: a probe lands there as it runs.
    const probe = images.probe.bind(images)
    images.probe = async (bytes) => {
      timeline.push(`probe:${String.fromCharCode(...bytes)}`)
      return probe(bytes)
    }

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [lazy('a', reads), lazy('b', reads), lazy('c', reads)],
    })

    expect(result.ok && result.value.outcomes.map((outcome) => outcome.kind)).toEqual([
      'stored',
      'stored',
      'stored',
    ])
    expect(reads).toEqual(['a', 'b', 'c'])
    // Reader N+1 runs only after file N was probed: the loop never holds two sources at once.
    expect(timeline).toEqual(['read:a', 'probe:a', 'read:b', 'probe:b', 'read:c', 'probe:c'])
  })

  it('reads the next file after a refused one, and still only once', async () => {
    images.script('pdf', { probeError: DomainError.invalid('image.unsupportedFormat') })
    const reads: string[] = []

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [lazy('a', reads), lazy('pdf', reads), lazy('c', reads)],
    })

    expect(result.ok && result.value.outcomes.map((outcome) => outcome.kind)).toEqual([
      'stored',
      'refused',
      'stored',
    ])
    expect(reads).toEqual(['a', 'pdf', 'c'])
  })

  it('answers the same for a request that mixes both forms', async () => {
    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [
        { bytes: tagBytes('a'), declaredName: 'a.jpg' },
        lazy('b'),
        { bytes: tagBytes('a'), declaredName: 'again.jpg' },
      ],
    })

    expect(result.ok && result.value.outcomes.map((outcome) => outcome.kind)).toEqual([
      'stored',
      'stored',
      'duplicate',
    ])
  })

  describe('a batch refused before any file is ingested reads none of them', () => {
    const refusedWithoutReading = async (
      input: Partial<Parameters<UploadPhotos>[0]>,
    ): Promise<string[]> => {
      const reads: string[] = []
      await uploadPhotos({
        eventId: EVENT,
        author: GUEST,
        files: [lazy('a', reads), lazy('b', reads)],
        ...input,
      })
      return reads
    }

    it('for an event that does not exist', async () => {
      expect(await refusedWithoutReading({ eventId: asEventId('nowhere') })).toEqual([])
    })

    it('for an event that is not accepting uploads', async () => {
      events.seed(anEvent({ id: 'event-1', status: 'closed' }))
      expect(await refusedWithoutReading({})).toEqual([])
    })

    it('for a caption the event does not accept', async () => {
      events.seed(anEvent({ id: 'event-1', settings: { allowCaptions: false } }))
      expect(await refusedWithoutReading({ caption: 'Les confettis' })).toEqual([])
    })

    it('for a guest who already has no room left', async () => {
      events.seed(anEvent({ id: 'event-1', settings: { maxPhotosPerGuest: 1 } }))
      await uploadPhotos({ eventId: EVENT, author: GUEST, files: [lazy('first')] })
      timeline.length = 0

      expect(await refusedWithoutReading({})).toEqual([])
      expect(timeline).toEqual([])
    })

    it('for a mission of another event: the tag is dropped, but the files are still read once each', async () => {
      // Counter-case: an unknown mission is not a refusal, so the files must still be ingested.
      const reads = await refusedWithoutReading({ missionId: asMissionId('not-here') })
      expect(reads).toEqual(['a', 'b'])
    })
  })

  describe('a reader that fails is a server fault, not a refused photograph', () => {
    const failing = (reads: string[], tag: string): UploadFile => ({
      read: async () => {
        reads.push(tag)
        throw new Error('ENOENT: no such file or directory')
      },
      declaredName: `${tag}.jpg`,
    })

    it('answers an unexpected error, never a per-file refusal', async () => {
      const result = await uploadPhotos({
        eventId: EVENT,
        author: GUEST,
        files: [failing([], 'gone')],
      })

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.code).toBe('photo.stagedReadFailed')
        expect(result.error.kind).toBe('unexpected')
      }
    })

    it('removes what the files before it wrote, commits nothing and announces nothing', async () => {
      const reads: string[] = []

      const result = await uploadPhotos({
        eventId: EVENT,
        author: GUEST,
        files: [lazy('a', reads), failing(reads, 'gone'), lazy('c', reads)],
      })

      expect(!result.ok && result.error.code).toBe('photo.stagedReadFailed')
      expect(media.objectCount).toBe(0)
      expect((await photos.list(EVENT)).items).toEqual([])
      expect(bus.published).toEqual([])
      // The request stops there: the file after the failure is never read.
      expect(reads).toEqual(['a', 'gone'])
    })

    it('logs the cause for the operator', async () => {
      await uploadPhotos({ eventId: EVENT, author: GUEST, files: [failing([], 'gone')] })

      expect(logger.messages('error').join('\n')).toContain('could not read a staged upload')
    })
  })

  describe('an image processor that throws is not a staged-read failure', () => {
    const forms: [string, (tag: string) => UploadFile][] = [
      ['eager', (tag) => ({ bytes: tagBytes(tag), declaredName: `${tag}.jpg` })],
      ['lazy', (tag) => lazy(tag)],
    ]
    it.each(forms)('propagates the exception as it did before, %s form', async (_name, file) => {
      images.probe = async () => {
        throw new Error('sharp exploded')
      }

      await expect(
        uploadPhotos({ eventId: EVENT, author: GUEST, files: [file('a')] }),
      ).rejects.toThrow('sharp exploded')

      expect(logger.messages('error')).toEqual([])
    })
  })
})
