import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { EMPTY_WALL_REMOTE, type WallRemoteState } from '../../../domain/slideshow/wallRemote'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'
import { AT } from '../builders'

/**
 * The behaviour every `WallRemoteRepository` must have, run against the fake **and** SQLite: one state
 * per event, scoped by event, an empty state for an event with no row, and a featuring that ends for
 * the photographs named and for those alone.
 */

/** Rows the SQLite harness must create before the contract runs; the fake ignores them. */
export const WALL_REMOTE_CONTRACT_FIXTURES = {
  eventIds: ['evt-wedding', 'evt-gala'],
  photos: [
    { id: 'p-1', eventId: 'evt-wedding' },
    { id: 'p-2', eventId: 'evt-wedding' },
    { id: 'p-gala', eventId: 'evt-gala' },
  ],
} as const

export interface WallRemoteRepositorySubject {
  readonly repo: WallRemoteRepository
  readonly dispose?: () => Promise<void>
}

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const P1 = asPhotoId('p-1')
const P2 = asPhotoId('p-2')
const NOW = AT.getTime()

const full: WallRemoteState = {
  pausedAtMs: NOW - 5000,
  featured: { photoId: P1, untilMs: NOW + 30_000 },
  qrHiddenUntilMs: NOW + 600_000,
  moment: null,
}

export const wallRemoteRepositoryContract = (
  name: string,
  makeSubject: () => Promise<WallRemoteRepositorySubject>,
): void => {
  describe(`WallRemoteRepository contract: ${name}`, () => {
    let subject: WallRemoteRepositorySubject
    let repo: WallRemoteRepository

    beforeEach(async () => {
      if (subject?.dispose !== undefined) await subject.dispose()
      subject = await makeSubject()
      repo = subject.repo
    })

    it('reads the empty state for an event that has no row', async () => {
      expect(await repo.find(WEDDING)).toEqual(EMPTY_WALL_REMOTE)
    })

    it('reads back exactly what was saved, to the millisecond', async () => {
      await repo.save(WEDDING, full, AT)
      expect(await repo.find(WEDDING)).toEqual(full)
    })

    it('reads back a host moment, to the millisecond, and clears it at the next save', async () => {
      const playing = {
        ...full,
        moment: { kind: 'maries' as const, startedAtMs: NOW, untilMs: NOW + 18_000 },
      }
      await repo.save(WEDDING, playing, AT)
      expect(await repo.find(WEDDING)).toEqual(playing)
      const next = { kind: 'feu' as const, startedAtMs: NOW + 99_000, untilMs: NOW + 113_000 }
      await repo.save(WEDDING, { ...playing, moment: next }, AT)
      expect((await repo.find(WEDDING)).moment).toEqual(next)
      await repo.save(WEDDING, { ...playing, moment: null }, AT)
      expect((await repo.find(WEDDING)).moment).toBeNull()
    })

    it('replaces the whole state at each save', async () => {
      await repo.save(WEDDING, full, AT)
      await repo.save(WEDDING, { ...EMPTY_WALL_REMOTE, pausedAtMs: NOW }, AT)
      expect(await repo.find(WEDDING)).toEqual({ ...EMPTY_WALL_REMOTE, pausedAtMs: NOW })
    })

    it('keeps one state per event', async () => {
      await repo.save(WEDDING, full, AT)
      expect(await repo.find(GALA)).toEqual(EMPTY_WALL_REMOTE)
    })

    it('erases the row, and only the event named', async () => {
      await repo.save(WEDDING, full, AT)
      await repo.save(GALA, { ...EMPTY_WALL_REMOTE, pausedAtMs: NOW }, AT)

      await repo.clear(WEDDING)

      expect(await repo.find(WEDDING)).toEqual(EMPTY_WALL_REMOTE)
      expect((await repo.find(GALA)).pausedAtMs).toBe(NOW)
    })

    it('clears the featuring when the featured photograph is among those named, and nothing else', async () => {
      await repo.save(WEDDING, full, AT)

      expect(await repo.clearFeatured(WEDDING, [P2, P1], AT)).toBe(true)

      expect(await repo.find(WEDDING)).toEqual({ ...full, featured: null })
    })

    it('leaves the featuring alone when another photograph is named, and says so', async () => {
      await repo.save(WEDDING, full, AT)

      expect(await repo.clearFeatured(WEDDING, [P2], AT)).toBe(false)

      expect(await repo.find(WEDDING)).toEqual(full)
    })

    it('says nothing was cleared for an event with no row or nothing featured', async () => {
      expect(await repo.clearFeatured(WEDDING, [P1], AT)).toBe(false)
      await repo.save(WEDDING, { ...EMPTY_WALL_REMOTE, pausedAtMs: NOW }, AT)
      expect(await repo.clearFeatured(WEDDING, [P1], AT)).toBe(false)
    })

    it('never clears the featuring of another event', async () => {
      const gala = {
        ...EMPTY_WALL_REMOTE,
        featured: { photoId: asPhotoId('p-gala'), untilMs: NOW + 1000 },
      }
      await repo.save(GALA, gala, AT)

      expect(await repo.clearFeatured(WEDDING, [asPhotoId('p-gala')], AT)).toBe(false)
      expect((await repo.find(GALA)).featured).not.toBeNull()
    })
  })
}
