import { createFakeInterestPointFinder } from '../../testing/fakeInterestPointFinder'
import { Challenge } from '../../../domain/challenges/challenge'
import { MissionPrompt } from '../../../domain/missions/missionPrompt'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ContentHash } from '../../../domain/photos/contentHash'
import type { Photo, PhotoAuthor } from '../../../domain/photos/photo'
import { DomainError } from '../../../domain/shared/errors'
import {
  asChallengeId,
  asEventId,
  asGuestId,
  asMissionId,
  asPhotoId,
  asUserId,
  type EventId,
  type MissionId,
  type PhotoId,
} from '../../../domain/shared/ids'
import { type Result } from '../../../domain/shared/result'
import type { ClientCeilingsProps } from '../../../domain/clients/clientCeilings'
import type {
  PhotoAdmission,
  PhotoAdmissionLimits,
  PhotoRefusal,
} from '../../ports/photoRepository'
import { MEDIA_VARIANTS } from '../../../domain/photos/mediaVariant'
import { aClient, aMission, anEvent, aPhoto, type EventInput } from '../../testing/builders'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import {
  makeUploadPhotos,
  type UploadFile,
  type UploadOutcome,
  type UploadPhotos,
  type UploadPhotosDeps,
  type UploadPhotosResult,
} from './uploadPhotos'
import { CapturingLogger } from '../../testing/capturingLogger'
import { CountingClientRepository } from '../../testing/countingClientRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { FakeContentHasher } from '../../testing/fakeContentHasher'
import { FakeImageProcessor, tagBytes } from '../../testing/fakeImageProcessor'
import { aPassThroughGate } from '../../testing/fakePhotoProcessingGate'

/**
 * Ingest is the highest-risk operation in the product: the only public write, it
 * decodes untrusted bytes, and it touches the disk. The tests are grouped by the gate
 * they protect, and each one states the rule rather than the mechanics.
 */

// ---------------------------------------------------------------- test doubles --

/** A locked database: `SQLITE_BUSY` on the insert, after the media has been written. */
class LockedPhotoRepository extends FakePhotoRepository {
  override async saveManyWithinLimits(): Promise<readonly PhotoAdmission[]> {
    throw new Error('SQLITE_BUSY: database is locked')
  }
}

/**
 * An event that filled up *while this request was rendering*.
 *
 * The real fake enforces the limits honestly; this one forces the outcome the race
 * produces — the write transaction turning a photo away after its media has already been
 * written — without depending on two requests interleaving in a particular order.
 */
class FullPhotoRepository extends FakePhotoRepository {
  constructor(private readonly refusal: PhotoRefusal) {
    super()
  }

  override async saveManyWithinLimits(
    _eventId: EventId,
    photos: readonly Photo[],
  ): Promise<readonly PhotoAdmission[]> {
    return photos.map((photo) => ({ photoId: photo.id, refusal: this.refusal }))
  }
}

/**
 * The byte-identical photo of another guest, committed between this request's duplicate
 * check and its write — and taking the last of the quota with it.
 */
class LostRacePhotoRepository extends FakePhotoRepository {
  constructor(private readonly winningHash: string) {
    super()
  }

  override async saveManyWithinLimits(
    eventId: EventId,
    photos: readonly Photo[],
  ): Promise<readonly PhotoAdmission[]> {
    await this.save(aPhoto({ id: 'winner', eventId, contentHash: this.winningHash }))
    return photos.map((photo) => ({
      photoId: photo.id,
      refusal: { reason: 'quotaExceeded', remaining: 0 },
    }))
  }
}

/**
 * Byte-identical photos of other guests, committed **after** this request's duplicate
 * check and **before** its insert: the race `(event_id, content_hash)` being unique turns
 * into a raise for the whole batch, exactly as it does in SQLite.
 *
 * One twin per insert, named `rival-1`, `rival-2`, …, so a test can make the retry itself
 * lose a second race.
 */
class RivalCommitsBeforeInsertPhotoRepository extends FakePhotoRepository {
  private readonly waiting: string[]
  private committed = 0

  constructor(...rivalHashes: readonly string[]) {
    super()
    this.waiting = [...rivalHashes]
  }

  override async saveManyWithinLimits(
    eventId: EventId,
    photos: readonly Photo[],
    limits: PhotoAdmissionLimits,
  ): Promise<readonly PhotoAdmission[]> {
    const next = this.waiting.shift()
    if (next !== undefined) {
      this.committed += 1
      await this.save(aPhoto({ id: `rival-${this.committed}`, eventId, contentHash: next }))
    }
    return super.saveManyWithinLimits(eventId, photos, limits)
  }
}

/**
 * The same twin, committed while this request is still rendering its **second** file: the
 * first file's media is on the disk, nothing of this request is committed, and the row that
 * now names that media is somebody else's.
 */
class RivalCommitsMidRequestPhotoRepository extends FakePhotoRepository {
  private lookups = 0

  constructor(private readonly rivalHash: string) {
    super()
  }

  override async findByContentHash(eventId: EventId, hash: ContentHash): Promise<Photo | null> {
    const found = await super.findByContentHash(eventId, hash)
    this.lookups += 1
    if (this.lookups === 2) {
      await this.save(aPhoto({ id: 'rival-1', eventId, contentHash: this.rivalHash }))
    }
    return found
  }
}

/** A database that stays locked: the insert raises, and so does every read after it. */
class LockedForGoodPhotoRepository extends FakePhotoRepository {
  private locked = false

  override async saveManyWithinLimits(): Promise<readonly PhotoAdmission[]> {
    this.locked = true
    throw new Error('SQLITE_BUSY: database is locked')
  }

  override async findByContentHash(eventId: EventId, hash: ContentHash): Promise<Photo | null> {
    this.refuseWhenLocked()
    return super.findByContentHash(eventId, hash)
  }

  override async findIdsReferencing(
    eventId: EventId,
    hash: ContentHash,
  ): Promise<readonly PhotoId[]> {
    this.refuseWhenLocked()
    return super.findIdsReferencing(eventId, hash)
  }

  private refuseWhenLocked(): void {
    if (this.locked) throw new Error('SQLITE_BUSY: database is locked')
  }
}

// -------------------------------------------------------------------- helpers --

const EVENT = asEventId('event-1')
const OTHER_EVENT = asEventId('event-2')
const GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-1') }
/** A second phone at the same party, for the two-uploads-at-once cases. */
const OTHER_GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-2') }
const HOST: PhotoAuthor = { kind: 'host', userId: asUserId('user-1') }

/** The env default. A 4032 x 3024 phone photo is 12 Mpx; a 30 000² PNG is 900 Mpx. */
const MAX_PIXELS = 50_000_000

/**
 * Every case below runs twice, once per way a file can reach the use case (`describe.each`): with
 * its bytes in hand, and with a reader the loop calls when it reaches the file. The outcomes must
 * not differ by a byte, so the lazy form is held to everything the eager one is, without a copy of
 * each case. `fileForm` is set by the `beforeEach` of each suite; tests run in order, one at a time.
 */
const FILE_FORMS = ['eager', 'lazy'] as const
type FileForm = (typeof FILE_FORMS)[number]
let fileForm: FileForm = 'eager'

const aFile = (tag: string): UploadFile =>
  fileForm === 'eager'
    ? { bytes: tagBytes(tag), declaredName: `${tag}.jpg` }
    : { read: async () => tagBytes(tag), declaredName: `${tag}.jpg` }

/** Narrowed for `noUncheckedIndexedAccess`, so a test never asserts on `undefined`. */
const only = <T>(items: readonly T[]): T => {
  const [first] = items
  if (first === undefined || items.length !== 1) {
    throw new Error(`expected exactly one item, got ${items.length}`)
  }
  return first
}

const outcomesOf = (
  result: Result<UploadPhotosResult, DomainError>,
): readonly UploadOutcome[] => {
  if (!result.ok) throw new Error(`expected per-file outcomes, got ${result.error.code}`)
  return result.value.outcomes
}

const kinds = (result: Result<UploadPhotosResult, DomainError>): readonly string[] =>
  outcomesOf(result).map((outcome) => outcome.kind)

const refusal = (result: Result<UploadPhotosResult, DomainError>, index = 0): DomainError => {
  const outcome = outcomesOf(result)[index]
  if (outcome === undefined || outcome.kind !== 'refused') {
    throw new Error(`expected file ${index} to be refused, it was ${outcome?.kind}`)
  }
  return outcome.error
}

describe.each(FILE_FORMS)('uploadPhotos (%s files)', (form) => {
  beforeEach(() => {
    fileForm = form
  })

  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let missions: FakeMissionRepository
  let challenges: FakeChallengeRepository
  let media: InMemoryMediaStore
  let images: FakeImageProcessor
  let hasher: FakeContentHasher
  let bus: RecordingEventBus
  let clock: FakeClock
  let ids: SequentialIdGenerator
  let logger: CapturingLogger
  let uploadPhotos: UploadPhotos

  const build = (overrides: Partial<UploadPhotosDeps> = {}): UploadPhotos =>
    makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions,
      challenges,
      media,
      imageProcessor: images,
      photoGate: aPassThroughGate(),
      hasher,
      bus,
      clock,
      ids,
      logger,
      limits: { maxPixels: MAX_PIXELS },
      ...overrides,
    })

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    missions = new FakeMissionRepository(photos)
    challenges = new FakeChallengeRepository(photos)
    media = new InMemoryMediaStore().forbidEnumeration('photo ingest')
    images = new FakeImageProcessor()
    hasher = new FakeContentHasher()
    bus = new RecordingEventBus()
    clock = new FakeClock()
    ids = new SequentialIdGenerator()
    logger = new CapturingLogger()
    uploadPhotos = build()
  })

  const seedEvent = (input: EventInput = {}): void => {
    events.seed(anEvent({ id: 'event-1', ...input }))
  }

  /** The digest ingest will compute for a file: the hash of its rendered display bytes. */
  const hashOf = (tag: string): string => hasher.sha256Hex(images.renderedBytes(tag, 'display'))

  const storedPhotos = async (eventId: EventId = EVENT): Promise<readonly Photo[]> =>
    (await photos.list(eventId)).items

  describe('the point of interest (spec 53, P2)', () => {
    const one = () => ({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })
    const storedPoint = async () => (await photos.list(EVENT, {})).items.map((p) => p.autoFocal)

    it('is found in the thumbnail and stored with the photograph', async () => {
      const finder = createFakeInterestPointFinder({ x: 0.1, y: 0.9 })
      const upload = build({ interestPoints: finder })

      seedEvent()
      await upload(one())

      expect(await storedPoint()).toEqual([{ x: 0.1, y: 0.9 }])
      expect(finder.seen).toHaveLength(1)
    })

    it.each([
      ['the finder finds nothing', createFakeInterestPointFinder(null)],
      [
        'the finder breaks',
        { seen: [], find: () => Promise.reject(new Error('decoder')) },
      ],
    ])('stores the photograph without one when %s', async (_, interestPoints) => {
      const result = (seedEvent(), await build({ interestPoints })(one()))

      expect(result.ok && result.value.outcomes[0]!.kind).toBe('stored')
      expect(await storedPoint()).toEqual([null])
    })

    it('stores the photograph without one when nothing looks for it', async () => {
      seedEvent()
      await uploadPhotos(one())

      expect(await storedPoint()).toEqual([null])
    })
  })

  // -------------------------------------------------------------- the happy path --

  it('stores one row and three variants for a photo, and announces the upload', async () => {
    seedEvent()

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(outcomesOf(result)).toEqual([
      { index: 0, declaredName: 'sunset.jpg', kind: 'stored', photoId: 'photo-1' },
    ])
    const photo = only(await storedPhotos())
    expect(media.variantsOf(EVENT, photo.contentHash)).toEqual(['original', 'display', 'thumb'])
    expect(bus.published).toEqual([{ type: 'photo.uploaded', eventId: EVENT, photoId: 'photo-1' }])
  })

  it('reads the header before it decodes anything', async () => {
    seedEvent()

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(images.calls).toEqual([
      'probe:sunset',
      'render:sunset:display',
      'render:sunset:thumb',
      'render:sunset:original',
    ])
  })

  it('addresses stored media by event, so two events can never share a file', async () => {
    seedEvent()

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    const photo = only(await storedPhotos())
    expect(media.variantsOf(OTHER_EVENT, photo.contentHash)).toEqual([])
  })

  it('stores the dimensions of the display variant, not of the file the phone sent', async () => {
    seedEvent()

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(only(await storedPhotos()).dimensions.toString()).toBe('2560x1920')
  })

  // --------------------------------------------------------------- the event gate --

  it('refuses an upload to an event that does not exist', async () => {
    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect(images.calls).toEqual([])
  })

  it('cannot upload to an event through another event id', async () => {
    seedEvent()

    const result = await uploadPhotos({
      eventId: OTHER_EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect(media.objectCount).toBe(0)
  })

  it.each(['draft', 'closed', 'archived'] as const)(
    'refuses an upload while the event is %s',
    async (status) => {
      seedEvent({ status })

      const result = await uploadPhotos({
        eventId: EVENT,
        author: GUEST,
        files: [aFile('sunset')],
      })

      expect(!result.ok && result.error.code).toBe('event.notAcceptingUploads')
      expect(images.calls).toEqual([])
    },
  )

  // ------------------------------------------------------------------ the caption --

  it('puts the caption of the request on every photo of the request', async () => {
    seedEvent()

    await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
      caption: '  Les mariés  ',
    })

    const captions = (await storedPhotos()).map((photo) => photo.caption?.value)
    expect(captions).toEqual(['Les mariés', 'Les mariés'])
  })

  it('refuses a caption on an event that does not accept captions', async () => {
    seedEvent({ settings: { allowCaptions: false } })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
      caption: 'Les mariés',
    })

    expect(!result.ok && result.error.code).toBe('event.captionsNotAllowed')
    expect(media.objectCount).toBe(0)
  })

  it('accepts a blank caption field on an event that does not accept captions', async () => {
    seedEvent({ settings: { allowCaptions: false } })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
      caption: '   ',
    })

    expect(kinds(result)).toEqual(['stored'])
  })

  it('refuses a caption longer than the wall can display', async () => {
    seedEvent()

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
      caption: 'a'.repeat(141),
    })

    expect(!result.ok && result.error.code).toBe('caption.tooLong')
  })

  // --------------------------------------------------------- the per-guest limit --

  it('refuses the request outright when the guest is already at their photo limit', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 1 } })
    photos.seed(
      aPhoto({ id: 'earlier', eventId: 'event-1', author: { kind: 'guest', id: 'guest-1' } }),
    )

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(!result.ok && result.error.code).toBe('event.photoLimitReached')
  })

  it('stores what fits and turns the rest of the batch away file by file (BUG-30)', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 2 } })
    photos.seed(
      aPhoto({ id: 'earlier', eventId: 'event-1', author: { kind: 'guest', id: 'guest-1' } }),
    )

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(kinds(result)).toEqual(['stored', 'refused'])
    expect(await photos.countByAuthor(EVENT, asGuestId('guest-1'))).toBe(2)
  })

  it('does not refuse a guest one photo from the limit for re-sending a duplicate beside a new photo (BUG-30)', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 2 } })
    photos.seed(
      aPhoto({
        id: 'earlier',
        eventId: 'event-1',
        author: { kind: 'guest', id: 'guest-1' },
        contentHash: hashOf('sunset'),
      }),
    )

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(kinds(result)).toEqual(['duplicate', 'stored'])
  })

  it('refuses a request past the photo limit with a quota kind, so the endpoint answers 413', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 1 } })
    photos.seed(
      aPhoto({ id: 'earlier', eventId: 'event-1', author: { kind: 'guest', id: 'guest-1' } }),
    )

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(!result.ok && result.error.kind).toBe('quotaExceeded')
  })

  it('accepts a request that exactly reaches the guest photo limit', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 2 } })
    photos.seed(
      aPhoto({ id: 'earlier', eventId: 'event-1', author: { kind: 'guest', id: 'guest-1' } }),
    )

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(kinds(result)).toEqual(['stored'])
  })

  it('does not count another guest photos against this guest limit', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 1 } })
    photos.seed(
      aPhoto({ id: 'earlier', eventId: 'event-1', author: { kind: 'guest', id: 'guest-9' } }),
    )

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(kinds(result)).toEqual(['stored'])
  })

  it('does not apply the guest photo limit to the host camera roll', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 1 } })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: HOST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(kinds(result)).toEqual(['stored', 'stored'])
  })

  // ---------------------------------------------------------- probe before decode --

  it('refuses a file the pipeline does not recognise as an image', async () => {
    seedEvent()
    images.script('invoice', { probeError: DomainError.invalid('image.unsupportedFormat') })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('invoice')] })

    expect(refusal(result).code).toBe('image.unsupportedFormat')
    expect(images.calls).toEqual(['probe:invoice'])
  })

  it('refuses a pixel bomb from its header, before anything is decoded', async () => {
    seedEvent()
    images.script('bomb', { width: 30_000, height: 30_000 })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('bomb')] })

    expect(refusal(result).code).toBe('photo.pixelBudgetExceeded')
    expect(images.calls).toEqual(['probe:bomb'])
  })

  it('refuses a pixel bomb with a quota kind, so the endpoint answers 413', async () => {
    seedEvent()
    images.script('bomb', { width: 30_000, height: 30_000 })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('bomb')] })

    expect(refusal(result).kind).toBe('quotaExceeded')
  })

  it.each(MEDIA_VARIANTS)(
    'refuses the file and writes nothing when the %s variant cannot be rendered',
    async (variant) => {
      seedEvent()
      images.script('corrupt', { renderErrorAt: variant })

      const result = await uploadPhotos({
        eventId: EVENT,
        author: GUEST,
        files: [aFile('corrupt')],
      })

      expect(refusal(result).code).toBe('image.renderFailed')
      expect(media.objectCount).toBe(0)
    },
  )

  // -------------------------------------------------------------- idempotency --

  it('reports a photo already in the event as a duplicate instead of storing it twice', async () => {
    seedEvent()
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1', contentHash: hashOf('sunset') }))

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(outcomesOf(result)).toEqual([
      { index: 0, declaredName: 'sunset.jpg', kind: 'duplicate', photoId: 'earlier' },
    ])
    expect(await storedPhotos()).toHaveLength(1)
  })

  it('announces nothing for a duplicate, so a retry does not disturb the wall', async () => {
    seedEvent()
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1', contentHash: hashOf('sunset') }))

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(bus.published).toEqual([])
  })

  it('stores one photo when a single request carries the same file twice', async () => {
    seedEvent()

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('sunset')],
    })

    expect(kinds(result)).toEqual(['stored', 'duplicate'])
    expect(await storedPhotos()).toHaveLength(1)
  })

  it('judges a duplicate within the event only, so the same bytes may reach two events', async () => {
    seedEvent()
    photos.seed(aPhoto({ id: 'elsewhere', eventId: 'event-2', contentHash: hashOf('sunset') }))

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(kinds(result)).toEqual(['stored'])
    expect(await storedPhotos()).toHaveLength(1)
  })

  // -------------------------------------------------------------- the byte quota --

  it('counts each file refused for want of room, once, and nothing else (spec 44)', async () => {
    const counted: { eventId: string; metric: string; delta: number }[] = []
    const counting = build({
      engagement: async (entry) => {
        counted.push(entry)
      },
    })
    seedEvent({ quotaBytes: 1_000_000 })
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1', byteSize: 1_000_000 }))

    const full = await counting({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('beach')],
    })
    expect(kinds(full)).toEqual(['refused', 'refused'])
    expect(counted).toEqual([{ eventId: EVENT, metric: 'uploadQuotaReached', delta: 2 }])

    counted.length = 0
    seedEvent({ quotaBytes: 100_000_000 })
    const fits = await counting({ eventId: EVENT, author: GUEST, files: [aFile('dunes')] })
    expect(kinds(fits)).toEqual(['stored'])
    expect(counted).toEqual([])
  })


  it('refuses an upload once the event byte quota is reached', async () => {
    seedEvent({ quotaBytes: 1_000_000 })
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1', byteSize: 1_000_000 }))

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(refusal(result).code).toBe('event.quotaExceeded')
    expect(refusal(result).kind).toBe('quotaExceeded')
  })

  it('counts the files of one request against each other, so a batch cannot overrun the quota', async () => {
    seedEvent({ quotaBytes: 2_500_000 })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake'), aFile('speech')],
    })

    expect(kinds(result)).toEqual(['stored', 'stored', 'refused'])
    expect(await storedPhotos()).toHaveLength(2)
  })

  it('charges every stored variant to the quota, because every variant is on the disk', async () => {
    seedEvent()

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(await photos.totalBytes(EVENT)).toBe(1_000_000)
  })

  // ------------------------------------------------- two uploads at the same time --

  /**
   * The race, run for real: two requests in flight against one event, not two requests
   * one after the other. Every port call is a promise, so both uploads read the event's
   * byte total before either of them writes a row — which is exactly the window that
   * made the quota beatable by a factor equal to the number of requests in flight.
   *
   * These are the tests that fail if the reservation moves back out of the write.
   */
  it('holds the byte quota when two guests upload at the same moment', async () => {
    // Room for one photo of 1 MB, and two guests each sending one.
    seedEvent({ quotaBytes: 1_500_000 })

    const [first, second] = await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: OTHER_GUEST, files: [aFile('cake')] }),
    ])

    expect(await photos.totalBytes(EVENT)).toBe(1_000_000)
    expect([...kinds(first), ...kinds(second)].sort()).toEqual(['refused', 'stored'])
  })

  it('tells the guest whose photo lost the race that the quota is full', async () => {
    seedEvent({ quotaBytes: 1_500_000 })

    const results = await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: OTHER_GUEST, files: [aFile('cake')] }),
    ])
    const loser = results.find((result) => kinds(result).includes('refused'))

    expect(loser === undefined ? null : refusal(loser).code).toBe('event.quotaExceeded')
  })

  it('keeps no media for a photo two concurrent uploads left no room for', async () => {
    seedEvent({ quotaBytes: 1_500_000 })

    await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: OTHER_GUEST, files: [aFile('cake')] }),
    ])

    // Three variants for the one photo that landed, and nothing for the one that did
    // not: the quota protects a disk, so a refused photo must not sit on it.
    expect(media.objectCount).toBe(3)
  })

  // ------------------------------------- the same photograph, from two phones at once --

  /**
   * Two guests send the same photograph from the same group chat. Media is addressed by
   * content and `photos (event_id, content_hash)` is unique, so both write the same three
   * files, one insert wins and the other raises. These are the tests that fail if the loser
   * takes "its" files with it, because they are the winner's.
   */
  const identicalAtOnce = async (): Promise<
    readonly [Result<UploadPhotosResult, DomainError>, Result<UploadPhotosResult, DomainError>]
  > =>
    Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: OTHER_GUEST, files: [aFile('sunset')] }),
    ])

  it('keeps the media of the row a concurrent identical upload committed', async () => {
    seedEvent()

    await identicalAtOnce()

    const [row] = await storedPhotos()
    expect(row === undefined ? [] : media.variantsOf(EVENT, row.contentHash)).toEqual(
      MEDIA_VARIANTS,
    )
  })

  it('answers the identical upload that lost the race with the photo that won, not an error', async () => {
    seedEvent()

    const results = await identicalAtOnce()

    const [row] = await storedPhotos()
    const loser = outcomesOf(results[1])[0]
    expect(results.every((result) => result.ok)).toBe(true)
    expect(loser).toMatchObject({ kind: 'duplicate', photoId: row?.id })
  })

  it('announces one upload, not two, when the same photograph arrives twice at once', async () => {
    seedEvent()

    await identicalAtOnce()

    expect(bus.published.filter((event) => event.type === 'photo.uploaded')).toHaveLength(1)
  })

  it('stores the rest of the batch when one of its files lost the race to a twin', async () => {
    seedEvent()
    const rival = new RivalCommitsBeforeInsertPhotoRepository(hashOf('sunset'))

    const result = await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(kinds(result)).toEqual(['duplicate', 'stored'])
    expect((await rival.list(EVENT)).items.map((photo) => photo.id).sort()).toEqual([
      'photo-2',
      'rival-1',
    ])
  })

  it('names the twin, not a row that was never written, for a later file that repeated the loser', async () => {
    seedEvent()
    const rival = new RivalCommitsBeforeInsertPhotoRepository(hashOf('sunset'))

    const result = await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('sunset'), aFile('cake')],
    })

    expect(outcomesOf(result)).toMatchObject([
      { kind: 'duplicate', photoId: 'rival-1' },
      { kind: 'duplicate', photoId: 'rival-1' },
      { kind: 'stored' },
    ])
  })

  it('keeps the twin media while storing the rest of the batch that lost a file to it', async () => {
    seedEvent()
    const rival = new RivalCommitsBeforeInsertPhotoRepository(hashOf('sunset'))

    await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    const twin = await rival.findById(EVENT, asPhotoId('rival-1'))
    expect(twin === null ? [] : media.variantsOf(EVENT, twin.contentHash)).toEqual(MEDIA_VARIANTS)
  })

  it('keeps answering duplicate when a second twin is committed while the retry is being written', async () => {
    seedEvent()
    const rivals = new RivalCommitsBeforeInsertPhotoRepository(hashOf('sunset'), hashOf('cake'))

    const result = await uploadInto(rivals)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake'), aFile('tea')],
    })

    expect(outcomesOf(result)).toMatchObject([
      { kind: 'duplicate', photoId: 'rival-1' },
      { kind: 'duplicate', photoId: 'rival-2' },
      { kind: 'stored', photoId: 'photo-3' },
    ])
    // The outcome alone could not tell a stored photo from one reported and never written.
    expect((await rivals.list(EVENT)).items.map((photo) => photo.id).sort()).toEqual([
      'photo-3',
      'rival-1',
      'rival-2',
    ])
  })

  it('announces and publishes only what was stored when a file of the batch lost to a twin', async () => {
    seedEvent({ settings: { moderation: 'auto' } })
    const rival = new RivalCommitsBeforeInsertPhotoRepository(hashOf('sunset'))

    const result = await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(result.ok && result.value.published).toEqual(['photo-2'])
    expect(bus.published.map((event) => event.type)).toEqual(['photo.uploaded', 'photo.moderated'])
  })

  it('holds the per-guest photo limit when one guest uploads twice at the same moment', async () => {
    seedEvent({ settings: { maxPhotosPerGuest: 1 } })

    await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('cake')] }),
    ])

    expect(await photos.countByAuthor(EVENT, asGuestId('guest-1'))).toBe(1)
  })

  // ------------------------------------------- refused by the write transaction --

  const QUOTA_REFUSAL: PhotoRefusal = { reason: 'quotaExceeded', remaining: 512 }
  const LIMIT_REFUSAL: PhotoRefusal = { reason: 'photoLimitReached', already: 4 }

  const uploadInto = (repository: FakePhotoRepository): UploadPhotos =>
    build({ photos: repository })

  it('refuses the file the write turned away, with the code the endpoint answers 413 to', async () => {
    seedEvent()
    const full = new FullPhotoRepository(QUOTA_REFUSAL)

    const result = await uploadInto(full)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(refusal(result).code).toBe('event.quotaExceeded')
    expect(refusal(result).kind).toBe('quotaExceeded')
  })

  it('reports what the quota had left at the moment the write refused, not before', async () => {
    seedEvent()
    const full = new FullPhotoRepository(QUOTA_REFUSAL)

    const result = await uploadInto(full)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(refusal(result).details).toEqual({ remaining: 512, required: 1_000_000 })
  })

  it('names the per-guest limit when that is what the write refused', async () => {
    seedEvent()
    const full = new FullPhotoRepository(LIMIT_REFUSAL)

    const result = await uploadInto(full)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(refusal(result).code).toBe('event.photoLimitReached')
    expect(refusal(result).details).toEqual({ already: 4 })
  })

  it('removes the media of a photo the write turned away', async () => {
    seedEvent()
    const full = new FullPhotoRepository(QUOTA_REFUSAL)

    await uploadInto(full)({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(media.objectCount).toBe(0)
  })

  it('leaves the media alone when the row that won the race holds the same bytes', async () => {
    // Two guests sending the same photo in the same instant: media is addressed by
    // content, so the loser deleting "its" file would take the winner's slide with it.
    seedEvent()
    const lost = new LostRacePhotoRepository(hashOf('sunset'))

    await uploadInto(lost)({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(media.objectCount).toBe(3)
  })

  it('answers duplicate, not a refusal, for a turned-away photo whose bytes the album now holds', async () => {
    seedEvent()
    const lost = new LostRacePhotoRepository(hashOf('sunset'))

    const result = await uploadInto(lost)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('sunset')],
    })

    expect(outcomesOf(result)).toMatchObject([
      { kind: 'duplicate', photoId: 'winner' },
      { kind: 'duplicate', photoId: 'winner' },
    ])
  })

  it('does not tell a guest at their photo limit that the photograph they double-tapped was refused', async () => {
    // The limit is decided before the unique index is reached, so the second tap is turned
    // away for a photograph the first one just stored.
    seedEvent({ settings: { maxPhotosPerGuest: 2 } })
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1' }))

    const taps = await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
    ])

    expect(taps.flatMap((tap) => kinds(tap)).sort()).toEqual(['duplicate', 'stored'])
    expect(await photos.countByAuthor(EVENT, asGuestId('guest-1'))).toBe(2)
  })

  it('still refuses a photo the write turned away when no row holds its bytes', async () => {
    seedEvent()
    const full = new FullPhotoRepository(LIMIT_REFUSAL)

    const result = await uploadInto(full)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(kinds(result)).toEqual(['refused'])
  })

  it('answers every file when the unlink of a turned-away photo fails after the batch committed', async () => {
    // An unlink that throws here would leave the stored photo unannounced and answer a 500
    // for a photograph that is in the album.
    seedEvent({ quotaBytes: 1_500_000 })
    media.failDeletes()

    const results = await Promise.all([
      uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] }),
      uploadPhotos({ eventId: EVENT, author: OTHER_GUEST, files: [aFile('cake')] }),
    ])

    expect(results.flatMap((result) => kinds(result)).sort()).toEqual(['refused', 'stored'])
    expect(bus.published.map((event) => event.type)).toEqual(['photo.uploaded'])
    expect(logger.lines.map((line) => line.level)).toEqual(['warn'])
  })

  it('announces nothing for a photo the write turned away', async () => {
    seedEvent({ settings: { moderation: 'auto' } })
    const full = new FullPhotoRepository(QUOTA_REFUSAL)

    await uploadInto(full)({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(bus.published).toEqual([])
  })

  it('refuses the duplicate of a photo the write turned away, rather than naming a row that was never written', async () => {
    seedEvent()
    const full = new FullPhotoRepository(QUOTA_REFUSAL)

    const result = await uploadInto(full)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('sunset')],
    })

    expect(kinds(result)).toEqual(['refused', 'refused'])
  })

  // --------------------------------------------------------------- moderation --

  it('leaves a photo pending on a manually moderated event', async () => {
    seedEvent({ settings: { moderation: 'manual' } })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(result.ok && result.value.published).toEqual([])
    expect(only(await storedPhotos()).status).toBe('pending')
  })

  it('publishes on ingest with an automatic reviewer when the event moderates itself', async () => {
    seedEvent({ settings: { moderation: 'auto' } })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(result.ok && result.value.published).toEqual(['photo-1'])
    const photo = only(await storedPhotos())
    expect(photo.status).toBe('published')
    expect(photo.review?.kind).toBe('automatic')
  })

  it('announces the automatic decision as well as the upload, so the wall learns of it', async () => {
    seedEvent({ settings: { moderation: 'auto' } })

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(bus.published).toEqual([
      { type: 'photo.uploaded', eventId: EVENT, photoId: 'photo-1' },
      { type: 'photo.moderated', eventId: EVENT, photoId: 'photo-1', status: 'published' },
    ])
  })

  // ------------------------------------------------------------ partial batches --

  it('stores the files it can and names the one it cannot', async () => {
    seedEvent()
    images.script('invoice', { probeError: DomainError.invalid('image.unsupportedFormat') })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('invoice'), aFile('cake')],
    })

    expect(outcomesOf(result).map((outcome) => outcome.declaredName)).toEqual([
      'sunset.jpg',
      'invoice.jpg',
      'cake.jpg',
    ])
    expect(kinds(result)).toEqual(['stored', 'refused', 'stored'])
  })

  it('writes no row and announces nothing when every file of the request is refused', async () => {
    seedEvent()
    images.script('invoice', { probeError: DomainError.invalid('image.unsupportedFormat') })

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('invoice')] })

    expect(kinds(result)).toEqual(['refused'])
    expect(await storedPhotos()).toEqual([])
    expect(bus.published).toEqual([])
  })

  // ------------------------------------------------------------------ unwinding --

  it('removes the media this request wrote when a variant cannot be stored', async () => {
    seedEvent()
    // Four writes land: the first file entire, then one variant of the second.
    media.failWritesAfter(4)

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    expect(!result.ok && result.error.code).toBe('photo.mediaWriteFailed')
    expect(media.objectCount).toBe(0)
  })

  it('inserts no row when a media write fails, so no row can point at a missing file', async () => {
    seedEvent()
    media.failWritesAfter(0)

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(await storedPhotos()).toEqual([])
  })

  it('leaves media written by an earlier upload alone while unwinding this one', async () => {
    seedEvent()
    const earlier = aPhoto({ id: 'earlier', eventId: 'event-1' })
    photos.seed(earlier)
    await media.put(EVENT, earlier.contentHash, 'display', tagBytes('earlier'))
    media.failWritesAfter(1)

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(media.variantsOf(EVENT, earlier.contentHash)).toEqual(['display'])
  })

  it('never removes media a committed row names, however the request fails', async () => {
    // The twin commits while this request renders its second file; that file's first
    // write then fails, and the unwind runs with the first file's media on the disk.
    seedEvent()
    const rival = new RivalCommitsMidRequestPhotoRepository(hashOf('sunset'))
    media.failWritesAfter(3)

    const result = await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    const twin = await rival.findById(EVENT, asPhotoId('rival-1'))
    expect(!result.ok && result.error.code).toBe('photo.mediaWriteFailed')
    expect(twin === null ? [] : media.variantsOf(EVENT, twin.contentHash)).toEqual(MEDIA_VARIANTS)
  })

  it('still removes the media nothing names when it unwinds beside media something does', async () => {
    seedEvent()
    const rival = new RivalCommitsMidRequestPhotoRepository(hashOf('sunset'))
    media.failWritesAfter(5)

    await uploadInto(rival)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
    })

    // The twin's three variants stay; the two written of the second file go.
    expect(media.objectCount).toBe(3)
  })

  it('answers photo.saveFailed rather than throwing when the database stays locked for the lookups too', async () => {
    seedEvent()
    const locked = new LockedForGoodPhotoRepository()

    const result = await uploadInto(locked)({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset')],
    })

    expect(!result.ok && result.error.code).toBe('photo.saveFailed')
  })

  it('leaves the media for the sweep when it cannot ask whether a row names it', async () => {
    // A file a row names cannot be rebuilt; a file nothing names is swept. When the
    // question cannot be asked, the cheap mistake is the one to make.
    seedEvent()
    const locked = new LockedForGoodPhotoRepository()

    await uploadInto(locked)({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(media.objectCount).toBe(3)
  })

  it('removes the media it wrote when the rows cannot be inserted', async () => {
    seedEvent()
    const locked = new LockedPhotoRepository()
    const upload = build({ photos: locked })

    const result = await upload({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(!result.ok && result.error.code).toBe('photo.saveFailed')
    expect(media.objectCount).toBe(0)
  })

  it('refuses the whole request and unwinds when a rendered variant has no bytes at all', async () => {
    seedEvent()
    images.script('empty', { byteSizes: { original: 0, display: 0, thumb: 0 } })

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('empty')],
    })

    expect(!result.ok && result.error.code).toBe('photo.byteSizeInvalid')
    expect(media.objectCount).toBe(0)
    expect(await storedPhotos()).toEqual([])
  })

  it('stops the request and unwinds when the hasher does not return a digest', async () => {
    seedEvent()
    hasher.returnGarbage()

    const result = await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(!result.ok && result.error.code).toBe('photo.hashFailed')
    expect(!result.ok && result.error.kind).toBe('unexpected')
    expect(media.objectCount).toBe(0)
  })

  it('unwinds what the first file already wrote when the hasher fails on the second', async () => {
    seedEvent()
    hasher.returnGarbageAfter(1)

    const result = await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('harbour')],
    })

    expect(!result.ok && result.error.code).toBe('photo.hashFailed')
    expect(media.objectCount).toBe(0)
    expect(await storedPhotos()).toEqual([])
  })

  it('logs the cause when it unwinds, so an operator can tell a full disk from a bug', async () => {
    seedEvent()
    media.failWritesAfter(0)

    await uploadPhotos({ eventId: EVENT, author: GUEST, files: [aFile('sunset')] })

    expect(logger.lines.map((line) => line.level)).toEqual(['error'])
  })
})

describe.each(FILE_FORMS)('uploadPhotos and the mission tag (%s files)', (form) => {
  beforeEach(() => {
    fileForm = form
  })

  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let missions: FakeMissionRepository
  let media: InMemoryMediaStore
  let images: FakeImageProcessor
  let hasher: FakeContentHasher
  let bus: RecordingEventBus
  let logger: CapturingLogger
  let uploadPhotos: UploadPhotos

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    missions = new FakeMissionRepository(photos)
    media = new InMemoryMediaStore().forbidEnumeration('photo ingest')
    images = new FakeImageProcessor()
    hasher = new FakeContentHasher()
    bus = new RecordingEventBus()
    logger = new CapturingLogger()
    uploadPhotos = makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions,
      challenges: new FakeChallengeRepository(photos),
      media,
      imageProcessor: images,
      photoGate: aPassThroughGate(),
      hasher,
      bus,
      clock: new FakeClock(),
      ids: new SequentialIdGenerator(),
      logger,
      limits: { maxPixels: MAX_PIXELS },
    })

    events.seed(anEvent({ id: 'event-1' }), anEvent({ id: 'event-2', slug: 'gala', joinCode: 'Z3N9PT' }))
    missions.seed(
      aMission({ id: 'mission-1', eventId: 'event-1' }),
      aMission({ id: 'mission-gala', eventId: 'event-2' }),
    )
  })

  const send = async (missionId: MissionId | null, name = 'sunset') =>
    uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile(name)],
      ...(missionId === null ? {} : { missionId }),
    })

  it('files the photograph under the prompt the guest tapped', async () => {
    await send(asMissionId('mission-1'))

    const stored = (await photos.list(EVENT)).items
    expect(stored.map((photo) => photo.missionId)).toEqual(['mission-1'])
  })

  it('files every photograph of one request under it, because a guest picks once', async () => {
    await uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile('sunset'), aFile('cake')],
      missionId: asMissionId('mission-1'),
    })

    const stored = (await photos.list(EVENT)).items
    expect(stored.map((photo) => photo.missionId)).toEqual(['mission-1', 'mission-1'])
  })

  it('leaves a photograph untagged when the guest chose no prompt', async () => {
    await send(null)

    const stored = (await photos.list(EVENT)).items
    expect(stored.map((photo) => photo.missionId)).toEqual([null])
  })

  it('does not count the tag until the photograph is published', async () => {
    // The hardest rule in roadmap 2.1, seen from the ingest side: a tag is a claim.
    await send(asMissionId('mission-1'))

    const listed = await missions.listWithProgress(EVENT)
    expect(listed[0]?.progress).toEqual({ publishedPhotos: 0, completedByGuests: 0 })
  })

  it('counts it as soon as an auto-publish event publishes it', async () => {
    events.seed(anEvent({ id: 'event-1', settings: { moderation: 'auto' } }))

    await send(asMissionId('mission-1'))

    const listed = await missions.listWithProgress(EVENT)
    expect(listed[0]?.progress).toEqual({ publishedPhotos: 1, completedByGuests: 1 })
  })

  it('never files a photograph under another event"s prompt', async () => {
    // A mission id is the one identifier in this request the guest's phone chose. Without
    // the scoped lookup a phone at one wedding could file a photograph under a stranger's
    // prompt, and their wall would count it.
    const result = await send(asMissionId('mission-gala'))

    expect(result.ok).toBe(true)
    expect((await photos.list(EVENT)).items.map((photo) => photo.missionId)).toEqual([null])
    const gala = await missions.listWithProgress(asEventId('event-2'))
    expect(gala[0]?.progress.publishedPhotos).toBe(0)
  })

  it('keeps the photographs when the prompt they named is gone, and drops only the tag', async () => {
    // The host deleted the prompt while this phone was holding a stale checklist. The
    // bytes were never the problem — refusing them here removes them from the device on
    // the outbox path, which is a guest's evening spent on a typo correction.
    const result = await send(asMissionId('mission-ghost'))

    expect(result.ok).toBe(true)
    expect((await photos.list(EVENT)).items.map((photo) => photo.missionId)).toEqual([null])
    expect(bus.published).toEqual([{ type: 'photo.uploaded', eventId: EVENT, photoId: 'photo-1' }])
  })

  it('tells the operator about a tag it could not resolve, since that is a client bug', async () => {
    await send(asMissionId('mission-ghost'))

    expect(logger.messages('warn')).toContain(
      'an upload named a mission this event does not have; storing it untagged',
    )
  })
})

describe.each(FILE_FORMS)('uploadPhotos and the challenge tag (spec 18) (%s files)', (form) => {
  beforeEach(() => {
    fileForm = form
  })

  let photos: FakePhotoRepository
  let missions: FakeMissionRepository
  let challenges: FakeChallengeRepository
  let clock: FakeClock
  let logger: CapturingLogger
  let uploadPhotos: UploadPhotos

  const launch = async (
    input: { readonly id?: string; readonly eventId?: EventId; readonly missionId?: string } = {},
  ): Promise<Challenge> => {
    const prompt = MissionPrompt.create('un selfie')
    if (!prompt.ok) throw new Error('prompt')
    const started = Challenge.start(
      {
        eventId: input.eventId ?? EVENT,
        missionId: input.missionId === undefined ? null : asMissionId(input.missionId),
        prompt: prompt.value,
        durationSeconds: 120,
        createdBy: asUserId('host-1'),
      },
      asChallengeId(input.id ?? 'c1'),
      clock.now(),
    )
    if (!started.ok) throw new Error('challenge')
    await challenges.tryStart(started.value, clock.now())
    return started.value
  }

  beforeEach(() => {
    const events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    missions = new FakeMissionRepository(photos)
    challenges = new FakeChallengeRepository(photos)
    clock = new FakeClock()
    logger = new CapturingLogger()
    uploadPhotos = makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions,
      challenges,
      media: new InMemoryMediaStore().forbidEnumeration('photo ingest'),
      imageProcessor: new FakeImageProcessor(),
      photoGate: aPassThroughGate(),
      hasher: new FakeContentHasher(),
      bus: new RecordingEventBus(),
      clock,
      ids: new SequentialIdGenerator(),
      logger,
      limits: { maxPixels: MAX_PIXELS },
    })
    events.seed(anEvent({ id: 'event-1' }), anEvent({ id: 'event-2', slug: 'gala', joinCode: 'Z3N9PT' }))
    missions.seed(
      aMission({ id: 'mission-1', eventId: 'event-1' }),
      aMission({ id: 'mission-2', eventId: 'event-1', prompt: 'le gateau' }),
    )
  })

  const send = async (
    challengeId: string | null,
    missionId: MissionId | null = null,
    name = 'sunset',
  ) =>
    uploadPhotos({
      eventId: EVENT,
      author: GUEST,
      files: [aFile(name)],
      ...(challengeId === null ? {} : { challengeId: asChallengeId(challengeId) }),
      ...(missionId === null ? {} : { missionId }),
    })

  const stored = async () => (await photos.list(EVENT)).items

  it('files the photograph under the running challenge it names', async () => {
    await launch()

    await send('c1')

    expect((await stored()).map((photo) => photo.challengeId)).toEqual(['c1'])
  })

  it('files nothing under a challenge when the box was left out', async () => {
    await launch()

    await send(null)

    expect((await stored()).map((photo) => photo.challengeId)).toEqual([null])
  })

  it('drops the tag, and keeps the photograph, for a challenge of another event', async () => {
    await launch({ id: 'c-gala', eventId: asEventId('event-2') })

    const result = await send('c-gala')

    expect(result.ok).toBe(true)
    expect((await stored()).map((photo) => photo.challengeId)).toEqual([null])
    expect(logger.messages('warn')).toHaveLength(1)
  })

  it('drops the tag for a challenge that is not the latest or does not exist', async () => {
    await launch()

    await send('c-ghost')

    expect((await stored()).map((photo) => photo.challengeId)).toEqual([null])
  })

  it('accepts a late send up to a minute after the end, and drops the tag after', async () => {
    await launch()
    clock.advance(120_000 + 60_000)
    await send('c1')
    clock.advance(1)
    await send('c1', null, 'second')

    expect((await stored()).map((photo) => photo.challengeId).sort()).toEqual(['c1', null])
  })

  it('also files the photograph under the mission the challenge was launched from', async () => {
    await launch({ missionId: 'mission-1' })

    await send('c1')

    expect((await stored()).map((photo) => photo.missionId)).toEqual(['mission-1'])
  })

  it('keeps the challenge tag when the mission it was launched from is gone', async () => {
    await launch({ missionId: 'mission-1' })
    await missions.delete(EVENT, asMissionId('mission-1'))

    await send('c1')

    const [photo] = await stored()
    expect(photo?.challengeId).toBe('c1')
    expect(photo?.missionId).toBeNull()
  })

  it('leaves the mission the guest chose alone', async () => {
    await launch({ missionId: 'mission-1' })

    await send('c1', asMissionId('mission-2'))

    expect((await stored()).map((photo) => photo.missionId)).toEqual(['mission-2'])
  })

  it('files nothing under the challenge mission when the box was left out', async () => {
    await launch({ missionId: 'mission-1' })

    await send(null)

    expect((await stored()).map((photo) => photo.missionId)).toEqual([null])
  })
})

/**
 * The client's ceilings on the one public write (roadmap §10.5 / G2-05). Every photograph
 * the doubles above produce is exactly 1 MB, so a total is arithmetic a reader can do.
 *
 * Two events of **client-1** (`event-1`, `event-2`), one of **client-2** (`event-3`), and one
 * with **no client** (`event-4`).
 */
describe.each(FILE_FORMS)('uploadPhotos under a client’s ceilings (%s files)', (form) => {
  beforeEach(() => {
    fileForm = form
  })

  const MB = 1_000_000
  const EVENT_3 = asEventId('event-3')
  const EVENT_4 = asEventId('event-4')

  let clients: CountingClientRepository
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let media: InMemoryMediaStore
  let images: FakeImageProcessor
  let logger: CapturingLogger

  const buildWith = (photoRepo: FakePhotoRepository = photos): UploadPhotos =>
    makeUploadPhotos({
      events,
      clients,
      photos: photoRepo,
      missions: new FakeMissionRepository(photoRepo),
      challenges: new FakeChallengeRepository(photoRepo),
      media,
      imageProcessor: images,
      photoGate: aPassThroughGate(),
      hasher: new FakeContentHasher(),
      bus: new RecordingEventBus(),
      clock: new FakeClock(),
      ids: new SequentialIdGenerator(),
      logger,
      limits: { maxPixels: MAX_PIXELS },
    })

  /** What one client has, in the shape a test states it. */
  const seedClient = (id: string, ceilings: Partial<ClientCeilingsProps>): void => {
    clients.seed(aClient({ id, ceilings }))
  }

  beforeEach(() => {
    clients = new CountingClientRepository()
    events = new FakeEventRepository({ clients })
    photos = new FakePhotoRepository().chargeClientBytesFrom(clients)
    media = new InMemoryMediaStore().forbidEnumeration('photo ingest')
    images = new FakeImageProcessor()
    logger = new CapturingLogger()

    seedClient('client-1', { maxTotalBytes: 2 * MB })
    seedClient('client-2', {})
    events.seed(
      anEvent({ id: 'event-1', slug: 'mariage', joinCode: 'AAAAAA', clientId: 'client-1' }),
      anEvent({ id: 'event-2', slug: 'brunch', joinCode: 'BBBBBB', clientId: 'client-1' }),
      anEvent({ id: 'event-3', slug: 'gala', joinCode: 'CCCCCC', clientId: 'client-2' }),
      anEvent({ id: 'event-4', slug: 'solo', joinCode: 'DDDDDD' }),
    )
  })

  const send = (eventId: EventId, tag: string, upload: UploadPhotos = buildWith()) =>
    upload({ eventId, author: GUEST, files: [aFile(tag)] })

  it('accepts the photograph that exactly reaches max_total_bytes, and refuses the next with client.storageFull', async () => {
    const upload = buildWith()

    const first = await send(EVENT, 'one', upload)
    // 1 MB held after the first: the second fills the client to its 2 MB exactly.
    const reachesTheCeiling = await send(EVENT, 'two', upload)
    const pastIt = await send(EVENT, 'three', upload)

    expect(kinds(first)).toEqual(['stored'])
    expect(kinds(reachesTheCeiling)).toEqual(['stored'])
    expect(refusal(pastIt).code).toBe('client.storageFull')
    expect(refusal(pastIt).kind).toBe('quotaExceeded')
  })

  it('tells the guest what the file needed and nothing about what the client’s other events hold', async () => {
    const upload = buildWith()
    await send(EVENT, 'one', upload)
    await send(EVENT, 'two', upload)

    const result = await send(EVENT, 'three', upload)

    // `remaining` is the client's headroom, which is what its other events have not spent.
    expect(refusal(result).details).toEqual({ required: MB })
  })

  it('counts the other event of the same client, so two events cannot spend what one client shares', async () => {
    photos.seed(aPhoto({ id: 'held-1', eventId: 'event-2', byteSize: MB }))
    photos.seed(aPhoto({ id: 'held-2', eventId: 'event-2', byteSize: MB }))

    const result = await send(EVENT, 'sunset')

    expect(refusal(result).code).toBe('client.storageFull')
  })

  it('does not carry the client’s bytes to another client’s event', async () => {
    photos.seed(aPhoto({ id: 'held-1', eventId: 'event-2', byteSize: 2 * MB }))

    const result = await send(EVENT_3, 'sunset')

    expect(kinds(result)).toEqual(['stored'])
  })

  it('does not limit a client that has no max_total_bytes', async () => {
    photos.seed(aPhoto({ id: 'held-1', eventId: 'event-3', byteSize: 50 * MB }))

    const result = await send(EVENT_3, 'sunset')

    expect(kinds(result)).toEqual(['stored'])
  })

  it('refuses before it writes anything to the disk when the client is already full', async () => {
    photos.seed(aPhoto({ id: 'held-1', eventId: 'event-2', byteSize: 2 * MB }))
    // A disk that fails on its first write: a request that tried to store the photograph
    // would answer `photo.mediaWriteFailed`, not a named refusal.
    media.failWritesAfter(0)

    const result = await send(EVENT, 'sunset')

    expect(refusal(result).code).toBe('client.storageFull')
    expect(media.objectCount).toBe(0)
  })

  it('is enforced again where it is written: a sibling event that fills the client in between turns the photograph away', async () => {
    // The advisory check passed; then another guest, at the client's other event, committed.
    // The ceiling is only a ceiling because the repository decides it in its own transaction.
    class SiblingFillsFirst extends FakePhotoRepository {
      override async saveManyWithinLimits(
        eventId: EventId,
        batch: readonly Photo[],
        limits: Parameters<FakePhotoRepository['saveManyWithinLimits']>[2],
      ): Promise<readonly PhotoAdmission[]> {
        await this.save(aPhoto({ id: 'sibling', eventId: 'event-2', byteSize: 2 * MB }))
        return super.saveManyWithinLimits(eventId, batch, limits)
      }
    }
    const racing = new SiblingFillsFirst().chargeClientBytesFrom(clients)

    const result = await send(EVENT, 'sunset', buildWith(racing))

    expect(refusal(result).code).toBe('client.storageFull')
    expect(media.objectCount).toBe(0)
  })

  it('names the event’s own quota first when both ceilings are reached', async () => {
    events.seed(
      anEvent({
        id: 'event-1',
        slug: 'mariage',
        joinCode: 'AAAAAA',
        clientId: 'client-1',
        quotaBytes: MB,
      }),
    )
    const upload = buildWith()
    await send(EVENT, 'one', upload)

    const result = await send(EVENT, 'two', upload)

    expect(refusal(result).code).toBe('event.quotaExceeded')
  })

  it('judges an event against its client’s max_event_quota_bytes even when the event was created with more', async () => {
    seedClient('client-1', { maxTotalBytes: 100 * MB, maxEventQuotaBytes: MB })
    const upload = buildWith()
    await send(EVENT, 'one', upload)

    const result = await send(EVENT, 'two', upload)

    expect(refusal(result).code).toBe('event.quotaExceeded')
  })

  it('hands the write transaction the clamped quota too, so a sibling upload that fills the event in between is still refused by it', async () => {
    // The advisory check passed (nothing was stored when it looked); then another guest of the
    // same event committed a megabyte. Only the transaction can notice, and it can only notice
    // against the quota it is given — the stored 1 GB would admit this photograph.
    seedClient('client-1', { maxEventQuotaBytes: MB })
    class FillsTheEventFirst extends FakePhotoRepository {
      override async saveManyWithinLimits(
        eventId: EventId,
        batch: readonly Photo[],
        limits: Parameters<FakePhotoRepository['saveManyWithinLimits']>[2],
      ): Promise<readonly PhotoAdmission[]> {
        await this.save(aPhoto({ id: 'sibling', eventId, byteSize: MB }))
        return super.saveManyWithinLimits(eventId, batch, limits)
      }
    }
    const racing = new FillsTheEventFirst().chargeClientBytesFrom(clients)

    const result = await send(EVENT, 'sunset', buildWith(racing))

    expect(refusal(result).code).toBe('event.quotaExceeded')
    expect(media.objectCount).toBe(0)
  })

  it('does not raise an event’s own smaller quota up to the client’s ceiling', async () => {
    seedClient('client-1', { maxEventQuotaBytes: 100 * MB })
    events.seed(
      anEvent({
        id: 'event-1',
        slug: 'mariage',
        joinCode: 'AAAAAA',
        clientId: 'client-1',
        quotaBytes: MB,
      }),
    )
    const upload = buildWith()
    await send(EVENT, 'one', upload)

    const result = await send(EVENT, 'two', upload)

    expect(refusal(result).code).toBe('event.quotaExceeded')
  })

  it('never reads the clients for an event that has none, so a box with no clients asks nothing new', async () => {
    const result = await send(EVENT_4, 'sunset')

    expect(kinds(result)).toEqual(['stored'])
    expect(clients.contextReads).toBe(0)
  })

  it('stores a photograph for an event with no client under no ceiling at all, however much the clients hold', async () => {
    photos.seed(aPhoto({ id: 'held-1', eventId: 'event-2', byteSize: 50 * MB }))

    const result = await send(EVENT_4, 'sunset')

    expect(kinds(result)).toEqual(['stored'])
  })
})
