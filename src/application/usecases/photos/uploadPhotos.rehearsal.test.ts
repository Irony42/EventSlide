import { beforeEach, describe, expect, it } from 'vitest'
import type { PhotoAuthor } from '../../../domain/photos/photo'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asGuestId } from '../../../domain/shared/ids'
import { TEST_SESSION_MS } from '../../../domain/preparation/testSession'
import { anEvent, aPhoto, atPlus, type EventInput } from '../../testing/builders'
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
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { FakeSecretTokens } from '../../testing/fakeSecretTokens'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { makeUploadPhotos, type UploadFile, type UploadPhotos } from './uploadPhotos'

/**
 * **The rehearsal's photograph** (spec 38, ADR 0022), through the one public write.
 *
 * Every rule here is the rehearsal's: the key and the rehearsal's guest are both required, the door is a
 * draft or a live event and nothing else, there is one photograph per session, and the photograph is
 * marked, announced as a fact of its own, and counted nowhere.
 */

const EVENT = asEventId('event-1')
const OTHER_EVENT = asEventId('event-2')
const TEST_GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-test') }
const REAL_GUEST: PhotoAuthor = { kind: 'guest', guestId: asGuestId('guest-real') }
const TOKEN = 'secret-token'

/** Run once per way a file can arrive (bytes in hand, or a reader), like `uploadPhotos.test.ts`. */
const FILE_FORMS = ['eager', 'lazy'] as const
let fileForm: (typeof FILE_FORMS)[number] = 'eager'

const aFile = (tag: string): UploadFile =>
  fileForm === 'eager'
    ? { bytes: tagBytes(tag), declaredName: `${tag}.jpg` }
    : { read: async () => tagBytes(tag), declaredName: `${tag}.jpg` }

describe.each(FILE_FORMS)('uploadPhotos: the rehearsal (%s files)', (form) => {
  beforeEach(() => {
    fileForm = form
  })

  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let preparation: FakePreparationRepository
  let media: InMemoryMediaStore
  let bus: RecordingEventBus
  let clock: FakeClock
  let upload: UploadPhotos
  const secretTokens = new FakeSecretTokens()

  const counted: { eventId: string; metric: string; delta: number }[] = []

  const build = (prep: FakePreparationRepository = preparation): UploadPhotos =>
    makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions: new FakeMissionRepository(photos),
      challenges: new FakeChallengeRepository(photos),
      media,
      imageProcessor: new FakeImageProcessor(),
      photoGate: aPassThroughGate(),
      hasher: new FakeContentHasher(),
      bus,
      clock,
      ids: new SequentialIdGenerator(),
      logger: new CapturingLogger(),
      limits: { maxPixels: 50_000_000 },
      rehearsal: { preparation: prep, secretTokens },
      engagement: async (entry) => {
        counted.push(entry)
      },
    })

  beforeEach(async () => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    preparation = new FakePreparationRepository().withEvents(EVENT, OTHER_EVENT)
    media = new InMemoryMediaStore()
    bus = new RecordingEventBus()
    clock = new FakeClock()
    upload = build()
    await preparation.startTestSession(
      EVENT,
      secretTokens.digestOf(TOKEN),
      atPlus(TEST_SESSION_MS),
    )
  })

  const seed = (input: EventInput = {}): void => {
    events.seed(anEvent({ id: 'event-1', status: 'draft', ...input }))
  }

  const send = (over: Partial<Parameters<UploadPhotos>[0]> = {}) =>
    upload({
      eventId: EVENT,
      author: TEST_GUEST,
      files: [aFile('rehearsal')],
      testToken: TOKEN,
      authorIsTest: true,
      ...over,
    })

  const code = (result: Awaited<ReturnType<typeof send>>): string | null =>
    result.ok ? null : result.error.code

  it('counts no refusal for want of room when the rehearsal is the one refused (spec 44)', async () => {
    seed({ quotaBytes: 1_000 })
    photos.seed(aPhoto({ id: 'earlier', eventId: 'event-1', byteSize: 1_000 }))

    const result = await send()

    expect(result.ok && result.value.outcomes[0]?.kind).toBe('refused')
    expect(counted).toEqual([])
  })

  it('stores the photograph in a draft, marked as the rehearsal’s, and keeps it in the session', async () => {
    seed()

    const result = await send()

    expect(result.ok && result.value.outcomes[0]?.kind).toBe('stored')
    const kept = await photos.list(EVENT, { tests: 'only' })
    expect(kept.items.map((photo) => photo.isTest)).toEqual([true])
    expect((await preparation.findTestSession(EVENT))?.photoId).toBe(kept.items[0]?.id)
  })

  it('stores it in a live event too: the rehearsal is also a check an hour before', async () => {
    seed({ status: 'live' })

    const result = await send()

    expect(result.ok).toBe(true)
    expect((await photos.list(EVENT, { tests: 'only' })).items).toHaveLength(1)
  })

  it('announces a fact of its own and never a photograph uploaded, so no subscriber can handle it by omission', async () => {
    seed()

    await send()

    expect(bus.published).toEqual([{ type: 'preparation.testChanged', eventId: EVENT }])
  })

  it('announces no photograph moderated either, when automatic moderation publishes it', async () => {
    seed({ status: 'live', settings: { moderation: 'auto' } })

    const result = await send()

    expect(result.ok && result.value.published).toHaveLength(1)
    expect(bus.published.map((event) => event.type)).toEqual(['preparation.testChanged'])
  })

  it('leaves it pending under manual moderation, for the host to decide', async () => {
    seed({ status: 'live', settings: { moderation: 'manual' } })

    await send()

    expect((await photos.list(EVENT, { tests: 'only' })).items[0]?.status).toBe('pending')
  })

  it('refuses a second photograph in the session, and leaves no file of it', async () => {
    seed()
    await send()
    const filesAfterOne = media.variantsOf(
      EVENT,
      (await photos.list(EVENT, { tests: 'only' })).items[0]!.contentHash,
    )

    const second = await send({ files: [aFile('another')] })

    expect(code(second)).toBe('preparation.testAlreadySent')
    expect((await photos.list(EVENT, { tests: 'only' })).items).toHaveLength(1)
    expect(filesAfterOne).toEqual(['original', 'display', 'thumb'])
  })

  it('refuses the loser of two photographs sent at once, and erases it', async () => {
    seed()
    // Another photograph took the session's one place between this one's check and its row.
    const racing: FakePreparationRepository = Object.assign(preparation, {
      attachTestPhoto: async () => false,
    })

    const result = await build(racing)({
      eventId: EVENT,
      author: TEST_GUEST,
      files: [aFile('loser')],
      testToken: TOKEN,
      authorIsTest: true,
    })

    expect(code(result)).toBe('preparation.testAlreadySent')
    expect((await photos.list(EVENT, { tests: 'include' })).items).toEqual([])
    expect(await photos.listEventsHoldingTest()).toEqual([])
  })

  it('refuses a rehearsal’s guest with no key, and a key held by a real guest: both are an expired link', async () => {
    seed()

    const noKey = await upload({
      eventId: EVENT,
      author: TEST_GUEST,
      files: [aFile('x')],
      authorIsTest: true,
    })
    const realGuest = await send({ author: REAL_GUEST, authorIsTest: false })

    expect([code(noKey), code(realGuest)]).toEqual([
      'preparation.testTokenInvalid',
      'preparation.testTokenInvalid',
    ])
    expect(await photos.list(EVENT, { tests: 'include' })).toMatchObject({ items: [] })
  })

  it('refuses a wrong key, an expired one, and another event’s', async () => {
    seed()
    seedOtherEvent()
    await preparation.startTestSession(OTHER_EVENT, secretTokens.digestOf('other'), atPlus(1_000))

    const wrong = await send({ testToken: 'wrong' })
    const others = await send({ testToken: 'other' })
    clock.advance(TEST_SESSION_MS)
    const expired = await send()

    expect([code(wrong), code(others), code(expired)]).toEqual(Array(3).fill('preparation.testTokenInvalid'))
  })

  it('refuses a key that has not a plausible length before it hashes it', async () => {
    seed()

    expect(code(await send({ testToken: 'x'.repeat(129) }))).toBe('preparation.testTokenInvalid')
    expect(code(await send({ testToken: '' }))).toBe('preparation.testTokenInvalid')
  })

  it.each(['closed', 'archived'] as const)('does not open the door of a %s event, key or no key', async (status) => {
    seed({ status })

    expect(code(await send())).toBe('event.notAcceptingUploads')
  })

  it('is no way round a suspended client', async () => {
    seed({ clientSuspendedAt: atPlus(0) })

    expect(code(await send())).toBe('event.notAcceptingUploads')
  })

  it('refuses an event that does not exist', async () => {
    expect(code(await send({ eventId: asEventId('nobody') }))).toBe('event.notFound')
  })

  it('takes one file: a rehearsal is one photograph', async () => {
    seed()

    const result = await send({ files: [aFile('a'), aFile('b')] })

    expect(code(result)).toBe('preparation.testSingleFile')
    expect((await photos.list(EVENT, { tests: 'include' })).items).toEqual([])
  })

  it('leaves a real guest’s upload to a draft refused, exactly as it was', async () => {
    seed()

    const result = await upload({ eventId: EVENT, author: REAL_GUEST, files: [aFile('real')] })

    expect(code(result)).toBe('event.notAcceptingUploads')
  })

  it('announces nothing when the file was refused, and leaves the session free for another', async () => {
    seed()
    const images = new FakeImageProcessor()
    images.script('invoice', { probeError: DomainError.invalid('image.unsupportedFormat') })
    const refusing = makeUploadPhotos({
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
      clock,
      ids: new SequentialIdGenerator(),
      logger: new CapturingLogger(),
      limits: { maxPixels: 50_000_000 },
      rehearsal: { preparation, secretTokens },
    })

    const result = await refusing({
      eventId: EVENT,
      author: TEST_GUEST,
      files: [aFile('invoice')],
      testToken: TOKEN,
      authorIsTest: true,
    })

    expect(result.ok && result.value.outcomes[0]?.kind).toBe('refused')
    expect(bus.published).toEqual([])
    expect((await preparation.findTestSession(EVENT))?.photoId).toBeNull()
  })

  it('is refused as an expired link when the box has no rehearsal wired', async () => {
    seed()
    const bare = makeUploadPhotos({
      events,
      clients: new FakeClientRepository(),
      photos,
      missions: new FakeMissionRepository(photos),
      challenges: new FakeChallengeRepository(photos),
      media,
      imageProcessor: new FakeImageProcessor(),
      photoGate: aPassThroughGate(),
      hasher: new FakeContentHasher(),
      bus,
      clock,
      ids: new SequentialIdGenerator(),
      logger: new CapturingLogger(),
      limits: { maxPixels: 50_000_000 },
    })

    const result = await bare({
      eventId: EVENT,
      author: TEST_GUEST,
      files: [aFile('x')],
      testToken: TOKEN,
      authorIsTest: true,
    })

    expect(code(result)).toBe('preparation.testTokenInvalid')
  })

  it('is charged to nobody: not the event’s bytes, not a guest’s cap, not a count', async () => {
    seed({ status: 'live', settings: { maxPhotosPerGuest: 1 } })

    await send()

    expect(await photos.totalBytes(EVENT)).toBe(0)
    expect(await photos.countByAuthor(EVENT, asGuestId('guest-test'))).toBe(0)
    expect(await photos.countsByStatus(EVENT)).toEqual({
      pending: 0,
      published: 0,
      rejected: 0,
      hidden: 0,
    })
  })

  it('is not the duplicate of a real photograph with the same bytes, and stores its own', async () => {
    seed({ status: 'live' })
    const first = await upload({
      eventId: EVENT,
      author: REAL_GUEST,
      files: [aFile('same')],
    })
    expect(first.ok).toBe(true)

    const rehearsal = await send({ files: [aFile('same')] })

    expect(rehearsal.ok && rehearsal.value.outcomes[0]?.kind).toBe('stored')
    expect((await photos.list(EVENT, { tests: 'only' })).items).toHaveLength(1)
    expect((await photos.list(EVENT)).items).toHaveLength(1)
  })

  it('answers no prompt and carries no caption', async () => {
    seed({ settings: { allowCaptions: false } })

    const result = await send({ caption: 'un mot' })

    expect(result.ok).toBe(true)
    expect((await photos.list(EVENT, { tests: 'only' })).items[0]?.caption).toBeNull()
  })

  const seedOtherEvent = (): void => {
    events.seed(anEvent({ id: 'event-2', slug: 'autre', joinCode: 'Z3N9PT', status: 'draft' }))
  }
})
