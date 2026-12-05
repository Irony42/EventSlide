import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AT,
  aClient,
  aGuest,
  aPhoto,
  aShareLink,
  aUser,
  anEvent,
  atPlus,
} from '../../application/testing/builders'
import type { SiteWorld } from '../../application/testing/fakeSiteOverview'
import { MS_PER_DAY } from '../../domain/shared/time'
import { asClientId, asUserId } from '../../domain/shared/ids'
import { closeDatabase, type Db } from './connection'
import { SqliteActivationFunnel } from './sqliteActivationFunnel'
import { SqliteShareLinkRepository } from './sqliteShareLinkRepository'
import { migratedDb, sqliteWorld } from './testing/sqliteSiteWorld'

/**
 * Ring 3. The activation funnel's SQL over a real, migrated database written through the product's
 * own repositories: what each step counts, what it leaves out, and that the period moves the cohort.
 * Every case plants the thing a step must count and, beside it, the near miss it must not.
 */

const NOW = atPlus(100 * MS_PER_DAY)
const OLD = AT
const RECENT = atPlus(95 * MS_PER_DAY)
const FINISHED = 10

describe('SqliteActivationFunnel', () => {
  let db: Db
  let world: SiteWorld
  let funnel: SqliteActivationFunnel
  let seq = 0

  beforeEach(() => {
    db = migratedDb()
    world = sqliteWorld(db)
    funnel = new SqliteActivationFunnel(db)
    seq = 0
  })

  afterEach(() => {
    closeDatabase(db)
  })

  const next = (prefix: string): string => `${prefix}-${(seq += 1)}`

  /** An account that owns a client, the way a signup makes one. */
  const owner = async (
    createdAt: Date,
    siteRole: 'none' | 'operator' = 'none',
  ): Promise<string> => {
    const id = next('owner')
    const clientId = next('client')
    await world.addAccount(
      aUser({
        id,
        email: `${id}@example.test`,
        createdAt,
        ...(siteRole === 'none' ? {} : { siteRole }),
      }),
    )
    await world.addClient(aClient({ id: clientId, createdAt }))
    await world.addClientMember({
      clientId: asClientId(clientId),
      userId: asUserId(id),
      role: 'owner',
      grantedAt: createdAt,
    })
    return id
  }

  const event = async (ownerId: string, createdAt: Date): Promise<string> => {
    const id = next('event')
    await world.addEvent(
      anEvent({
        id,
        ownerId,
        slug: id,
        joinCode: `J${String(seq).padStart(5, '0')}`,
        createdAt,
      }),
    )
    return id
  }

  const guestPhotos = async (
    eventId: string,
    count: number,
    options: { readonly isTest?: boolean } = {},
  ): Promise<readonly string[]> => {
    const guestId = next('guest')
    await world.addGuest(aGuest({ id: guestId, eventId }))
    const ids: string[] = []
    for (let index = 0; index < count; index += 1) {
      const id = next('photo')
      ids.push(id)
      await world.addPhoto(
        aPhoto({
          id,
          eventId,
          author: { kind: 'guest', id: guestId },
          ...(options.isTest === true ? { isTest: true } : {}),
        }),
      )
    }
    return ids
  }

  const read = (since: Date | null = null) => funnel.read({ since, finishedMinPhotos: FINISHED })

  it('is all zeros on an empty box', async () => {
    expect(await read()).toEqual({
      accounts: { created: 0, withEvent: 0 },
      events: { created: 0, withGuestPhoto: 0, finished: 0, shared: 0 },
    })
  })

  it('counts an account that owns a client, and the ones among them that own an event', async () => {
    await owner(RECENT)
    const active = await owner(RECENT)
    await event(active, RECENT)

    expect((await read()).accounts).toEqual({ created: 2, withEvent: 1 })
  })

  it('leaves out the operator, and the events the operator owns', async () => {
    const operator = await owner(RECENT, 'operator')
    const someone = await owner(RECENT)
    const operatorEvent = await event(operator, RECENT)
    await guestPhotos(operatorEvent, 3)
    await event(someone, RECENT)

    expect(await read()).toMatchObject({
      accounts: { created: 1, withEvent: 1 },
      events: { created: 1, withGuestPhoto: 0 },
    })
  })

  it('leaves out an account that is a member of a client and owns none', async () => {
    await owner(RECENT)
    const colleagueId = next('colleague')
    await world.addAccount(aUser({ id: colleagueId, email: 'c@example.test', createdAt: RECENT }))
    const row = db.prepare<[], { client_id: string }>('SELECT client_id FROM client_members').get()
    await world.addClientMember({
      clientId: asClientId(row?.client_id ?? ''),
      userId: asUserId(colleagueId),
      role: 'member',
      grantedAt: RECENT,
    })

    expect((await read()).accounts.created).toBe(1)
  })

  it('counts an event with a guest photograph, and not one with only a host photograph', async () => {
    const host = await owner(RECENT)
    const withGuest = await event(host, RECENT)
    const hostOnly = await event(host, RECENT)
    await guestPhotos(withGuest, 1)
    await world.addPhoto(
      aPhoto({ id: next('photo'), eventId: hostOnly, author: { kind: 'host', id: host } }),
    )

    expect((await read()).events).toEqual({ created: 2, withGuestPhoto: 1, finished: 0, shared: 0 })
  })

  it('does not count the rehearsal photograph or a photograph the operator took down', async () => {
    const host = await owner(RECENT)
    const rehearsal = await event(host, RECENT)
    const takenDown = await event(host, RECENT)
    const stillThere = await event(host, RECENT)
    await guestPhotos(rehearsal, 12, { isTest: true })
    const ids = await guestPhotos(takenDown, FINISHED)
    db.prepare(`UPDATE photos SET taken_down_at = ? WHERE id = ?`).run(RECENT.toISOString(), ids[0])
    await guestPhotos(stillThere, FINISHED)

    // The rehearsal event has none, the second is one short of finished, the third is finished.
    expect((await read()).events).toEqual({ created: 3, withGuestPhoto: 2, finished: 1, shared: 0 })
  })

  it('counts an event as finished from the threshold, not before', async () => {
    const host = await owner(RECENT)
    const nine = await event(host, RECENT)
    const ten = await event(host, RECENT)
    await guestPhotos(nine, FINISHED - 1)
    await guestPhotos(ten, FINISHED)

    expect((await read()).events).toMatchObject({ withGuestPhoto: 2, finished: 1 })
  })

  it('counts a finished event as shared with a link, revoked or not, or a sealed archive, not a queued one', async () => {
    const host = await owner(RECENT)
    const linked = await event(host, RECENT)
    const exported = await event(host, RECENT)
    const queued = await event(host, RECENT)
    const unfinished = await event(host, RECENT)
    for (const id of [linked, exported, queued]) await guestPhotos(id, FINISHED)
    await guestPhotos(unfinished, 1)

    const links = new SqliteShareLinkRepository(db)
    await links.replaceCurrent(
      aShareLink({ id: next('link'), eventId: linked, createdBy: host, createdAt: RECENT }),
      RECENT,
    )
    const insertExport = db.prepare(
      `INSERT INTO event_exports (event_id, status, requested_at, sealed_at) VALUES (?, ?, ?, ?)`,
    )
    insertExport.run(exported, 'sealed', RECENT.toISOString(), RECENT.toISOString())
    insertExport.run(queued, 'queued', RECENT.toISOString(), null)
    // A link on an event that is not finished is shared, but it is not this funnel's last step.
    await links.replaceCurrent(
      aShareLink({ id: next('link'), eventId: unfinished, createdBy: host, createdAt: RECENT }),
      RECENT,
    )

    expect((await read()).events).toEqual({
      created: 4,
      withGuestPhoto: 4,
      finished: 3,
      shared: 2,
    })
  })

  it('cohorts accounts and events by their own creation date', async () => {
    const oldHost = await owner(OLD)
    await event(oldHost, RECENT)
    const newHost = await owner(RECENT)
    await event(newHost, OLD)
    const since = new Date(NOW.getTime() - 30 * MS_PER_DAY)

    expect(await read(since)).toMatchObject({
      accounts: { created: 1, withEvent: 1 },
      events: { created: 1 },
    })
    expect(await read(null)).toMatchObject({
      accounts: { created: 2, withEvent: 2 },
      events: { created: 2 },
    })
  })

  it('takes the start of the period as inclusive, to the millisecond', async () => {
    const since = new Date(NOW.getTime() - 30 * MS_PER_DAY)
    const exactly = await owner(since)
    await owner(new Date(since.getTime() - 1))
    await event(exactly, since)
    await event(exactly, new Date(since.getTime() - 1))

    expect(await read(since)).toMatchObject({
      accounts: { created: 1 },
      events: { created: 1 },
    })
  })

  it('counts a guest photograph whatever its moderation status', async () => {
    const host = await owner(RECENT)
    const pending = await event(host, RECENT)
    const [id] = await guestPhotos(pending, 1)
    db.prepare(`UPDATE photos SET status = 'rejected' WHERE id = ?`).run(id)

    expect((await read()).events.withGuestPhoto).toBe(1)
  })

  it('refuses a threshold that is not a positive integer', async () => {
    await expect(funnel.read({ since: null, finishedMinPhotos: 0 })).rejects.toThrow(RangeError)
  })
})
