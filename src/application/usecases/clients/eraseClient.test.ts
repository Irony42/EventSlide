import { beforeEach, describe, expect, it } from 'vitest'
import { ContentHash } from '../../../domain/photos/contentHash'
import { asClientId, asEventId, asUserId, type EventId } from '../../../domain/shared/ids'
import { AT, aClient, aUser, anEvent, atPlus } from '../../testing/builders'
import { FakeAccountHoldings } from '../../testing/fakeAccountHoldings'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import type { TakedownAct } from '../notices/notifyTakedown'
import { makeEraseClient, type EraseClientDeps } from './eraseClient'
import { makeFinalizeClient } from './finalizeOffboardedClients'

/**
 * The operator deletes a client at once (no window): its events and their files, its signup request, the
 * accounts that were only its own and the client itself go; what the operator chose to keep (a purge hold)
 * stops it before anything is written; the host is told only when the operator asked, and only once
 * everything went.
 */

const OPERATOR = { kind: 'operator', userId: asUserId('user-operator') } as const
const CLIENT = asClientId('client-1')
const OTHER = asClientId('client-2')
const NOW = atPlus(86_400_000)

const hash = (() => {
  const made = ContentHash.create('a'.repeat(ContentHash.hexLength))
  if (!made.ok) throw new Error('fixture')
  return made.value
})()

describe('eraseClient', () => {
  let clients: FakeClientRepository
  let users: FakeUserRepository
  let holdings: FakeAccountHoldings
  let events: FakeEventRepository
  let memberships: FakeMembershipRepository
  let media: InMemoryMediaStore
  let audit: FakeAuditLog
  let booksDeleted: EventId[]
  let exportsDeleted: EventId[]
  let signupsErased: string[]
  let wallsErased: EventId[]
  let prepared: TakedownAct[]
  let sent: number
  let deps: EraseClientDeps

  const seat = (clientId: typeof CLIENT, userId: string, role: 'owner' | 'member' = 'member') =>
    clients.grantMember({ clientId, userId: asUserId(userId), role, grantedAt: AT })

  beforeEach(async () => {
    clients = new FakeClientRepository().seed(
      aClient({ id: 'client-1', name: 'Mariage de Léa' }),
      aClient({ id: 'client-2', name: 'Studio Sacha' }),
    )
    users = new FakeUserRepository().seed(
      aUser({ id: 'user-owner', email: 'lea@example.test' }),
      aUser({ id: 'user-shared', email: 'partage@example.test' }),
      aUser({ id: 'user-operator', email: 'operateur@example.test', siteRole: 'operator' }),
      aUser({ id: 'user-moderator', email: 'moderatrice@example.test' }),
      aUser({ id: 'user-studio', email: 'studio@example.test' }),
    )
    holdings = new FakeAccountHoldings()
    memberships = new FakeMembershipRepository().seed(
      // Invited to an event of the client, and a member of no client.
      {
        eventId: asEventId('live'),
        userId: asUserId('user-moderator'),
        role: 'moderator',
        grantedAt: AT,
      },
      // Invited to an event of the client, and a member of another client.
      {
        eventId: asEventId('closed'),
        userId: asUserId('user-studio'),
        role: 'moderator',
        grantedAt: AT,
      },
    )
    events = new FakeEventRepository({ memberships, clients })
    events.seed(
      anEvent({
        id: 'live',
        slug: 'en-cours',
        joinCode: 'AAAAAA',
        status: 'live',
        clientId: 'client-1',
      }),
      anEvent({
        id: 'draft',
        slug: 'brouillon',
        joinCode: 'BBBBBB',
        status: 'draft',
        clientId: 'client-1',
      }),
      anEvent({
        id: 'closed',
        slug: 'termine',
        joinCode: 'CCCCCC',
        status: 'closed',
        clientId: 'client-1',
      }),
      anEvent({
        id: 'other',
        slug: 'autre',
        joinCode: 'DDDDDD',
        status: 'live',
        clientId: 'client-2',
      }),
    )
    media = new InMemoryMediaStore()
    for (const id of ['live', 'closed', 'other']) {
      await media.put(asEventId(id), hash, 'display', new Uint8Array([1, 2, 3]))
    }
    audit = new FakeAuditLog().withAccounts(OPERATOR.userId)
    booksDeleted = []
    exportsDeleted = []
    signupsErased = []
    wallsErased = []
    prepared = []
    sent = 0
    const clock = new FakeClock(NOW)
    deps = {
      clients,
      events,
      media,
      memberships,
      bookFiles: { delete: async (id) => void booksDeleted.push(id) },
      exportFiles: { delete: async (id) => void exportsDeleted.push(id) },
      signups: {
        eraseForClient: async (id) => {
          signupsErased.push(id)
          return 1
        },
      },
      finalizeClient: makeFinalizeClient({ clients, users, holdings, audit, clock }),
      audit,
      clock,
      notice: async (act) => {
        prepared.push(act)
        return () => {
          sent += 1
        }
      },
      eraseWallRemote: async (id) => void wallsErased.push(id),
    }
    await seat(CLIENT, 'user-owner', 'owner')
    await seat(CLIENT, 'user-shared')
    await seat(OTHER, 'user-shared')
    await seat(OTHER, 'user-studio')
  })

  it("withdraws the client's hosts' feedback once the client is frozen and before its events go (spec 43)", async () => {
    const seen: { client: string; events: number }[] = []
    deps = {
      ...deps,
      feedbackErasure: {
        forClient: async (clientId) => {
          seen.push({ client: clientId, events: (await events.listByClient(CLIENT)).length })
          return 2
        },
      },
    }

    const result = await erase()

    expect(result.ok).toBe(true)
    expect(seen).toEqual([{ client: 'client-1', events: 3 }])
  })

  const erase = (patch: { notifyHost?: boolean; hostReason?: string } = {}) =>
    makeEraseClient(deps)({ clientId: CLIENT, actor: OPERATOR, ...patch })
  const exists = async (id: string) => (await users.findById(asUserId(id))) !== null
  const eventIds = async () => (await events.listByClient(CLIENT)).map((event) => event.id)
  const actions = async () =>
    (await audit.list({ limit: 50 })).items.map((item) => item.action).reverse()

  it('deletes every event of the client with its photographs, book and archive, and leaves the others', async () => {
    expect(await erase()).toEqual({ ok: true, value: undefined })

    expect(await eventIds()).toEqual([])
    expect(await events.findById(asEventId('other'))).not.toBeNull()
    expect([...(await media.listEvents())]).toEqual(['other'])
    expect(booksDeleted.sort()).toEqual(['closed', 'draft', 'live'])
    expect(exportsDeleted.sort()).toEqual(['closed', 'draft', 'live'])
  })

  it('deletes the accounts that were only the client’s, keeps one that belongs elsewhere, and deletes the client', async () => {
    await erase()

    expect(await exists('user-owner')).toBe(false)
    expect(await exists('user-shared')).toBe(true)
    expect(await clients.memberRole(OTHER, asUserId('user-shared'))).toBe('member')
    expect(await clients.findById(CLIENT)).toBeNull()
    expect(await clients.findById(OTHER)).not.toBeNull()
  })

  it('deletes an account that had a part in its events only, and keeps one that belongs to another client', async () => {
    await erase()

    expect(await exists('user-moderator')).toBe(false)
    expect(await exists('user-studio')).toBe(true)
    expect(await clients.memberRole(OTHER, asUserId('user-studio'))).toBe('member')
  })

  it('erases the signup request that opened the client', async () => {
    await erase()

    expect(signupsErased).toEqual([CLIENT])
  })

  it('records one client.erased line first, then the finalisation’s own lines, all under the operator', async () => {
    await erase()

    expect(await actions()).toEqual([
      'client.erased',
      'account.deleted',
      'account.deleted',
      'client.finalized',
    ])
    const [first] = (await audit.list({ limit: 50 })).items.slice(-1)
    expect(first).toMatchObject({
      action: 'client.erased',
      subject: { type: 'client', id: CLIENT },
      clientId: CLIENT,
      details: { events: 3 },
    })
    const actors = (await audit.list({ limit: 50 })).items.map((item) => item.actor)
    expect(new Set(actors.map((actor) => JSON.stringify(actor))).size).toBe(1)
    expect(actors[0]).toMatchObject({ kind: 'operator' })
  })

  it('erases the wall remote of a live event only', async () => {
    await erase()

    expect(wallsErased).toEqual(['live'])
  })

  it('tells the owners when the operator asked, with their reason, after everything went', async () => {
    deps = {
      ...deps,
      finalizeClient: async (clientId, actor) => {
        // The mail was prepared before the accounts went, and is not sent yet.
        expect(prepared).toHaveLength(1)
        expect(sent).toBe(0)
        return makeFinalizeClient({ clients, users, holdings, audit, clock: new FakeClock(NOW) })(
          clientId,
          actor,
        )
      },
    }

    await erase({ hostReason: 'À votre demande.' })

    expect(prepared).toEqual([
      { kind: 'clientErased', clientId: CLIENT, reason: 'À votre demande.', at: NOW },
    ])
    expect(sent).toBe(1)
  })

  it('tells nobody when the operator unticked "Prévenir l’hôte"', async () => {
    await erase({ notifyHost: false, hostReason: 'Ignoré.' })

    expect(prepared).toEqual([])
    expect(sent).toBe(0)
    expect(await clients.findById(CLIENT)).toBeNull()
  })

  it('refuses a client with an event under a purge hold, before anything is written', async () => {
    await events.setPurgeHeld(asEventId('closed'), AT)

    const result = await erase()

    expect(result.ok ? null : result.error.code).toBe('client.purgeHeld')
    expect(result.ok ? null : result.error.kind).toBe('conflict')
    expect(await eventIds()).toHaveLength(3)
    expect(await actions()).toEqual([])
    expect((await clients.findById(CLIENT))?.isOffboarding()).toBe(false)
    expect(prepared).toEqual([])
  })

  it('answers client.notFound for a client nobody holds, and writes nothing', async () => {
    const result = await makeEraseClient(deps)({ clientId: asClientId('nope'), actor: OPERATOR })

    expect(result.ok ? null : result.error.code).toBe('client.notFound')
    expect(await actions()).toEqual([])
  })

  it('refuses an actor that is not an account, and deletes nothing', async () => {
    const result = await makeEraseClient(deps)({ clientId: CLIENT, actor: { kind: 'operator' } })

    expect(result.ok ? null : result.error.code).toBe('audit.actorUserRequired')
    expect(await eventIds()).toHaveLength(3)
    expect(await exists('user-owner')).toBe(true)
    expect((await clients.findById(CLIENT))?.isOffboarding()).toBe(false)
  })

  it('refuses a reason for the host that is too long, before anything is read', async () => {
    const result = await erase({ hostReason: 'x'.repeat(501) })

    expect(result.ok ? null : result.error.code).toBe('takedown.hostReasonInvalid')
    expect(await eventIds()).toHaveLength(3)
    expect(await actions()).toEqual([])
  })

  it('finishes when a media folder cannot be removed: the row is gone and the files are left to the orphan sweep', async () => {
    media.failEventPurges(asEventId('closed'))

    expect((await erase()).ok).toBe(true)
    expect(await clients.findById(CLIENT)).toBeNull()
    expect([...(await media.listEvents())].sort()).toEqual(['closed', 'other'])
  })

  it('answers client.eraseIncomplete, sends nothing and leaves the client frozen and due when an event is held in between', async () => {
    deps = {
      ...deps,
      events: {
        ...events,
        listByClient: events.listByClient.bind(events),
        // The live event is held in between; the others go.
        deleteUnlessHeld: async (id: EventId) =>
          id !== asEventId('live') && events.deleteUnlessHeld(id),
      },
    }

    const result = await erase()

    expect(result.ok ? null : result.error.code).toBe('client.eraseIncomplete')
    expect(sent).toBe(0)
    const frozen = await clients.findById(CLIENT)
    expect(frozen?.isOffboarding()).toBe(true)
    expect(frozen?.purgeAfter).toEqual(NOW)
    // The live event was not deleted, so its wall remote is left as it was.
    expect(wallsErased).toEqual([])
  })

  it('answers client.eraseIncomplete and sends nothing when the client cannot be finalised', async () => {
    deps = {
      ...deps,
      finalizeClient: async () => {
        throw new Error('the client is not empty')
      },
    }

    const result = await erase()

    expect(result.ok ? null : result.error.code).toBe('client.eraseIncomplete')
    expect(result.ok ? null : result.error.kind).toBe('unexpected')
    expect(sent).toBe(0)
    expect(await eventIds()).toEqual([])
  })
})
