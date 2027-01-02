import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aClient, aUser, anEvent } from '../../application/testing/builders'
import { asEventId } from '../../domain/shared/ids'
import { closeDatabase, type Db } from './connection'
import { SqliteWallOwners } from './sqliteWallOwners'
import { migratedDb, revealDatabase, sqliteWorld } from './testing/sqliteSiteWorld'

/** Whose walls are open, for the operator, against a real database: the client, the date, no content. */

const STARTS = new Date('2026-12-17T18:00:00.000Z')
const PLANT = { name: 'PLANTED-NAME-ZXQ', slug: 'planted-slug-zxq', joinCode: 'H7K2QM' }

describe('SqliteWallOwners', () => {
  let db: Db
  let reader: SqliteWallOwners

  beforeEach(async () => {
    db = migratedDb()
    reader = new SqliteWallOwners(db)
    const world = sqliteWorld(db)
    await world.addAccount(aUser({ id: 'host' }))
    await world.addClient(aClient({ id: 'client-1', name: 'Camille et Sacha' }))
    await world.addEvent(
      anEvent({ id: 'evt', ownerId: 'host', clientId: 'client-1', startsAt: STARTS, ...PLANT }),
    )
    await world.addEvent(
      anEvent({
        id: 'alone',
        ownerId: 'host',
        clientId: null,
        startsAt: null,
        slug: 'alone',
        joinCode: 'H7K2QN',
      }),
    )
  })
  afterEach(() => closeDatabase(db))

  it('names the client and the date of each event asked for, and of no other', async () => {
    const owners = await reader.ownersOf([asEventId('evt')])
    expect([...owners]).toEqual([
      ['evt', { client: { id: 'client-1', name: 'Camille et Sacha' }, startsAt: STARTS }],
    ])
  })

  it('says an event without a client or a date has none, and leaves out one that is gone', async () => {
    const owners = await reader.ownersOf([asEventId('alone'), asEventId('erased')])
    expect([...owners]).toEqual([['alone', { client: null, startsAt: null }]])
  })

  it("never hands back the event's name, slug or join code", async () => {
    const answer = JSON.stringify([...(await reader.ownersOf([asEventId('evt')]))])
    for (const planted of Object.values(PLANT)) {
      expect(revealDatabase(db)).toContain(planted)
      expect(answer).not.toContain(planted)
    }
  })
})
