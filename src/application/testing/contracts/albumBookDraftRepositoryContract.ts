import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import { emptyEdits, type BookDraft } from '../../../domain/book/bookDraft'
import type { BookOptionsV2 } from '../../../domain/book/bookOptionsV2'
import type { BookPlan } from '../../../domain/book/bookPlan'
import { asEventId, asGuestbookEntryId, asPhotoId } from '../../../domain/shared/ids'

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')

/** Events the subject must be able to hold drafts for (the SQLite one seeds them). */
export const ALBUM_BOOK_DRAFT_CONTRACT_FIXTURES = { eventIds: ['evt-wedding', 'evt-gala'] } as const

const OPTIONS: BookOptionsV2 = {
  title: 'Mariage de Léa & Tom',
  subtitle: '14 juin 2026',
  language: 'fr',
  style: 'souvenir',
  selection: { kind: 'best', target: 120 },
  showAuthors: true,
  showCaptions: true,
  includeGuestbook: true,
  printVersion: false,
  timeZone: 'Europe/Paris',
}

/** A plan whose pages carry ids, as a draft's does. */
const PLAN: BookPlan = {
  chapters: [
    {
      index: 0,
      startMs: 1_000,
      endMs: 9_000,
      photoCount: 2,
      title: { weekday: 6, moment: 'evening', continued: false },
      firstPage: 2,
    },
  ],
  pages: [
    { id: 'p1', template: 'title', slots: [] },
    { id: 'p2', template: 'wide', slots: [{ photoId: asPhotoId('ph1') }], chapter: 0 },
    { id: 'p3', template: 'quote', slots: [], messageIds: [asGuestbookEntryId('m1')] },
    { id: 'p4', template: 'end', slots: [] },
  ],
  selectedCount: 1,
  counts: { photos: 4, photographers: 1, hearts: 2, messages: 1, voices: 0, videos: 0 },
  includedMessages: 1,
  extraMessages: 0,
  hearts: { ph1: 2 },
  photographers: [],
  favouritesPage: null,
  guestbookPage: 3,
}

const DRAFT: BookDraft = {
  options: OPTIONS,
  plan: PLAN,
  edits: {
    ...emptyEdits(),
    texts: { title: 'Pour Léa' },
    captions: { ph1: { mode: 'own', text: 'Le premier regard' } },
    removedPhotos: [asPhotoId('ph9')],
  },
  acks: ['photo.lowRes:ph1'],
  notices: [
    { key: 'refreshed:p2', kind: 'pageRefreshed', pageId: 'p2' },
    { key: 'cover:reset', kind: 'coverReset' },
  ],
  revision: 1,
  pageSeq: 5,
  composedAt: new Date('2026-12-19T10:00:00.000Z'),
}

const NOW = new Date('2026-12-19T10:05:00.000Z')

export interface AlbumBookDraftRepositorySubject {
  readonly repo: AlbumBookDraftRepository
  readonly dispose?: () => Promise<void>
}

export const albumBookDraftRepositoryContract = (
  name: string,
  makeSubject: () => Promise<AlbumBookDraftRepositorySubject>,
): void => {
  describe(`AlbumBookDraftRepository contract: ${name}`, () => {
    let repo: AlbumBookDraftRepository
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repo = subject.repo
      dispose = subject.dispose
    })
    afterEach(async () => {
      await dispose?.()
    })

    it('finds nothing for an event without a draft', async () => {
      expect(await repo.find(WEDDING)).toBeNull()
    })

    it('summarises a draft by its revision and the time of its last write, and nothing for none', async () => {
      expect(await repo.summary(WEDDING)).toBeNull()
      await repo.create(WEDDING, DRAFT, NOW)
      expect(await repo.summary(WEDDING)).toEqual({ revision: 1, updatedAt: NOW })

      const later = new Date('2026-12-19T11:00:00.000Z')
      await repo.save(WEDDING, { ...DRAFT, revision: 2 }, 1, later)
      expect(await repo.summary(WEDDING)).toEqual({ revision: 2, updatedAt: later })
      expect(await repo.summary(GALA)).toBeNull()
    })

    it('round-trips a draft: options, plan with page ids, edits, acks, notices, pageSeq, composedAt', async () => {
      expect(await repo.create(WEDDING, DRAFT, NOW)).toBe(true)

      expect(await repo.find(WEDDING)).toEqual(DRAFT)
    })

    it('round-trips a draft never composed (no composedAt)', async () => {
      await repo.create(WEDDING, { ...DRAFT, composedAt: null }, NOW)

      expect((await repo.find(WEDDING))?.composedAt).toBeNull()
    })

    it('refuses a second draft for the same event and leaves the first as it was', async () => {
      await repo.create(WEDDING, DRAFT, NOW)

      expect(await repo.create(WEDDING, { ...DRAFT, revision: 7 }, NOW)).toBe(false)

      expect((await repo.find(WEDDING))?.revision).toBe(1)
    })

    it('saves under the expected revision and takes the new one', async () => {
      await repo.create(WEDDING, DRAFT, NOW)
      const next: BookDraft = {
        ...DRAFT,
        revision: 2,
        pageSeq: 6,
        acks: [],
        notices: [],
        edits: { ...DRAFT.edits, texts: { title: 'Autre' } },
      }

      expect(await repo.save(WEDDING, next, 1, NOW)).toBe(true)

      expect(await repo.find(WEDDING)).toEqual(next)
    })

    it('refuses a save whose revision moved, and writes nothing', async () => {
      await repo.create(WEDDING, DRAFT, NOW)
      await repo.save(WEDDING, { ...DRAFT, revision: 2 }, 1, NOW)

      const stale: BookDraft = { ...DRAFT, revision: 2, acks: ['x'] }
      expect(await repo.save(WEDDING, stale, 1, NOW)).toBe(false)

      expect(await repo.find(WEDDING)).toEqual({ ...DRAFT, revision: 2 })
    })

    it('refuses a save that does not raise the revision', async () => {
      await repo.create(WEDDING, DRAFT, NOW)

      expect(await repo.save(WEDDING, { ...DRAFT, acks: ['x'] }, 1, NOW)).toBe(false)
      expect(await repo.save(WEDDING, { ...DRAFT, revision: 0 }, 1, NOW)).toBe(false)

      expect(await repo.find(WEDDING)).toEqual(DRAFT)
    })

    it('refuses a save when there is no draft', async () => {
      expect(await repo.save(WEDDING, DRAFT, 1, NOW)).toBe(false)
      expect(await repo.find(WEDDING)).toBeNull()
    })

    it('keeps the drafts of two events apart', async () => {
      await repo.create(WEDDING, DRAFT, NOW)
      await repo.create(GALA, { ...DRAFT, acks: [] }, NOW)
      await repo.save(WEDDING, { ...DRAFT, revision: 2 }, 1, NOW)

      expect((await repo.find(GALA))?.revision).toBe(1)
      expect((await repo.find(GALA))?.acks).toEqual([])
      expect(await repo.save(GALA, { ...DRAFT, revision: 3 }, 2, NOW)).toBe(false)
    })

    it('deletes the draft, idempotently, and only that event`s', async () => {
      await repo.create(WEDDING, DRAFT, NOW)
      await repo.create(GALA, DRAFT, NOW)

      await repo.delete(WEDDING)
      await repo.delete(WEDDING)

      expect(await repo.find(WEDDING)).toBeNull()
      expect(await repo.find(GALA)).not.toBeNull()
      expect(await repo.create(WEDDING, DRAFT, NOW)).toBe(true)
    })
  })
}
