import { describe, expect, it } from 'vitest'
import {
  ALBUM_BOOK_DRAFT_CONTRACT_FIXTURES,
  albumBookDraftRepositoryContract,
} from '../../application/testing/contracts/albumBookDraftRepositoryContract'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, openDatabase, type Db } from './connection'
import { migrate } from './migrator'
import { migrations } from './migrations'
import { SqliteAlbumBookDraftRepository } from './sqliteAlbumBookDraftRepository'

const AT = '2026-12-19T10:00:00.000Z'
const WEDDING = asEventId('evt-wedding')

const migratedDatabase = (): Db => {
  const db = openDatabase({ path: ':memory:' })
  migrate(db, migrations)
  db.prepare(
    `INSERT INTO users (id, email, password_hash, created_at)
          VALUES ('user-host', 'host@example.test', 'hash:x', ?)`,
  ).run(AT)
  const insertEvent = db.prepare(
    `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
          VALUES (@id, 'user-host', @id, @id, @id, 'live', '{}', 1000000000, @at)`,
  )
  for (const id of ALBUM_BOOK_DRAFT_CONTRACT_FIXTURES.eventIds) insertEvent.run({ id, at: AT })
  return db
}

albumBookDraftRepositoryContract('sqlite', async () => {
  const db = migratedDatabase()
  return {
    repo: new SqliteAlbumBookDraftRepository(db),
    dispose: async () => closeDatabase(db),
  }
})

describe('SqliteAlbumBookDraftRepository', () => {
  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO album_book_drafts (event_id, revision, page_seq, options_json, plan_json, edits_json,
                                      acks_json, notices_json, composed_at, created_at, updated_at)
       VALUES ('evt-wedding', 1, 1, ?, ?, ?, '[]', '[]', NULL, ?, ?)`,
    ).run(
      JSON.stringify({
        title: 'T',
        subtitle: '',
        language: 'fr',
        style: 'classique',
        selection: { kind: 'all' },
        showAuthors: false,
        showCaptions: false,
        includeGuestbook: false,
        printVersion: false,
        timeZone: 'Europe/Paris',
      }),
      JSON.stringify({
        chapters: [],
        pages: [{ id: 'p1', template: 'title', slots: [] }],
        selectedCount: 0,
        counts: { photos: 0, photographers: 0, hearts: 0, messages: 0, voices: 0, videos: 0 },
        includedMessages: 0,
        extraMessages: 0,
        hearts: {},
        photographers: [],
        favouritesPage: null,
        guestbookPage: null,
      }),
      JSON.stringify({
        texts: {},
        dedication: null,
        chapters: {},
        captions: {},
        removedPhotos: [],
        coverPhoto: null,
        focal: {},
        guestbook: { excluded: [], quote: null },
        textPages: [],
      }),
      AT,
      AT,
    )
  }

  it('reads a well-formed row', async () => {
    const db = migratedDatabase()
    seed(db)
    expect(await new SqliteAlbumBookDraftRepository(db).find(WEDDING)).toMatchObject({
      revision: 1,
      pageSeq: 1,
      composedAt: null,
    })
    closeDatabase(db)
  })

  it.each([
    ['options_json', '{"title":1}'],
    ['plan_json', '{"pages":[]}'],
    ['edits_json', '{"texts":{"title":"x"},"extra":1}'],
    ['acks_json', '[1]'],
    ['notices_json', '[{"key":"k","kind":"other"}]'],
  ])('refuses to read a row whose %s was tampered with', async (column, value) => {
    const db = migratedDatabase()
    seed(db)
    db.prepare(`UPDATE album_book_drafts SET ${column} = ?`).run(value)

    await expect(new SqliteAlbumBookDraftRepository(db).find(WEDDING)).rejects.toThrow(
      new RegExp(column),
    )
    closeDatabase(db)
  })

  it('refuses a document that is not JSON at the schema (json_valid)', () => {
    const db = migratedDatabase()
    seed(db)
    expect(() => db.prepare(`UPDATE album_book_drafts SET plan_json = 'oops'`).run()).toThrow()
    closeDatabase(db)
  })

  it('refuses to write a draft whose edits carry an unknown key', async () => {
    const db = migratedDatabase()
    const repo = new SqliteAlbumBookDraftRepository(db)
    seed(db)
    const draft = await repo.find(WEDDING)
    if (draft === null) throw new Error('arrange')
    const smuggled = { ...draft, edits: { ...draft.edits, note: 'Léa, 06 12 34 56 78' } }

    await expect(
      repo.save(WEDDING, { ...smuggled, revision: 2 }, 1, new Date(AT)),
    ).rejects.toThrow()

    expect((await repo.find(WEDDING))?.revision).toBe(1)
    closeDatabase(db)
  })

  it('is removed with its event', async () => {
    const db = migratedDatabase()
    seed(db)

    db.prepare(`DELETE FROM events WHERE id = 'evt-wedding'`).run()

    expect(await new SqliteAlbumBookDraftRepository(db).find(WEDDING)).toBeNull()
    closeDatabase(db)
  })
})
