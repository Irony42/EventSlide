import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  asClientId,
  asEventId,
  asGuestId,
  asPhotoId,
  asUserId,
  type ClientId,
  type ClipJobId,
  type EventId,
} from '../../../domain/shared/ids'
import type { Photo, PhotoReview } from '../../../domain/photos/photo'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import type {
  PhotoAdmission,
  PhotoAdmissionLimits,
  PhotoQuery,
  PhotoRepository,
} from '../../ports/photoRepository'
import { UnreadableCursorError } from '../../ports/photoRepository'
import { ContentHash } from '../../../domain/photos/contentHash'
import { AT, aClip, aPhoto, atPlus } from '../builders'

/** A stable 64-hex digest for a seed, as the builders take it: a plain string. */
const hexOf = (seed: string): string => seed.padEnd(64, '0').slice(0, 64)

const hashOf = (seed: string): ContentHash => {
  const result = ContentHash.create(hexOf(seed))
  if (!result.ok) throw new Error(`bad fixture hash: ${seed}`)
  return result.value
}

/**
 * The shared `PhotoRepository` contract.
 *
 * Run by the SQLite adapter and by `FakePhotoRepository`. That is the whole point: a
 * fake that drifts from the adapter turns every use-case test in the suite into a lie,
 * and the drift is invisible until an evening at a venue. Adding a port method means
 * adding a case here.
 *
 * The cross-event cases are the most important tests in this codebase. Tenant
 * isolation in this product *is* "was the event id part of the query", so every scoped
 * method is asked for a real id under the wrong event and must miss.
 */

/**
 * Rows the subject must already hold, because `photos` carries foreign keys to
 * `events`, `guests` and `users`. A `:memory:` adapter harness seeds these before
 * handing the repository over; the fake needs nothing.
 */
export const PHOTO_CONTRACT_FIXTURES = {
  /** The brunch is only ever a *different client's* event, in the byte-ceiling cases. */
  eventIds: ['evt-wedding', 'evt-gala', 'evt-brunch'],
  /** `guest-lea` and `guest-nils` belong to the wedding, `guest-sam` to the gala. */
  guestIds: ['guest-lea', 'guest-nils', 'guest-sam'],
  /** A host, as an author and as the reviewer on a host decision. */
  userIds: ['user-host'],
} as const

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const LEA = asGuestId('guest-lea')
const NILS = asGuestId('guest-nils')
const SAM = asGuestId('guest-sam')
const HOST = asUserId('user-host')

const AUTOMATIC: PhotoReview = { kind: 'automatic', at: AT }

/**
 * Fail in the arrange step rather than feed a bogus cursor into the act, so a missing
 * cursor is reported as a missing cursor instead of as a rejected read.
 */
const requireCursor = (page: { readonly nextCursor: string | null }): string => {
  if (page.nextCursor === null) throw new Error('expected a page to report a next cursor')
  return page.nextCursor
}

/**
 * Every id of a listing, read one page at a time with the cursor each page handed back.
 *
 * Bounded, so a cursor that never advances ends in a failure naming the repeat rather
 * than in a test that hangs until the runner's timeout: a paging bug has to be reported
 * as a paging bug.
 */
const pageThrough = async (
  repo: PhotoRepository,
  eventId: EventId,
  limit: number,
  query: Omit<PhotoQuery, 'limit' | 'cursor'> = {},
): Promise<readonly string[]> => {
  const seen: string[] = []
  let cursor: string | undefined
  for (let pages = 0; pages < 50; pages += 1) {
    const page = await repo.list(
      eventId,
      cursor === undefined ? { ...query, limit } : { ...query, limit, cursor },
    )
    seen.push(...page.items.map((photo) => photo.id))
    if (page.nextCursor === null) return seen
    cursor = page.nextCursor
  }
  throw new Error(`paging with limit ${limit} never reached the last page; saw ${seen.join(', ')}`)
}

/**
 * What a subject must provide beyond the port itself.
 *
 * `stageClipBytes` is here because the event byte quota is **one number over two
 * tables**, and only half of it belongs to this port. The SQLite adapter reads
 * `clip_jobs` inside the same statement as its `SUM(byte_size)`; the fake is handed the
 * clip queue through `chargeStagedBytesFrom`. Those are two different mechanisms for one
 * rule, which is exactly the shape of drift this suite exists to catch — and until this
 * existed, every use-case test in the repository ran against a fake that could disagree
 * with production about the one number the quota is.
 *
 * Required rather than optional on purpose: an implementation that cannot answer it
 * cannot be trusted with a quota.
 */
export interface PhotoRepositorySubject {
  readonly repo: PhotoRepository
  /**
   * Put a staged clip source of this size on the event's disk, queued and unfinished,
   * and answer with the job holding it — so a caller can name it as the one a batch is
   * replacing rather than adding to.
   */
  stageClipBytes: (eventId: EventId, byteSize: number) => Promise<ClipJobId>
  /**
   * Make these the events of one client, by whatever route the implementation has: a
   * `clients` row and `events.client_id` in SQLite, the link the clients fake keeps. A
   * client's byte ceiling is judged over **its events**, so a case about it has to be able
   * to say which those are.
   */
  placeEventsInClient: (clientId: ClientId, eventIds: readonly EventId[]) => Promise<void>
  readonly dispose?: () => Promise<void>
}

export const photoRepositoryContract = (
  name: string,
  makeSubject: () => Promise<PhotoRepositorySubject>,
): void => {
  describe(`PhotoRepository contract: ${name}`, () => {
    let repo: PhotoRepository
    let stageClipBytes: (eventId: EventId, byteSize: number) => Promise<ClipJobId>
    let placeEventsInClient: (clientId: ClientId, eventIds: readonly EventId[]) => Promise<void>
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repo = subject.repo
      stageClipBytes = subject.stageClipBytes
      placeEventsInClient = subject.placeEventsInClient
      dispose = subject.dispose
    })

    afterEach(async () => {
      await dispose?.()
    })

    /**
     * Arrange-step seeding. One `save` per photo on purpose: the only batch insert on
     * this port is `saveManyWithinLimits`, and putting a limits object into twenty
     * arrange steps would say the test cared about the quota when it does not.
     */
    const saveAll = async (photos: readonly Photo[]): Promise<void> => {
      for (const photo of photos) await repo.save(photo)
    }

    /** No cap, and a quota far larger than any fixture: "insert these, unimpeded". */
    const NO_LIMITS: PhotoAdmissionLimits = {
      quotaBytes: Number.MAX_SAFE_INTEGER,
      maxPhotosPerGuest: null,
    }

    const admit = async (
      photos: readonly Photo[],
      limits: PhotoAdmissionLimits = NO_LIMITS,
    ): Promise<readonly PhotoAdmission[]> => repo.saveManyWithinLimits(WEDDING, photos, limits)

    /** A verdict list read as `null` for admitted and the reason for the rest. */
    const reasons = (admissions: readonly PhotoAdmission[]): readonly (string | null)[] =>
      admissions.map((admission) => admission.refusal?.reason ?? null)

    // ------------------------------------------------------------ round trip --

    it('round-trips every field of a saved photo', async () => {
      const photo = aPhoto({
        id: 'p1',
        eventId: WEDDING,
        author: { kind: 'guest', id: LEA },
        status: 'published',
        byteSize: 2_048,
        width: 1_600,
        height: 1_200,
        caption: 'Les mariés arrivent',
        createdAt: atPlus(5_000),
        review: { kind: 'host', userId: HOST, at: atPlus(9_000) },
      })

      await repo.save(photo)
      const stored = await repo.findById(WEDDING, asPhotoId('p1'))

      expect(stored?.eventId).toBe(WEDDING)
      expect(stored?.status).toBe('published')
      expect(stored?.byteSize).toBe(2_048)
      expect(stored?.dimensions.width).toBe(1_600)
      expect(stored?.dimensions.height).toBe(1_200)
      expect(stored?.caption?.value).toBe('Les mariés arrivent')
      expect(stored?.contentHash.value).toBe(photo.contentHash.value)
      expect(stored?.createdAt.toISOString()).toBe(atPlus(5_000).toISOString())
      expect(stored?.author).toEqual({ kind: 'guest', guestId: LEA })
      expect(stored?.review).toEqual({ kind: 'host', userId: HOST, at: atPlus(9_000) })
    })

    it('round-trips a photo uploaded by a host rather than a guest', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'host', id: HOST } }))

      const stored = await repo.findById(WEDDING, asPhotoId('p1'))

      expect(stored?.author).toEqual({ kind: 'host', userId: HOST })
    })

    it('round-trips a photo with no caption and no moderation decision', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending', caption: null }))

      const stored = await repo.findById(WEDDING, asPhotoId('p1'))

      expect(stored?.caption).toBeNull()
      expect(stored?.review).toBeNull()
    })

    it('replaces the stored row when the same photo is saved again', async () => {
      const photo = aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' })
      await repo.save(photo)

      const published = photo.publish({ kind: 'automatic' }, atPlus(1_000))
      await repo.save(published.ok ? published.value : photo)

      expect((await repo.findById(WEDDING, asPhotoId('p1')))?.status).toBe('published')
    })

    // ----------------------------------------------------------------- misses --

    it('returns null for a photo id that does not exist', async () => {
      expect(await repo.findById(WEDDING, asPhotoId('nope'))).toBeNull()
    })

    it('returns null for a photo that belongs to another event', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: GALA, author: { kind: 'guest', id: SAM } }))

      expect(await repo.findById(WEDDING, asPhotoId('p1'))).toBeNull()
    })

    it('returns null for a content hash held only by another event', async () => {
      const gala = aPhoto({ id: 'p1', eventId: GALA, author: { kind: 'guest', id: SAM } })
      await repo.save(gala)

      expect(await repo.findByContentHash(WEDDING, gala.contentHash)).toBeNull()
    })

    it('finds a photo by its content hash inside its own event', async () => {
      const photo = aPhoto({ id: 'p1', eventId: WEDDING })
      await repo.save(photo)

      expect((await repo.findByContentHash(WEDDING, photo.contentHash))?.id).toBe('p1')
    })

    // ---------------------------------------------- who still names these bytes --

    it('names the row that holds a digest as its own content', async () => {
      const photo = aPhoto({ id: 'p1', eventId: WEDDING })
      await repo.save(photo)

      expect(await repo.findIdsReferencing(WEDDING, photo.contentHash)).toEqual(['p1'])
    })

    it('names every clip that shares a poster, which is the digest that can be shared', async () => {
      // A poster is a deterministic 640-max-edge JPEG of a frame one second in — or the
      // midpoint of a shorter clip, since a phone's first frame is usually black — so two
      // clips whose opening second looks the same are byte-identical. `content_hash` has
      // a unique index and can never collide; this one has none, and a delete that did not
      // ask turned the surviving clip into a broken tile while its mp4 still played.
      await saveAll([
        aClip({ id: 'c1', eventId: WEDDING, clip: { posterHash: hexOf('beef') } }),
        aClip({ id: 'c2', eventId: WEDDING, clip: { posterHash: hexOf('beef') } }),
      ])

      const holders = await repo.findIdsReferencing(WEDDING, hashOf('beef'))

      expect([...holders].sort()).toEqual(['c1', 'c2'])
    })

    it('never names another event’s row, so one event cannot free another’s file', async () => {
      const gala = aClip({
        id: 'c1',
        eventId: GALA,
        author: { kind: 'guest', id: SAM },
        clip: { posterHash: hexOf('beef') },
      })
      await repo.save(gala)

      expect(await repo.findIdsReferencing(WEDDING, hashOf('beef'))).toEqual([])
    })

    it('names nothing for a digest this event has never held', async () => {
      expect(await repo.findIdsReferencing(WEDDING, hashOf('beef'))).toEqual([])
    })

    it('names every digest this event’s rows hold, in one answer', async () => {
      // The set form the reconciliation sweep reads, instead of one seek per object on the
      // connection that is also serving uploads and the projector.
      const photo = aPhoto({ id: 'p1', eventId: WEDDING })
      const clip = aClip({ id: 'c1', eventId: WEDDING, clip: { posterHash: hexOf('beef') } })
      await saveAll([photo, clip])

      const digests = await repo.listReferencedDigests(WEDDING)

      expect(digests.has(photo.contentHash.value)).toBe(true)
      expect(digests.has(clip.contentHash.value)).toBe(true)
      // The poster too: it is the digest with no unique index, and the one a delete can
      // take from another clip.
      expect(digests.has(hexOf('beef'))).toBe(true)
    })

    it('names nothing from another event', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: GALA, author: { kind: 'guest', id: SAM } }))

      expect((await repo.listReferencedDigests(WEDDING)).size).toBe(0)
    })

    // --------------------------------------------------------------- ordering --

    it('lists newest first', async () => {
      await saveAll([
        aPhoto({ id: 'p-old', eventId: WEDDING, createdAt: atPlus(0) }),
        aPhoto({ id: 'p-new', eventId: WEDDING, createdAt: atPlus(2_000) }),
        aPhoto({ id: 'p-mid', eventId: WEDDING, createdAt: atPlus(1_000) }),
      ])

      const page = await repo.list(WEDDING)

      expect(page.items.map((photo) => photo.id)).toEqual(['p-new', 'p-mid', 'p-old'])
    })

    it('breaks a timestamp tie by descending id, in the same direction as the clock', async () => {
      /**
       * Two clients agreeing is half the requirement, and it is the half this test used
       * to state. The other half is that the tie-break runs the **same way** as the
       * primary sort, and it did not: the list is newest-first while ties came out
       * oldest-id-first, so a burst of uploads inside one millisecond appeared reversed
       * against everything around it.
       *
       * Worse for anyone trying to photograph a wall: whether two photos tie at all
       * depends on how fast the machine is, so the *relative* order of two uploads
       * flipped between runs. That cost three red visual jobs before it was understood —
       * the wall rendered a different composition, which reads as "78% of pixels
       * changed" on a branch that touched no rendering.
       *
       * With both keys descending the order no longer depends on whether the clock
       * separated them. Production ids are random UUIDs, so within a tie the order is
       * arbitrary either way; what changes is that it is now *stable*.
       */
      await saveAll([
        aPhoto({ id: 'p-b', eventId: WEDDING, createdAt: AT }),
        aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: AT }),
        aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: AT }),
      ])

      const page = await repo.list(WEDDING)

      expect(page.items.map((photo) => photo.id)).toEqual(['p-c', 'p-b', 'p-a'])
    })

    it('puts a tied photo in the same place as one the clock did separate', async () => {
      // The property the direction buys, stated on its own: the order of two uploads
      // must not depend on whether the machine was fast enough to give them the same
      // timestamp. `p-2` is the later upload in both arrangements and leads in both.
      await saveAll([
        aPhoto({ id: 'p-1', eventId: WEDDING, createdAt: AT }),
        aPhoto({ id: 'p-2', eventId: WEDDING, createdAt: AT }),
      ])
      const tied = (await repo.list(WEDDING)).items.map((photo) => photo.id)

      await repo.delete(WEDDING, asPhotoId('p-1'))
      await repo.delete(WEDDING, asPhotoId('p-2'))
      await saveAll([
        aPhoto({ id: 'p-1', eventId: WEDDING, createdAt: AT }),
        aPhoto({ id: 'p-2', eventId: WEDDING, createdAt: atPlus(1) }),
      ])
      const separated = (await repo.list(WEDDING)).items.map((photo) => photo.id)

      expect(tied).toEqual(separated)
    })

    it('lists only the requested event', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING }))
      await repo.save(aPhoto({ id: 'p2', eventId: GALA, author: { kind: 'guest', id: SAM } }))

      const page = await repo.list(WEDDING)

      expect(page.items.map((photo) => photo.id)).toEqual(['p1'])
    })

    // -------------------------------------------------------------- filtering --

    const statuses: readonly PhotoStatus[] = ['pending', 'published', 'rejected', 'hidden']

    it.each(statuses)('filters the listing down to %s', async (status) => {
      await saveAll(
        statuses.map((each) => aPhoto({ id: `p-${each}`, eventId: WEDDING, status: each })),
      )

      const page = await repo.list(WEDDING, { statuses: [status] })

      expect(page.items.map((photo) => photo.id)).toEqual([`p-${status}`])
    })

    it('accepts several statuses at once', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'hidden', createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p3', eventId: WEDDING, status: 'rejected', createdAt: atPlus(0) }),
      ])

      const page = await repo.list(WEDDING, { statuses: ['published', 'hidden'] })

      expect(page.items.map((photo) => photo.id)).toEqual(['p1', 'p2'])
    })

    it('filters the listing by author', async () => {
      await saveAll([
        aPhoto({ id: 'p-lea', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
        aPhoto({ id: 'p-nils', eventId: WEDDING, author: { kind: 'guest', id: NILS } }),
      ])

      const page = await repo.list(WEDDING, { authoredBy: LEA })

      expect(page.items.map((photo) => photo.id)).toEqual(['p-lea'])
    })

    it('never attributes a host upload to a guest', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'host', id: HOST } }))

      const page = await repo.list(WEDDING, { authoredBy: LEA })

      expect(page.items).toEqual([])
    })

    // ------------------------------------------------------------- pagination --

    it('pages through the listing without repeating or skipping a photo', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, createdAt: atPlus(0) }),
        aPhoto({ id: 'p2', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p3', eventId: WEDDING, createdAt: atPlus(2_000) }),
      ])

      const first = await repo.list(WEDDING, { limit: 2 })
      const second = await repo.list(WEDDING, { limit: 2, cursor: requireCursor(first) })

      expect(first.items.map((photo) => photo.id)).toEqual(['p3', 'p2'])
      expect(second.items.map((photo) => photo.id)).toEqual(['p1'])
    })

    /**
     * Ties are routine, not an edge case: a multi-file upload stamps every file of the
     * batch with one `createdAt`, so a page boundary landing inside a run of equal
     * timestamps is the ordinary case for the album's first big upload. The keyset is
     * `(createdAt, id)` in `createdAt DESC, id DESC` order, so the cursor's own row is
     * excluded and every row that sorts after it — the tied ones with a *smaller* id
     * included — is not. A predicate that gets the id comparison backwards passes every
     * test with distinct timestamps, which is how one shipped.
     */
    describe('paging through photos that share a timestamp', () => {
      const MIXED = [
        aPhoto({ id: 'p-1', eventId: WEDDING, createdAt: atPlus(0) }),
        aPhoto({ id: 'p-b', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-2', eventId: WEDDING, createdAt: atPlus(2_000) }),
        aPhoto({ id: 'p-e', eventId: WEDDING, createdAt: atPlus(3_000) }),
        aPhoto({ id: 'p-d', eventId: WEDDING, createdAt: atPlus(3_000) }),
      ]
      // Newest first, and inside each tie by id descending.
      const IN_ORDER = ['p-e', 'p-d', 'p-2', 'p-c', 'p-b', 'p-a', 'p-1']

      it.each([1, 2, 3])(
        'returns every photo once, in order, with a page of %i among ties and other timestamps',
        async (limit) => {
          await saveAll(MIXED)

          expect(await pageThrough(repo, WEDDING, limit)).toEqual(IN_ORDER)
        },
      )

      it.each([1, 2, 3])(
        'returns every photo once, in order, when all of them share one timestamp and the page is %i',
        async (limit) => {
          // Four, so that a page of three still ends inside the run instead of swallowing it.
          await saveAll([
            aPhoto({ id: 'p-b', eventId: WEDDING, createdAt: AT }),
            aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: AT }),
            aPhoto({ id: 'p-d', eventId: WEDDING, createdAt: AT }),
            aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: AT }),
          ])

          expect(await pageThrough(repo, WEDDING, limit)).toEqual(['p-d', 'p-c', 'p-b', 'p-a'])
        },
      )

      it('resumes at the tied photo that sorts next, neither repeating the first page nor skipping the last row', async () => {
        await saveAll([
          aPhoto({ id: 'p-b', eventId: WEDDING, createdAt: AT }),
          aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: AT }),
          aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: AT }),
        ])

        const first = await repo.list(WEDDING, { limit: 2 })
        const second = await repo.list(WEDDING, { limit: 2, cursor: requireCursor(first) })

        expect(first.items.map((photo) => photo.id)).toEqual(['p-c', 'p-b'])
        expect(second.items.map((photo) => photo.id)).toEqual(['p-a'])
        expect(second.nextCursor).toBeNull()
      })

      it.each([1, 2])(
        'keeps the status filter across a boundary inside a tie, with a page of %i',
        async (limit) => {
          await saveAll([
            aPhoto({ id: 'p-a', eventId: WEDDING, status: 'published', createdAt: AT }),
            aPhoto({ id: 'p-b', eventId: WEDDING, status: 'pending', createdAt: AT }),
            aPhoto({ id: 'p-c', eventId: WEDDING, status: 'published', createdAt: AT }),
            aPhoto({ id: 'p-d', eventId: WEDDING, status: 'published', createdAt: AT }),
          ])

          expect(await pageThrough(repo, WEDDING, limit, { statuses: ['published'] })).toEqual([
            'p-d',
            'p-c',
            'p-a',
          ])
        },
      )

      it('never lets a tied photo of another event into the page', async () => {
        await saveAll([
          aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: AT }),
          aPhoto({ id: 'p-b', eventId: GALA, createdAt: AT }),
          aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: AT }),
          aPhoto({ id: 'p-d', eventId: GALA, createdAt: AT }),
        ])

        expect(await pageThrough(repo, WEDDING, 1)).toEqual(['p-c', 'p-a'])
        expect(await pageThrough(repo, GALA, 1)).toEqual(['p-d', 'p-b'])
      })
    })

    describe('newest decision first (the moderation queue of published photos)', () => {
      it('orders by the instant of the review, not of the upload', async () => {
        await saveAll([
          aPhoto({
            id: 'p-old',
            eventId: WEDDING,
            createdAt: atPlus(0),
            review: { kind: 'automatic', at: atPlus(9_000) },
          }),
          aPhoto({
            id: 'p-new',
            eventId: WEDDING,
            createdAt: atPlus(5_000),
            review: { kind: 'automatic', at: atPlus(6_000) },
          }),
          aPhoto({
            id: 'p-mid',
            eventId: WEDDING,
            createdAt: atPlus(2_000),
            review: { kind: 'automatic', at: atPlus(7_000) },
          }),
        ])

        const page = await repo.list(WEDDING, { recentlyDecided: true })

        expect(page.items.map((photo) => photo.id)).toEqual(['p-old', 'p-mid', 'p-new'])
      })

      it('applies the limit after that order, and refuses a cursor', async () => {
        await saveAll([
          aPhoto({
            id: 'p-1',
            eventId: WEDDING,
            createdAt: atPlus(0),
            review: { kind: 'automatic', at: atPlus(9_000) },
          }),
          aPhoto({
            id: 'p-2',
            eventId: WEDDING,
            createdAt: atPlus(5_000),
            review: { kind: 'automatic', at: atPlus(6_000) },
          }),
        ])

        const page = await repo.list(WEDDING, { recentlyDecided: true, limit: 1 })

        expect(page.items.map((photo) => photo.id)).toEqual(['p-1'])
        await expect(
          repo.list(WEDDING, { recentlyDecided: true, cursor: page.nextCursor ?? 'x:y' }),
        ).rejects.toThrow()
      })
    })

    describe('chronological order and a frozen instant (photo book)', () => {
      const MIXED_ASC = [
        aPhoto({ id: 'p-1', eventId: WEDDING, createdAt: atPlus(0) }),
        aPhoto({ id: 'p-b', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-a', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-c', eventId: WEDDING, createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p-2', eventId: WEDDING, createdAt: atPlus(2_000) }),
      ]

      it('lists oldest first, ties by ascending id, when asked for ascending order', async () => {
        await saveAll(MIXED_ASC)

        const page = await repo.list(WEDDING, { order: 'asc' })

        expect(page.items.map((photo) => photo.id)).toEqual(['p-1', 'p-a', 'p-b', 'p-c', 'p-2'])
      })

      it('still lists newest first when the order is named descending', async () => {
        await saveAll(MIXED_ASC)

        const page = await repo.list(WEDDING, { order: 'desc' })

        expect(page.items.map((photo) => photo.id)).toEqual(['p-2', 'p-c', 'p-b', 'p-a', 'p-1'])
      })

      it.each([1, 2, 3])(
        'pages an ascending listing once each, through ties, with a page of %i',
        async (limit) => {
          await saveAll(MIXED_ASC)

          expect(await pageThrough(repo, WEDDING, limit, { order: 'asc' })).toEqual([
            'p-1',
            'p-a',
            'p-b',
            'p-c',
            'p-2',
          ])
        },
      )

      it('keeps only photographs created at or before the instant, the instant included', async () => {
        await saveAll(MIXED_ASC)

        const page = await repo.list(WEDDING, { order: 'asc', until: atPlus(1_000) })

        expect(page.items.map((photo) => photo.id)).toEqual(['p-1', 'p-a', 'p-b', 'p-c'])
      })

      it('carries the instant across a page boundary', async () => {
        await saveAll(MIXED_ASC)

        expect(await pageThrough(repo, WEDDING, 2, { order: 'asc', until: atPlus(1_000) })).toEqual(
          ['p-1', 'p-a', 'p-b', 'p-c'],
        )
      })

      it('never lists a photograph of another event in an ascending listing', async () => {
        await saveAll([
          aPhoto({ id: 'mine', eventId: WEDDING, createdAt: atPlus(0) }),
          aPhoto({
            id: 'theirs',
            eventId: GALA,
            author: { kind: 'guest', id: SAM },
            createdAt: atPlus(1_000),
          }),
        ])

        const page = await repo.list(WEDDING, { order: 'asc' })

        expect(page.items.map((photo) => photo.id)).toEqual(['mine'])
      })
    })

    it('reports no cursor on the last page', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, createdAt: atPlus(0) }),
        aPhoto({ id: 'p2', eventId: WEDDING, createdAt: atPlus(1_000) }),
      ])

      const page = await repo.list(WEDDING, { limit: 2 })

      expect(page.nextCursor).toBeNull()
    })

    it('reports no cursor for an event with no photos', async () => {
      const page = await repo.list(WEDDING, { limit: 10 })

      expect(page).toEqual({ items: [], nextCursor: null })
    })

    it('carries the status filter across a page boundary', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'published', createdAt: atPlus(0) }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'pending', createdAt: atPlus(1_000) }),
        aPhoto({ id: 'p3', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
      ])

      const first = await repo.list(WEDDING, { statuses: ['published'], limit: 1 })
      const second = await repo.list(WEDDING, {
        statuses: ['published'],
        limit: 1,
        cursor: requireCursor(first),
      })

      expect(first.items.map((photo) => photo.id)).toEqual(['p3'])
      expect(second.items.map((photo) => photo.id)).toEqual(['p1'])
    })

    it.each(['not-a-cursor', 'e30', 'bnVsbA', String.fromCharCode(0)])(
      'rejects a cursor it did not issue with its own error, without quoting it (%j)',
      async (cursor) => {
        // Silently restarting from page one would show a guest an album that repeats
        // itself forever instead of surfacing the paging bug.
        const refusal = await repo.list(WEDDING, { cursor }).catch((error: unknown) => error)

        expect(refusal).toBeInstanceOf(UnreadableCursorError)
        // The whole message: it has no room for what the caller sent.
        expect(refusal).toMatchObject({
          message: 'PhotoRepository.list received a cursor it did not issue',
        })
      },
    )

    it.each([0, -1, 1.5])('rejects a limit of %s', async (limit) => {
      // `LIMIT 0` would answer with an empty page and no cursor, which a caller reads
      // as "the album ended".
      await expect(repo.list(WEDDING, { limit })).rejects.toThrow()
    })

    // ------------------------------------------------ the point of interest (spec 53, P2) --

    describe('the automatic point of interest', () => {
      const id = asPhotoId
      const POINT = { x: 0.25, y: 0.75 }

      it('keeps the one a photograph arrived with', async () => {
        await saveAll([aPhoto({ id: 'p-a', eventId: WEDDING, autoFocal: POINT })])

        expect((await repo.findById(WEDDING, id('p-a')))?.autoFocal).toEqual(POINT)
        expect(await repo.listAwaitingAutoFocal(WEDDING)).toEqual([])
      })

      it('lists the stills without one, oldest first, and leaves the rehearsal’s and the clips out', async () => {
        await saveAll([
          aPhoto({ id: 'p-late', eventId: WEDDING, createdAt: atPlus(2_000) }),
          aPhoto({ id: 'p-early', eventId: WEDDING, createdAt: atPlus(1_000) }),
          aPhoto({ id: 'p-clip', eventId: WEDDING, clip: {} }),
          aPhoto({ id: 'p-test', eventId: WEDDING, isTest: true }),
          aPhoto({ id: 'p-gala', eventId: GALA }),
        ])

        expect((await repo.listAwaitingAutoFocal(WEDDING)).map((photo) => photo.id)).toEqual([
          'p-early',
          'p-late',
        ])
        expect([...(await repo.listEventsAwaitingAutoFocal())].sort()).toEqual(
          [GALA, WEDDING].sort(),
        )
      })

      it('answers each awaiting photograph’s digest', async () => {
        const photo = aPhoto({ id: 'p-a', eventId: WEDDING })
        await saveAll([photo])

        const [awaiting] = await repo.listAwaitingAutoFocal(WEDDING)

        expect(awaiting?.contentHash.value).toBe(photo.contentHash.value)
      })

      it('records a point within its event only, and nothing for a photograph that is not there', async () => {
        await saveAll([aPhoto({ id: 'p-a', eventId: WEDDING })])

        await repo.setAutoFocal(GALA, id('p-a'), POINT)
        await repo.setAutoFocal(WEDDING, id('nope'), POINT)

        expect((await repo.findById(WEDDING, id('p-a')))?.autoFocal).toBeNull()
        await repo.setAutoFocal(WEDDING, id('p-a'), POINT)
        expect((await repo.findById(WEDDING, id('p-a')))?.autoFocal).toEqual(POINT)
        expect(await repo.listEventsAwaitingAutoFocal()).toEqual([])
      })

      it('survives a save of a photograph read before it was found', async () => {
        await saveAll([aPhoto({ id: 'p-a', eventId: WEDDING })])
        const stale = await repo.findById(WEDDING, id('p-a'))
        await repo.setAutoFocal(WEDDING, id('p-a'), POINT)

        if (stale === null) throw new Error('fixture missing')
        await repo.save(stale.withCaption(null))

        expect((await repo.findById(WEDDING, id('p-a')))?.autoFocal).toEqual(POINT)
      })
    })

    // ------------------------------------------------ the host's favourites (spec 08) --

    describe('the host favourites', () => {
      const STAR = atPlus(9_000)
      const id = asPhotoId

      const seedThree = async (): Promise<void> => {
        await saveAll([
          aPhoto({ id: 'p-a', eventId: WEDDING, status: 'published', createdAt: atPlus(0) }),
          aPhoto({ id: 'p-b', eventId: WEDDING, status: 'published', createdAt: atPlus(1_000) }),
          aPhoto({ id: 'p-c', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
        ])
      }

      it('stars a published photograph and counts it', async () => {
        await seedThree()

        expect(await repo.setHighlighted(WEDDING, id('p-b'), STAR)).toBe(true)

        expect((await repo.findById(WEDDING, id('p-b')))?.highlightedAt).toEqual(STAR)
        expect(await repo.countHighlighted(WEDDING)).toBe(1)
      })

      it('keeps the first instant when a star is set twice', async () => {
        await seedThree()
        await repo.setHighlighted(WEDDING, id('p-b'), STAR)

        expect(await repo.setHighlighted(WEDDING, id('p-b'), atPlus(20_000))).toBe(true)

        expect((await repo.findById(WEDDING, id('p-b')))?.highlightedAt).toEqual(STAR)
      })

      it.each(['pending', 'hidden', 'rejected'] as const)(
        'refuses to star a %s photograph and writes nothing',
        async (status) => {
          await repo.save(aPhoto({ id: 'p-x', eventId: WEDDING, status }))

          expect(await repo.setHighlighted(WEDDING, id('p-x'), STAR)).toBe(false)

          expect((await repo.findById(WEDDING, id('p-x')))?.highlightedAt).toBeNull()
        },
      )

      it('clears a star, and answers false only for a photograph that is not there', async () => {
        await seedThree()
        await repo.setHighlighted(WEDDING, id('p-b'), STAR)

        expect(await repo.setHighlighted(WEDDING, id('p-b'), null)).toBe(true)
        expect(await repo.setHighlighted(WEDDING, id('p-b'), null)).toBe(true)
        expect(await repo.setHighlighted(WEDDING, id('nope'), null)).toBe(false)

        expect(await repo.countHighlighted(WEDDING)).toBe(0)
      })

      it('does not reach a photograph of another event', async () => {
        await seedThree()

        expect(await repo.setHighlighted(GALA, id('p-b'), STAR)).toBe(false)
        expect(await repo.setHighlighted(GALA, id('p-b'), null)).toBe(false)

        expect(await repo.countHighlighted(WEDDING)).toBe(0)
        expect(await repo.countHighlighted(GALA)).toBe(0)
      })

      it('survives a save of a photograph read before the star was set', async () => {
        await seedThree()
        const stale = await repo.findById(WEDDING, id('p-b'))
        await repo.setHighlighted(WEDDING, id('p-b'), STAR)

        if (stale === null) throw new Error('fixture missing')
        await repo.save(stale.withCaption(null))

        expect((await repo.findById(WEDDING, id('p-b')))?.highlightedAt).toEqual(STAR)
      })

      it.each(['hidden', 'rejected'] as const)(
        'loses its star when a save takes the photograph to %s',
        async (status) => {
          await seedThree()
          await repo.setHighlighted(WEDDING, id('p-b'), STAR)
          const photo = await repo.findById(WEDDING, id('p-b'))
          if (photo === null) throw new Error('fixture missing')
          const moved = photo.transitionTo(status, { kind: 'host', userId: HOST }, atPlus(10_000))
          if (!moved.ok) throw new Error('fixture transition')

          await repo.save(moved.value)

          expect((await repo.findById(WEDDING, id('p-b')))?.highlightedAt).toBeNull()
          expect(await repo.countHighlighted(WEDDING)).toBe(0)
        },
      )

      it('loses its star when a bulk status update takes the photograph off the wall', async () => {
        await seedThree()
        await repo.setHighlighted(WEDDING, id('p-b'), STAR)

        await repo.updateStatuses(WEDDING, [id('p-b')], 'hidden', AUTOMATIC)

        expect((await repo.findById(WEDDING, id('p-b')))?.highlightedAt).toBeNull()
      })

      it('lists only the favourites, oldest first when asked, paging without repeats', async () => {
        await seedThree()
        await repo.setHighlighted(WEDDING, id('p-a'), STAR)
        await repo.setHighlighted(WEDDING, id('p-c'), STAR)

        expect(await pageThrough(repo, WEDDING, 1, { highlightedOnly: true })).toEqual([
          'p-c',
          'p-a',
        ])
        expect(
          await pageThrough(repo, WEDDING, 1, { highlightedOnly: true, oldestFirst: true }),
        ).toEqual(['p-a', 'p-c'])
        expect(await pageThrough(repo, WEDDING, 2, { oldestFirst: true })).toEqual([
          'p-a',
          'p-b',
          'p-c',
        ])
      })

      it('leaves a taken-down favourite out of the list and the count, and keeps its star', async () => {
        await seedThree()
        await repo.setHighlighted(WEDDING, id('p-b'), STAR)
        await repo.setTakenDown(WEDDING, id('p-b'), atPlus(5_000))

        expect(await repo.countHighlighted(WEDDING)).toBe(0)
        expect(await repo.setHighlighted(WEDDING, id('p-b'), null)).toBe(false)
        expect(await pageThrough(repo, WEDDING, 5, { highlightedOnly: true })).toEqual([])

        await repo.setTakenDown(WEDDING, id('p-b'), null)
        expect(await repo.countHighlighted(WEDDING)).toBe(1)
      })
    })

    // ------------------------------------------- the operator's takedown (S5) --

    describe('a photograph the operator took down (launch review S5)', () => {
      const AT_DOWN = atPlus(5_000)

      const seedPair = async (): Promise<void> => {
        await saveAll([
          aPhoto({ id: 'p-up', eventId: WEDDING, status: 'published', createdAt: atPlus(0) }),
          aPhoto({ id: 'p-down', eventId: WEDDING, status: 'published', createdAt: atPlus(1_000) }),
        ])
        await repo.setTakenDown(WEDDING, asPhotoId('p-down'), AT_DOWN)
      }

      it('is not found, not listed and not counted by status', async () => {
        await seedPair()

        expect(await repo.findById(WEDDING, asPhotoId('p-down'))).toBeNull()
        expect((await repo.list(WEDDING)).items.map((photo) => photo.id)).toEqual(['p-up'])
        expect((await repo.countsByStatus(WEDDING)).published).toBe(1)
      })

      it('counts the taken-down photographs of one guest, in one event', async () => {
        await saveAll([
          aPhoto({ id: 'p-a', eventId: WEDDING, author: { kind: 'guest', id: 'guest-lea' } }),
          aPhoto({ id: 'p-b', eventId: WEDDING, author: { kind: 'guest', id: 'guest-lea' } }),
          aPhoto({ id: 'p-c', eventId: WEDDING, author: { kind: 'guest', id: 'guest-nils' } }),
        ])
        await repo.setTakenDown(WEDDING, asPhotoId('p-a'), AT_DOWN)
        await repo.setTakenDown(WEDDING, asPhotoId('p-c'), AT_DOWN)

        expect(await repo.countTakenDownBy(WEDDING, asGuestId('guest-lea'))).toBe(1)
        expect(await repo.countTakenDownBy(GALA, asGuestId('guest-lea'))).toBe(0)
      })

      it('is still held: its bytes count, its hash is taken, its files stay referenced', async () => {
        await seedPair()
        const down = aPhoto({ id: 'p-down', eventId: WEDDING })

        expect(await repo.totalBytes(WEDDING)).toBe(
          aPhoto({ id: 'p-up', eventId: WEDDING }).byteSize + down.byteSize,
        )
        expect((await repo.findByContentHash(WEDDING, down.contentHash))?.id).toBe('p-down')
        expect(await repo.findIdsReferencing(WEDDING, down.contentHash)).toContain('p-down')
        expect((await repo.listReferencedDigests(WEDDING)).has(down.contentHash.value)).toBe(true)
      })

      it('is located by its id alone, across events, with the instant it went down', async () => {
        await seedPair()
        await repo.save(aPhoto({ id: 'p-gala', eventId: GALA, author: { kind: 'guest', id: SAM } }))

        expect(await repo.locate(asPhotoId('p-down'))).toEqual({
          eventId: WEDDING,
          takenDownAt: AT_DOWN,
        })
        expect(await repo.locate(asPhotoId('p-gala'))).toEqual({ eventId: GALA, takenDownAt: null })
        expect(await repo.locate(asPhotoId('ghost'))).toBeNull()
      })

      it('comes back when put back, and a host moderation does not undo it in between', async () => {
        await seedPair()
        const review: PhotoReview = { kind: 'host', userId: HOST, at: AT }

        await repo.updateStatuses(WEDDING, [asPhotoId('p-down')], 'hidden', review)
        expect(await repo.findById(WEDDING, asPhotoId('p-down'))).toBeNull()

        await repo.setTakenDown(WEDDING, asPhotoId('p-down'), null)
        expect(await repo.findById(WEDDING, asPhotoId('p-down'))).not.toBeNull()
      })

      it('is not moved by a bulk status update, like every other read of it (QUAL-07)', async () => {
        await seedPair()
        const review: PhotoReview = { kind: 'host', userId: HOST, at: AT }

        const changed = await repo.updateStatuses(
          WEDDING,
          [asPhotoId('p-down'), asPhotoId('p-up')],
          'hidden',
          review,
        )

        expect(changed).toEqual(['p-up'])
        await repo.setTakenDown(WEDDING, asPhotoId('p-down'), null)
        // Put back, it is what it was: the host's decision about a photograph they could not see
        // was never recorded.
        expect((await repo.findById(WEDDING, asPhotoId('p-down')))?.status).toBe('published')
      })

      it('is scoped by event: naming the id of another event takes nothing down', async () => {
        await seedPair()

        await repo.setTakenDown(GALA, asPhotoId('p-up'), AT_DOWN)

        expect(await repo.findById(WEDDING, asPhotoId('p-up'))).not.toBeNull()
      })
    })

    // ------------------------------------------------------------- counters --

    it('counts every status of one event', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'pending' }),
        aPhoto({ id: 'p3', eventId: WEDDING, status: 'published' }),
        aPhoto({ id: 'p4', eventId: WEDDING, status: 'hidden' }),
      ])

      expect(await repo.countsByStatus(WEDDING)).toEqual({
        pending: 2,
        published: 1,
        rejected: 0,
        hidden: 1,
      })
    })

    it('counts the published photographs, clips and other statuses and events left out', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'published' }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'published' }),
        aPhoto({ id: 'p3', eventId: WEDDING, status: 'pending' }),
        aPhoto({ id: 'p4', eventId: WEDDING, status: 'hidden' }),
        aClip({ id: 'c1', eventId: WEDDING, status: 'published' }),
        aPhoto({ id: 'g1', eventId: GALA, status: 'published' }),
      ])

      expect(await repo.countPublishedPhotos(WEDDING)).toBe(2)
      expect(await repo.countPublishedPhotos(GALA)).toBe(1)
      expect(await repo.countPublishedPhotos(asEventId('nobody'))).toBe(0)
    })

    it('counts as published since an instant what was sent or approved after it, and nothing else', async () => {
      const approved = (at: number): PhotoReview => ({ kind: 'automatic', at: atPlus(at) })
      await saveAll([
        aPhoto({ id: 'before', eventId: WEDDING, status: 'published', createdAt: atPlus(0) }),
        aPhoto({ id: 'at', eventId: WEDDING, status: 'published', createdAt: atPlus(1_000) }),
        aPhoto({ id: 'sent', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
        aPhoto({
          id: 'approved',
          eventId: WEDDING,
          status: 'published',
          createdAt: atPlus(0),
          review: approved(3_000),
        }),
        aPhoto({ id: 'waiting', eventId: WEDDING, status: 'pending', createdAt: atPlus(2_000) }),
        aPhoto({
          id: 'rehearsal',
          eventId: WEDDING,
          status: 'published',
          createdAt: atPlus(2_000),
          isTest: true,
        }),
        aPhoto({ id: 'removed', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
        aClip({ id: 'clip', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
        aPhoto({ id: 'other', eventId: GALA, status: 'published', createdAt: atPlus(2_000) }),
      ])

      await repo.setTakenDown(WEDDING, asPhotoId('removed'), atPlus(2_500))

      const since = (sent: number, approvedAfter: number) =>
        repo.countPublishedPhotosSince(WEDDING, {
          sent: atPlus(sent),
          approved: atPlus(approvedAfter),
        })
      expect(await since(1_000, 1_000)).toBe(2)
      // Approved by the second instant: the book took it. Sent after the first one: still counted.
      expect(await since(1_000, 3_000)).toBe(1)
      expect(await since(2_000, 2_000)).toBe(1)
    })

    it('reports a zero for every status of an event with no photos', async () => {
      expect(await repo.countsByStatus(WEDDING)).toEqual({
        pending: 0,
        published: 0,
        rejected: 0,
        hidden: 0,
      })
    })

    it('counts statuses for the asked event only', async () => {
      await repo.save(
        aPhoto({
          id: 'p1',
          eventId: GALA,
          status: 'pending',
          author: { kind: 'guest', id: SAM },
        }),
      )

      expect((await repo.countsByStatus(WEDDING)).pending).toBe(0)
    })

    it('sums bytes across every status, because storage does not care', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'published', byteSize: 1_000 }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'rejected', byteSize: 200 }),
      ])

      expect(await repo.totalBytes(WEDDING)).toBe(1_200)
    })

    it('sums bytes for one event only, so a quota is never spent by another party', async () => {
      await repo.save(
        aPhoto({
          id: 'p1',
          eventId: GALA,
          byteSize: 9_000,
          author: { kind: 'guest', id: SAM },
        }),
      )

      expect(await repo.totalBytes(WEDDING)).toBe(0)
    })

    it('reports zero bytes for an event with no photos', async () => {
      expect(await repo.totalBytes(WEDDING)).toBe(0)
    })

    it('counts a clip still waiting to be transcoded, which has no photo row at all', async () => {
      // The quota is "bytes on this event's disk", and a staged source is on the disk
      // from the moment it lands. Counting only `photos` under-reports an event by the
      // whole contents of its queue — and the bytes the media store lists would then disagree with
      // the database by that amount, which the media store's contract says means a leak.
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 1_000 }))
      await stageClipBytes(WEDDING, 5_000)

      expect(await repo.totalBytes(WEDDING)).toBe(6_000)
    })

    it('counts a staged clip against its own event only', async () => {
      await stageClipBytes(GALA, 5_000)

      expect(await repo.totalBytes(WEDDING)).toBe(0)
    })

    it('credits the staged clip a batch says it is replacing', async () => {
      // The transcode worker's case, and only its case: a clip's output is inserted while
      // that clip's own job is still `running`, so the plain sum charges the event for the
      // guest's original *and* the result it became. A source is routinely twenty times
      // its 720p output, so an event with room refused a clip that fitted — permanently.
      const jobId = await stageClipBytes(WEDDING, 900)

      const [admission] = await repo.saveManyWithinLimits(
        WEDDING,
        [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 200 })],
        { quotaBytes: 1_000, maxPhotosPerGuest: null, replacesStagedClip: jobId },
      )

      expect(admission?.refusal).toBeNull()
    })

    it('credits only the named job, never the rest of the queue', async () => {
      const jobId = await stageClipBytes(WEDDING, 500)
      await stageClipBytes(WEDDING, 500)

      const [admission] = await repo.saveManyWithinLimits(
        WEDDING,
        [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 600 })],
        { quotaBytes: 1_000, maxPhotosPerGuest: null, replacesStagedClip: jobId },
      )

      expect(admission?.refusal).toEqual({ reason: 'quotaExceeded', remaining: 500 })
    })

    it('refuses a photo that only fits if the transcode queue is ignored', async () => {
      // The enforcing check, not the advisory one: this runs inside the insert's own
      // transaction, so a fake that forgets the queue here would let every use-case test
      // in the suite pass a quota production refuses.
      await stageClipBytes(WEDDING, 900)

      const [admission] = await repo.saveManyWithinLimits(
        WEDDING,
        [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 200 })],
        { quotaBytes: 1_000, maxPhotosPerGuest: null },
      )

      expect(admission?.refusal).toEqual({ reason: 'quotaExceeded', remaining: 100 })
    })

    it('counts a guest own photos', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
        aPhoto({ id: 'p2', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
        aPhoto({ id: 'p3', eventId: WEDDING, author: { kind: 'guest', id: NILS } }),
      ])

      expect(await repo.countByAuthor(WEDDING, LEA)).toBe(2)
    })

    it('counts a guest photos in the asked event only', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: GALA, author: { kind: 'guest', id: LEA } }))

      expect(await repo.countByAuthor(WEDDING, LEA)).toBe(0)
    })

    // ------------------------------------------------------------ uniqueness --

    it('refuses a second photo with the same content hash in the same event', async () => {
      const first = aPhoto({ id: 'p1', eventId: WEDDING })
      await repo.save(first)

      await expect(
        repo.save(aPhoto({ id: 'p2', eventId: WEDDING, contentHash: first.contentHash.value })),
      ).rejects.toThrow()
    })

    it('accepts the same content hash in a different event', async () => {
      const wedding = aPhoto({ id: 'p1', eventId: WEDDING })
      await repo.save(wedding)

      await repo.save(
        aPhoto({
          id: 'p2',
          eventId: GALA,
          author: { kind: 'guest', id: SAM },
          contentHash: wedding.contentHash.value,
        }),
      )

      expect((await repo.findById(GALA, asPhotoId('p2')))?.id).toBe('p2')
    })

    // ------------------------------------------------------ admitting a batch --

    it('writes every photo of a batch that fits', async () => {
      const admissions = await admit([
        aPhoto({ id: 'p1', eventId: WEDDING }),
        aPhoto({ id: 'p2', eventId: WEDDING }),
      ])

      expect(reasons(admissions)).toEqual([null, null])
      expect((await repo.list(WEDDING)).items).toHaveLength(2)
    })

    it('reports one verdict per photo, in the order they were submitted', async () => {
      const admissions = await admit([
        aPhoto({ id: 'p1', eventId: WEDDING }),
        aPhoto({ id: 'p2', eventId: WEDDING }),
      ])

      expect(admissions.map((admission) => admission.photoId)).toEqual(['p1', 'p2'])
    })

    it('accepts an empty batch, because a caller filtered every file out', async () => {
      expect(await admit([])).toEqual([])
      expect((await repo.list(WEDDING)).items).toEqual([])
    })

    it('writes nothing at all when one photo of a batch is a duplicate', async () => {
      const first = aPhoto({ id: 'p1', eventId: WEDDING })
      await repo.save(first)

      await expect(
        admit([
          aPhoto({ id: 'p2', eventId: WEDDING }),
          aPhoto({ id: 'p3', eventId: WEDDING, contentHash: first.contentHash.value }),
        ]),
      ).rejects.toThrow()

      expect(await repo.findById(WEDDING, asPhotoId('p2'))).toBeNull()
    })

    it('refuses a batch carrying a photo id that is already stored', async () => {
      // Ingest mints a fresh id per file, so this is a bug rather than an update — and
      // an update here would silently replace a photo with someone else's.
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING }))

      await expect(
        admit([aPhoto({ id: 'p1', eventId: WEDDING, caption: 'Rebonjour' })]),
      ).rejects.toThrow()
    })

    // ------------------------------------------------------------ the quota --

    it('refuses the photo that would take the event past its byte quota', async () => {
      const admissions = await admit([aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 1_001 })], {
        quotaBytes: 1_000,
        maxPhotosPerGuest: null,
      })

      expect(reasons(admissions)).toEqual(['quotaExceeded'])
      expect((await repo.list(WEDDING)).items).toEqual([])
    })

    it('accepts a photo that exactly reaches the byte quota', async () => {
      const admissions = await admit([aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 1_000 })], {
        quotaBytes: 1_000,
        maxPhotosPerGuest: null,
      })

      expect(reasons(admissions)).toEqual([null])
    })

    it('counts the rows already committed, not only the batch it was handed', async () => {
      // This is the whole point of taking the sum inside the write: an upload decided
      // against a total read before it started rendering is decided against a stale one.
      await repo.save(aPhoto({ id: 'earlier', eventId: WEDDING, byteSize: 900 }))

      const admissions = await admit([aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 200 })], {
        quotaBytes: 1_000,
        maxPhotosPerGuest: null,
      })

      expect(reasons(admissions)).toEqual(['quotaExceeded'])
    })

    it('counts the photos of this batch against each other', async () => {
      const admissions = await admit(
        [
          aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 600 }),
          aPhoto({ id: 'p2', eventId: WEDDING, byteSize: 600 }),
        ],
        { quotaBytes: 1_000, maxPhotosPerGuest: null },
      )

      expect(reasons(admissions)).toEqual([null, 'quotaExceeded'])
    })

    it('keeps considering the photos after the one that did not fit', async () => {
      // A batch is a partial success. A guest whose large photo is refused still gets
      // the small ones that follow it, exactly as they would one ring up.
      const admissions = await admit(
        [
          aPhoto({ id: 'p-big', eventId: WEDDING, byteSize: 900 }),
          aPhoto({ id: 'p-small', eventId: WEDDING, byteSize: 100 }),
        ],
        { quotaBytes: 500, maxPhotosPerGuest: null },
      )

      expect(reasons(admissions)).toEqual(['quotaExceeded', null])
      expect((await repo.list(WEDDING)).items.map((photo) => photo.id)).toEqual(['p-small'])
    })

    it('reports what the quota still had room for when it refused', async () => {
      await repo.save(aPhoto({ id: 'earlier', eventId: WEDDING, byteSize: 800 }))

      const [admission] = await admit([aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 500 })], {
        quotaBytes: 1_000,
        maxPhotosPerGuest: null,
      })

      expect(admission?.refusal).toEqual({ reason: 'quotaExceeded', remaining: 200 })
    })

    it('never spends one event quota on another party bytes', async () => {
      await repo.save(
        aPhoto({ id: 'p1', eventId: GALA, byteSize: 900, author: { kind: 'guest', id: SAM } }),
      )

      const admissions = await admit([aPhoto({ id: 'p2', eventId: WEDDING, byteSize: 900 })], {
        quotaBytes: 1_000,
        maxPhotosPerGuest: null,
      })

      expect(reasons(admissions)).toEqual([null])
    })

    // ------------------------------------------------ a client's byte ceiling --

    /**
     * `clients.max_total_bytes` (roadmap §10.5): **every event of one client together** may
     * not hold more, decided in the same transaction as the event's own quota.
     *
     * The wedding and the gala are two events of one client; the brunch is another client's
     * and holds a great deal, so a number that leaks across the boundary shows up as a
     * refusal that should not be there.
     */
    describe('a client’s byte ceiling', () => {
      const CLIENT = asClientId('client-1')
      const OTHER_CLIENT = asClientId('client-2')
      const BRUNCH = asEventId('evt-brunch')

      beforeEach(async () => {
        await placeEventsInClient(CLIENT, [WEDDING, GALA])
        await placeEventsInClient(OTHER_CLIENT, [BRUNCH])
      })

      const limits = (maxBytes: number | null, extra: Partial<PhotoAdmissionLimits> = {}) => ({
        quotaBytes: Number.MAX_SAFE_INTEGER,
        maxPhotosPerGuest: null,
        clientBytes: maxBytes === null ? null : { clientId: CLIENT, maxBytes },
        ...extra,
      })

      /** Both events already hold something: 600 in the wedding, 300 in the gala. */
      const seedSixHundredAndThreeHundred = async (): Promise<void> => {
        await repo.save(aPhoto({ id: 'w', eventId: WEDDING, byteSize: 600 }))
        await repo.save(
          aPhoto({ id: 'g', eventId: GALA, byteSize: 300, author: { kind: 'guest', id: SAM } }),
        )
      }

      it('admits a photo that exactly reaches the ceiling across the client’s two events', async () => {
        await seedSixHundredAndThreeHundred()

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 100 })],
          limits(1_000),
        )

        expect(reasons(admissions)).toEqual([null])
      })

      it('refuses a photo one byte past it, naming what was left', async () => {
        await seedSixHundredAndThreeHundred()

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 101 })],
          limits(1_000),
        )

        expect(admissions.map((admission) => admission.refusal)).toEqual([
          { reason: 'clientStorageFull', remaining: 100 },
        ])
        expect((await repo.findById(WEDDING, asPhotoId('p1')))?.id).toBeUndefined()
      })

      it('counts the bytes of the client’s other event, so one event cannot spend what two share', async () => {
        await repo.save(
          aPhoto({ id: 'g', eventId: GALA, byteSize: 950, author: { kind: 'guest', id: SAM } }),
        )

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 100 })],
          limits(1_000),
        )

        expect(reasons(admissions)).toEqual(['clientStorageFull'])
      })

      it('counts a clip still waiting to be transcoded in the client’s other event', async () => {
        await stageClipBytes(GALA, 950)

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 100 })],
          limits(1_000),
        )

        expect(reasons(admissions)).toEqual(['clientStorageFull'])
      })

      it('does not charge another client’s bytes to this one', async () => {
        await repo.save(aPhoto({ id: 'b', eventId: BRUNCH, byteSize: 9_000_000 }))

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 900 })],
          limits(1_000),
        )

        expect(reasons(admissions)).toEqual([null])
      })

      it('applies no client ceiling when there is none to apply, which is what an event with no client or a client with no max_total_bytes sends', async () => {
        await seedSixHundredAndThreeHundred()

        expect(
          reasons(
            await admit([aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 5_000 })], limits(null)),
          ),
        ).toEqual([null])
        expect(
          reasons(
            await admit([aPhoto({ id: 'p2', eventId: WEDDING, byteSize: 5_000 })], NO_LIMITS),
          ),
        ).toEqual([null])
      })

      it('counts the photos of this batch against each other, and keeps considering the ones after a refusal', async () => {
        await seedSixHundredAndThreeHundred()

        const admissions = await admit(
          [
            aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 60 }),
            aPhoto({ id: 'p2', eventId: WEDDING, byteSize: 60 }),
            aPhoto({ id: 'p3', eventId: WEDDING, byteSize: 40 }),
          ],
          limits(1_000),
        )

        expect(reasons(admissions)).toEqual([null, 'clientStorageFull', null])
      })

      it('names the event’s own quota first when both ceilings are reached', async () => {
        await seedSixHundredAndThreeHundred()

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 500 })],
          limits(1_000, { quotaBytes: 700 }),
        )

        expect(reasons(admissions)).toEqual(['quotaExceeded'])
      })

      it('credits the clip a batch is replacing in the client’s total as it does in the event’s', async () => {
        // 500 staged in the wedding and 400 of photographs in the gala: 900 held. The clip's
        // 600-byte output replaces its 500-byte source, so the client holds 400 + 600 = 1 000.
        const jobId = await stageClipBytes(WEDDING, 500)
        await repo.save(
          aPhoto({ id: 'g', eventId: GALA, byteSize: 400, author: { kind: 'guest', id: SAM } }),
        )

        const uncredited = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 600 })],
          limits(1_000),
        )
        const credited = await admit(
          [aPhoto({ id: 'p2', eventId: WEDDING, byteSize: 600 })],
          limits(1_000, { replacesStagedClip: jobId }),
        )

        expect(uncredited.map((admission) => admission.refusal)).toEqual([
          { reason: 'clientStorageFull', remaining: 100 },
        ])
        expect(reasons(credited)).toEqual([null])
      })

      it('credits only the named job in the client’s total, never the rest of the queue', async () => {
        const jobId = await stageClipBytes(WEDDING, 500)
        await stageClipBytes(GALA, 500)

        const admissions = await admit(
          [aPhoto({ id: 'p1', eventId: WEDDING, byteSize: 600 })],
          limits(1_000, { replacesStagedClip: jobId }),
        )

        expect(admissions.map((admission) => admission.refusal)).toEqual([
          { reason: 'clientStorageFull', remaining: 500 },
        ])
      })

      describe('clientTotalBytes', () => {
        it('sums the photographs and the staged clips of every event of the client', async () => {
          await seedSixHundredAndThreeHundred()
          await stageClipBytes(WEDDING, 50)

          expect(await repo.clientTotalBytes(CLIENT)).toBe(950)
        })

        it('is zero for a client with no event holding anything', async () => {
          expect(await repo.clientTotalBytes(CLIENT)).toBe(0)
        })

        it('never includes another client’s events', async () => {
          await repo.save(aPhoto({ id: 'b', eventId: BRUNCH, byteSize: 9_000_000 }))
          await seedSixHundredAndThreeHundred()

          expect(await repo.clientTotalBytes(CLIENT)).toBe(900)
          expect(await repo.clientTotalBytes(OTHER_CLIENT)).toBe(9_000_000)
        })

        it('is the sum of what each event reports for itself', async () => {
          await seedSixHundredAndThreeHundred()
          await stageClipBytes(GALA, 70)

          expect(await repo.clientTotalBytes(CLIENT)).toBe(
            (await repo.totalBytes(WEDDING)) + (await repo.totalBytes(GALA)),
          )
        })
      })
    })

    // -------------------------------------------------------- the guest cap --

    it('refuses a photo once its author holds as many as the event allows', async () => {
      await repo.save(
        aPhoto({ id: 'earlier', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
      )

      const admissions = await admit(
        [aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } })],
        { quotaBytes: Number.MAX_SAFE_INTEGER, maxPhotosPerGuest: 1 },
      )

      expect(reasons(admissions)).toEqual(['photoLimitReached'])
      expect(await repo.countByAuthor(WEDDING, LEA)).toBe(1)
    })

    it('reports how many the author already held when the cap refused', async () => {
      await repo.save(
        aPhoto({ id: 'earlier', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
      )

      const [admission] = await admit(
        [aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } })],
        { quotaBytes: Number.MAX_SAFE_INTEGER, maxPhotosPerGuest: 1 },
      )

      expect(admission?.refusal).toEqual({ reason: 'photoLimitReached', already: 1 })
    })

    it('counts the photos of this batch against the cap as well', async () => {
      const admissions = await admit(
        [
          aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
          aPhoto({ id: 'p2', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
        ],
        { quotaBytes: Number.MAX_SAFE_INTEGER, maxPhotosPerGuest: 1 },
      )

      expect(reasons(admissions)).toEqual([null, 'photoLimitReached'])
    })

    it('does not count another guest photos against this guest cap', async () => {
      await repo.save(
        aPhoto({ id: 'earlier', eventId: WEDDING, author: { kind: 'guest', id: NILS } }),
      )

      const admissions = await admit(
        [aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } })],
        { quotaBytes: Number.MAX_SAFE_INTEGER, maxPhotosPerGuest: 1 },
      )

      expect(reasons(admissions)).toEqual([null])
    })

    it('never applies the guest cap to the host camera roll', async () => {
      const admissions = await admit(
        [
          aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'host', id: HOST } }),
          aPhoto({ id: 'p2', eventId: WEDDING, author: { kind: 'host', id: HOST } }),
        ],
        { quotaBytes: Number.MAX_SAFE_INTEGER, maxPhotosPerGuest: 1 },
      )

      expect(reasons(admissions)).toEqual([null, null])
    })

    it('applies no cap at all when the event sets none', async () => {
      await repo.save(
        aPhoto({ id: 'earlier', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
      )

      const admissions = await admit([
        aPhoto({ id: 'p1', eventId: WEDDING, author: { kind: 'guest', id: LEA } }),
      ])

      expect(reasons(admissions)).toEqual([null])
    })

    // ---------------------------------------------------------------- delete --

    it('deletes a photo', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING }))

      await repo.delete(WEDDING, asPhotoId('p1'))

      expect(await repo.findById(WEDDING, asPhotoId('p1'))).toBeNull()
    })

    it('is idempotent on delete', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING }))
      await repo.delete(WEDDING, asPhotoId('p1'))

      await expect(repo.delete(WEDDING, asPhotoId('p1'))).resolves.toBeUndefined()
    })

    it('does not delete another event photo of the same id', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: GALA, author: { kind: 'guest', id: SAM } }))

      await repo.delete(WEDDING, asPhotoId('p1'))

      expect((await repo.findById(GALA, asPhotoId('p1')))?.id).toBe('p1')
    })

    // ------------------------------------------------------ bulk moderation --

    it('returns the ids it actually moved', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'pending' }),
      ])

      const changed = await repo.updateStatuses(
        WEDDING,
        [asPhotoId('p1'), asPhotoId('p2')],
        'published',
        AUTOMATIC,
      )

      expect([...changed].sort()).toEqual(['p1', 'p2'])
      expect((await repo.findById(WEDDING, asPhotoId('p1')))?.status).toBe('published')
    })

    it('records the decision on every photo it moved', async () => {
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' }))

      await repo.updateStatuses(WEDDING, [asPhotoId('p1')], 'published', {
        kind: 'host',
        userId: HOST,
        at: atPlus(60_000),
      })

      expect((await repo.findById(WEDDING, asPhotoId('p1')))?.review).toEqual({
        kind: 'host',
        userId: HOST,
        at: atPlus(60_000),
      })
    })

    it('omits a photo already in the target status, so nothing is announced twice', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'published' }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'pending' }),
      ])

      const changed = await repo.updateStatuses(
        WEDDING,
        [asPhotoId('p1'), asPhotoId('p2')],
        'published',
        AUTOMATIC,
      )

      expect(changed).toEqual(['p2'])
    })

    it('omits an id that does not exist', async () => {
      const changed = await repo.updateStatuses(
        WEDDING,
        [asPhotoId('nope')],
        'published',
        AUTOMATIC,
      )

      expect(changed).toEqual([])
    })

    it('refuses to moderate a photo through the wrong event', async () => {
      await repo.save(
        aPhoto({
          id: 'p1',
          eventId: GALA,
          status: 'pending',
          author: { kind: 'guest', id: SAM },
        }),
      )

      const changed = await repo.updateStatuses(WEDDING, [asPhotoId('p1')], 'published', AUTOMATIC)

      expect(changed).toEqual([])
      expect((await repo.findById(GALA, asPhotoId('p1')))?.status).toBe('pending')
    })

    it('omits a photo whose transition the status machine refuses', async () => {
      // pending → hidden is not a transition: a photo that never reached the wall
      // cannot be taken off it.
      await repo.save(aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' }))

      const changed = await repo.updateStatuses(WEDDING, [asPhotoId('p1')], 'hidden', AUTOMATIC)

      expect(changed).toEqual([])
      expect((await repo.findById(WEDDING, asPhotoId('p1')))?.status).toBe('pending')
    })

    it('moves what it can when a selection is mixed', async () => {
      await saveAll([
        aPhoto({ id: 'p1', eventId: WEDDING, status: 'pending' }),
        aPhoto({ id: 'p2', eventId: WEDDING, status: 'published' }),
      ])

      const changed = await repo.updateStatuses(
        WEDDING,
        [asPhotoId('p1'), asPhotoId('p2'), asPhotoId('nope')],
        'rejected',
        AUTOMATIC,
      )

      expect([...changed].sort()).toEqual(['p1', 'p2'])
    })

    describe('the rehearsal’s photograph (spec 38, ADR 0022)', () => {
      const real = (id: string, over: Partial<Parameters<typeof aPhoto>[0]> = {}): Photo =>
        aPhoto({
          id,
          eventId: WEDDING,
          author: { kind: 'guest', id: LEA },
          status: 'published',
          ...over,
        })
      const rehearsal = (id: string, over: Partial<Parameters<typeof aPhoto>[0]> = {}): Photo =>
        real(id, { isTest: true, ...over })

      const idsOf = (page: { items: readonly Photo[] }): string[] =>
        page.items.map((photo) => photo.id).sort()

      it('is found by id only by a reader that asks for it', async () => {
        await saveAll([rehearsal('t1')])

        expect(await repo.findById(WEDDING, asPhotoId('t1'))).toBeNull()
        expect((await repo.findById(WEDDING, asPhotoId('t1'), { includeTest: true }))?.isTest).toBe(
          true,
        )
      })

      it('finds a real photograph with or without the option', async () => {
        await saveAll([real('p1')])

        expect(await repo.findById(WEDDING, asPhotoId('p1'))).not.toBeNull()
        expect(await repo.findById(WEDDING, asPhotoId('p1'), { includeTest: true })).not.toBeNull()
      })

      it('is excluded from a list by default, included on request, and alone on request', async () => {
        await saveAll([real('p1'), rehearsal('t1')])

        expect(idsOf(await repo.list(WEDDING))).toEqual(['p1'])
        expect(idsOf(await repo.list(WEDDING, { tests: 'exclude' }))).toEqual(['p1'])
        expect(idsOf(await repo.list(WEDDING, { tests: 'include' }))).toEqual(['p1', 't1'])
        expect(idsOf(await repo.list(WEDDING, { tests: 'only' }))).toEqual(['t1'])
      })

      it('is excluded from a guest’s own list and from the starred ones, by default', async () => {
        await saveAll([real('p1'), rehearsal('t1')])

        expect(idsOf(await repo.list(WEDDING, { authoredBy: LEA }))).toEqual(['p1'])
        expect(idsOf(await repo.list(WEDDING, { authoredBy: LEA, tests: 'only' }))).toEqual(['t1'])
      })

      it('is in no count: by status, published, by author, starred, or taken down', async () => {
        await saveAll([real('p1'), rehearsal('t1'), rehearsal('t2', { status: 'pending' })])
        await repo.setHighlighted(WEDDING, asPhotoId('t1'), AT)
        await repo.setTakenDown(WEDDING, asPhotoId('t2'), AT)

        expect(await repo.countsByStatus(WEDDING)).toEqual({
          pending: 0,
          published: 1,
          rejected: 0,
          hidden: 0,
        })
        expect(await repo.countPublishedPhotos(WEDDING)).toBe(1)
        expect(await repo.countByAuthor(WEDDING, LEA)).toBe(1)
        expect(await repo.countHighlighted(WEDDING)).toBe(0)
        expect(await repo.countTakenDownBy(WEDDING, LEA)).toBe(0)
      })

      it('is not charged to the event’s bytes, nor to its client’s', async () => {
        await saveAll([real('p1', { byteSize: 1_000 }), rehearsal('t1', { byteSize: 5_000 })])
        await placeEventsInClient(asClientId('client-1'), [WEDDING])

        expect(await repo.totalBytes(WEDDING)).toBe(1_000)
        expect(await repo.clientTotalBytes(asClientId('client-1'))).toBe(1_000)
      })

      it('does not count against the author’s cap, nor the quota, when a batch is admitted', async () => {
        await saveAll([rehearsal('t1', { byteSize: 5_000 })])

        const admissions = await admit([real('p2', { byteSize: 1_000 })], {
          quotaBytes: 1_500,
          maxPhotosPerGuest: 1,
        })

        expect(admissions).toEqual([{ photoId: 'p2', refusal: null }])
      })

      it('is not the duplicate of a real photograph, and no real one is the duplicate of it', async () => {
        const shared = hexOf('c')
        await saveAll([real('p1', { contentHash: shared })])
        await saveAll([rehearsal('t1', { contentHash: shared })])

        const asked = await repo.findByContentHash(WEDDING, hashOf('c'))
        expect(asked?.id).toBe('p1')
      })

      it('still refuses two real photographs of the same bytes', async () => {
        const shared = hexOf('d')
        await saveAll([real('p1', { contentHash: shared })])

        await expect(repo.save(real('p2', { contentHash: shared }))).rejects.toThrow(/UNIQUE/)
      })

      it('is named by the readers that decide whether a file may go', async () => {
        const hash = hexOf('e')
        await saveAll([rehearsal('t1', { contentHash: hash })])
        const digest = ContentHash.create(hash)
        if (!digest.ok) throw new Error('fixture rejected')

        expect(await repo.findIdsReferencing(WEDDING, digest.value)).toEqual(['t1'])
        expect((await repo.listReferencedDigests(WEDDING)).has(hash)).toBe(true)
      })

      it('is located, so the operator’s take-down reaches it', async () => {
        await saveAll([rehearsal('t1')])

        expect((await repo.locate(asPhotoId('t1')))?.eventId).toBe(WEDDING)
      })

      it('says which events still hold one, and none once it is deleted', async () => {
        await saveAll([real('p1'), rehearsal('t1')])
        expect(await repo.listEventsHoldingTest()).toEqual([WEDDING])

        await repo.delete(WEDDING, asPhotoId('t1'))

        expect(await repo.listEventsHoldingTest()).toEqual([])
      })

      it('is moderated like any photograph, by a reader that asks for it', async () => {
        await saveAll([rehearsal('t1', { status: 'pending' })])

        const moved = await repo.updateStatuses(WEDDING, [asPhotoId('t1')], 'published', {
          kind: 'automatic',
          at: AT,
        })

        expect(moved).toEqual(['t1'])
      })
    })
  })
}
