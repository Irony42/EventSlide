import type { Express } from 'express'
import request from '../testing/request'
import type { Agent } from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeRetractPreparation } from '../../../application/usecases/preparation/retractPreparation'
import { FakeGuestHouseholdRepository } from '../../../application/testing/fakeGuestHouseholdRepository'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import { FakeGuestRsvpRepository } from '../../../application/testing/fakeGuestRsvpRepository'
import { makeAcknowledgePreparation } from '../../../application/usecases/preparation/acknowledgePreparation'
import { makeGetPreparation } from '../../../application/usecases/preparation/getPreparation'
import { makeSetPreparationDismissed } from '../../../application/usecases/preparation/setPreparationDismissed'
import { makeEndTestSession } from '../../../application/usecases/preparation/endTestSession'
import { makeEraseTestSession } from '../../../application/usecases/preparation/eraseTestSession'
import { makeStartTestSession } from '../../../application/usecases/preparation/startTestSession'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakeSecretTokens } from '../../../application/testing/fakeSecretTokens'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { AT, anEvent, aUser } from '../../../application/testing/builders'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakePreparationRepository } from '../../../application/testing/fakePreparationRepository'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { buildHarness, signInAs } from '../testing/middlewareHarness'
import type { HttpDeps } from '../types'
import { preparationRoutes } from './preparationRoutes'

/**
 * The preparation checklist routes (spec 38), through a real Express app.
 *
 * The case that matters is the one the spec states: the checklist is the **owner's**. A moderator
 * and another event's owner get `404 event.notFound`, the answer a stranger gets.
 */

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')

const OWNER = '11111111-1111-4111-8111-111111111111'
const MODERATOR = '22222222-2222-4222-8222-222222222222'
const GALA_OWNER = '33333333-3333-4333-8333-333333333333'

const SLUG = 'camille-et-sacha'
const BASE = `/api/events/${SLUG}/preparation`

interface World {
  readonly app: Express
  readonly preparation: FakePreparationRepository
  readonly photos: FakePhotoRepository
  readonly events: FakeEventRepository
}

const buildWorld = (): World => {
  const users = new FakeUserRepository()
  const memberships = new FakeMembershipRepository({ users })
  const events = new FakeEventRepository({ memberships })
  const preparation = new FakePreparationRepository().withEvents(WEDDING, GALA)
  const photos = new FakePhotoRepository()
  const guests = new FakeGuestRepository(photos)

  const harness = buildHarness({
    routes: (app, harnessDeps) => {
      const deps: HttpDeps = { ...harnessDeps, events, memberships, users }
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/gala-owner', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))

      const guestInvites = new FakeGuestInviteRepository()
      const rsvps = new FakeGuestRsvpRepository()
      const common = {
        events,
        memberships,
        preparation,
        photos,
        guestInvites,
        households: new FakeGuestHouseholdRepository(rsvps),
        rsvps,
        clock: deps.clock,
      }
      const erase = makeEraseTestSession({
        photos,
        guests,
        media: new InMemoryMediaStore(),
        preparation,
        bus: deps.bus,
        clock: deps.clock,
      })
      app.use(
        '/api',
        preparationRoutes({
          deps,
          presenter: {
            publicUrl: deps.config.publicUrl,
            uploadLimits: deps.config.uploads,
            clipLimits: {
              maxBytes: deps.config.clips.maxBytes,
              maxSeconds: deps.config.clips.maxSeconds,
              supported: deps.config.clips.supported,
            },
          },
          usecases: {
            getPreparation: makeGetPreparation(common),
            acknowledgePreparation: makeAcknowledgePreparation(common),
            retractPreparation: makeRetractPreparation(common),
            setPreparationDismissed: makeSetPreparationDismissed(common),
            startTestSession: makeStartTestSession({
              events,
              memberships,
              preparation,
              secretTokens: new FakeSecretTokens(),
              erase,
              bus: deps.bus,
              clock: deps.clock,
            }),
            endTestSession: makeEndTestSession({ events, memberships, erase }),
          },
        }),
      )
    },
  })

  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'moderateur@example.test' }),
    aUser({ id: GALA_OWNER, email: 'gala@example.test' }),
  )
  events.seed(
    anEvent({ id: WEDDING, ownerId: OWNER, slug: SLUG, joinCode: 'H7K2QM', status: 'draft' }),
    anEvent({ id: GALA, ownerId: GALA_OWNER, slug: 'gala-annuel', joinCode: 'Z3N9PT' }),
  )
  memberships.seed(
    { eventId: WEDDING, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: WEDDING, userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: GALA, userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
  )
  return { app: harness.app, preparation, photos, events }
}

type Who = 'owner' | 'moderator' | 'gala-owner'

const signedIn = async (world: World, who: Who): Promise<Agent> => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

describe('GET /api/events/:eventSlug/preparation', () => {
  let world: World
  beforeEach(() => {
    world = buildWorld()
  })

  it('answers the owner with the lines, the count and the folded state', async () => {
    const agent = await signedIn(world, 'owner')
    const response = await agent.get(BASE)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      items: [
        { key: 'schedule', group: 'essentials', state: 'todo', doneAt: null, optional: false },
        { key: 'appearance', group: 'essentials', state: 'todo', doneAt: null, optional: false },
        { key: 'moderation', group: 'essentials', state: 'todo', doneAt: null, optional: false },
        {
          key: 'invitations',
          group: 'invite',
          state: 'todo',
          doneAt: null,
          optional: false,
          declinedAt: null,
        },
        { key: 'rsvps', group: 'invite', state: 'hidden', doneAt: null, optional: true },
        { key: 'print', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
        {
          key: 'rehearsal',
          group: 'dayOf',
          state: 'todo',
          doneAt: null,
          optional: false,
          wallSeenAt: null,
        },
        { key: 'moderator', group: 'dayOf', state: 'done', doneAt: null, optional: true },
      ],
      groups: [
        { key: 'essentials', advisedFrom: null, advisedNow: true },
        { key: 'invite', advisedFrom: null, advisedNow: false },
        { key: 'dayOf', advisedFrom: null, advisedNow: false },
      ],
      nextKey: 'schedule',
      doneCount: 0,
      requiredCount: 6,
      allDone: false,
      dismissed: false,
      collapsed: false,
      test: { state: 'none', expiresAt: null },
    })
  })

  it('shows a date as ISO text once the fact happened', async () => {
    await world.preparation.acknowledge(WEDDING, 'print', AT)
    const agent = await signedIn(world, 'owner')
    const response = await agent.get(BASE)
    expect(response.body.items[5]).toEqual({
      key: 'print',
      group: 'dayOf',
      state: 'done',
      doneAt: AT.toISOString(),
      optional: false,
    })
  })

  it.each(['live', 'closed'] as const)(
    'still answers its owner when the event is %s',
    async (status) => {
      world.events.seed(
        anEvent({ id: WEDDING, ownerId: OWNER, slug: SLUG, joinCode: 'H7K2QM', status }),
      )
      const agent = await signedIn(world, 'owner')
      const response = await agent.get(BASE)
      expect(response.status).toBe(200)
      expect(response.body.collapsed).toBe(true)
    },
  )

  it.each(['moderator', 'gala-owner'] as const)(
    'answers %s as an event that is not there',
    async (who) => {
      const agent = await signedIn(world, who)
      const response = await agent.get(BASE)
      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    },
  )

  it('answers a caller with no session 401', async () => {
    const response = await request(world.app).get(BASE)
    expect(response.status).toBe(401)
  })
})

describe('POST /api/events/:eventSlug/preparation/ack', () => {
  let world: World
  beforeEach(() => {
    world = buildWorld()
  })

  it('records the fact and answers its key', async () => {
    const agent = await signedIn(world, 'owner')
    const response = await agent.post(`${BASE}/ack`).send({ key: 'print' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ key: 'print' })
    expect((await world.preparation.find(WEDDING)).printOpenedAt).toEqual(AT)
  })

  it.each(['wall', 'moderator', 'nonsense'])(
    'answers 400 preparation.keyInvalid for %s',
    async (key) => {
      const agent = await signedIn(world, 'owner')
      const response = await agent.post(`${BASE}/ack`).send({ key })
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('preparation.keyInvalid')
      expect((await world.preparation.find(WEDDING)).wallSeenAt).toBeNull()
    },
  )

  it('refuses a body with another field, or no key', async () => {
    const agent = await signedIn(world, 'owner')
    expect((await agent.post(`${BASE}/ack`).send({ key: 'print', at: 'x' })).status).toBe(400)
    expect((await agent.post(`${BASE}/ack`).send({})).status).toBe(400)
  })

  it.each(['moderator', 'gala-owner'] as const)(
    'answers %s 404 and records nothing',
    async (who) => {
      const agent = await signedIn(world, who)
      const response = await agent.post(`${BASE}/ack`).send({ key: 'print' })
      expect(response.status).toBe(404)
      expect((await world.preparation.find(WEDDING)).printOpenedAt).toBeNull()
    },
  )
})

describe('DELETE /api/events/:eventSlug/preparation/ack/:key', () => {
  let world: World
  beforeEach(() => {
    world = buildWorld()
  })

  it('takes "no invitation" back with 204, and the line is to do again', async () => {
    const agent = await signedIn(world, 'owner')
    expect((await agent.post(`${BASE}/ack`).send({ key: 'invitations' })).status).toBe(200)
    const before = await agent.get(BASE)
    expect(before.body.items.find((i: { key: string }) => i.key === 'invitations')).toMatchObject({
      state: 'done',
      doneAt: AT.toISOString(),
      declinedAt: AT.toISOString(),
    })

    expect((await agent.delete(`${BASE}/ack/invitations`)).status).toBe(204)
    const after = await agent.get(BASE)
    expect(after.body.items.find((i: { key: string }) => i.key === 'invitations')).toMatchObject({
      state: 'todo',
      declinedAt: null,
    })
  })

  it.each(['print', 'appearance', 'wall', 'nonsense'])(
    'answers 400 preparation.keyInvalid for %s and keeps the facts',
    async (key) => {
      await world.preparation.acknowledge(WEDDING, 'print', AT)
      const agent = await signedIn(world, 'owner')
      const response = await agent.delete(`${BASE}/ack/${key}`)
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('preparation.keyInvalid')
      expect((await world.preparation.find(WEDDING)).printOpenedAt).toEqual(AT)
    },
  )

  it.each(['moderator', 'gala-owner'] as const)('refuses %s with 404', async (who) => {
    await world.preparation.acknowledge(WEDDING, 'invitations', AT)
    const agent = await signedIn(world, who)
    expect((await agent.delete(`${BASE}/ack/invitations`)).status).toBe(404)
    expect((await world.preparation.find(WEDDING)).invitationsDeclinedAt).toEqual(AT)
  })

  it('answers a caller with no session 401', async () => {
    expect((await request(world.app).delete(`${BASE}/ack/invitations`)).status).toBe(401)
  })
})

describe('the dismissal of the list', () => {
  let world: World
  beforeEach(() => {
    world = buildWorld()
  })

  it('hides it with PUT and shows it again with DELETE, both 204', async () => {
    const agent = await signedIn(world, 'owner')

    expect((await agent.put(`${BASE}/dismiss`)).status).toBe(204)
    expect((await agent.get(BASE)).body.dismissed).toBe(true)

    expect((await agent.delete(`${BASE}/dismiss`)).status).toBe(204)
    expect((await agent.get(BASE)).body.dismissed).toBe(false)
  })

  it('is idempotent', async () => {
    const agent = await signedIn(world, 'owner')
    expect((await agent.put(`${BASE}/dismiss`)).status).toBe(204)
    expect((await agent.put(`${BASE}/dismiss`)).status).toBe(204)
  })

  it.each(['moderator', 'gala-owner'] as const)('refuses %s with 404', async (who) => {
    const agent = await signedIn(world, who)
    expect((await agent.put(`${BASE}/dismiss`)).status).toBe(404)
    expect((await agent.delete(`${BASE}/dismiss`)).status).toBe(404)
    expect((await world.preparation.find(WEDDING)).dismissedAt).toBeNull()
  })
})

describe('the rehearsal: POST and DELETE /api/events/:eventSlug/preparation/test', () => {
  let world: World
  beforeEach(() => {
    world = buildWorld()
  })

  it('starts one and answers its link once: the join link of the event with the key', async () => {
    const agent = await signedIn(world, 'owner')

    const response = await agent.post(`${BASE}/test`)

    expect(response.status).toBe(201)
    expect(response.body.token).toBe('secret-1')
    expect(response.body.link).toMatch(/\/join\/H7K2QM\?test=secret-1$/)
    expect(Date.parse(response.body.expiresAt)).toBe(AT.getTime() + 20 * 60_000)
  })

  it('keeps only the digest of the key, never the key', async () => {
    const agent = await signedIn(world, 'owner')

    const response = await agent.post(`${BASE}/test`)

    const session = await world.preparation.findTestSession(WEDDING)
    expect(session?.tokenHash).not.toBe(response.body.token)
    expect(JSON.stringify(session)).not.toContain(response.body.token)
  })

  it('shows the rehearsal waiting in the checklist, and nothing once it is ended', async () => {
    const agent = await signedIn(world, 'owner')
    await agent.post(`${BASE}/test`)

    expect((await agent.get(BASE)).body.test.state).toBe('waiting')

    expect((await agent.delete(`${BASE}/test`)).status).toBe(204)
    expect((await agent.get(BASE)).body.test).toEqual({ state: 'none', expiresAt: null })
  })

  it('ends what is not there as a success, twice', async () => {
    const agent = await signedIn(world, 'owner')

    expect((await agent.delete(`${BASE}/test`)).status).toBe(204)
    expect((await agent.delete(`${BASE}/test`)).status).toBe(204)
  })

  it.each(['moderator', 'gala-owner'] as const)(
    'refuses %s with 404 and starts nothing',
    async (who) => {
      const agent = await signedIn(world, who)

      expect((await agent.post(`${BASE}/test`)).status).toBe(404)
      expect((await agent.delete(`${BASE}/test`)).status).toBe(404)
      expect(await world.preparation.findTestSession(WEDDING)).toBeNull()
    },
  )

  it('answers a caller with no session 401', async () => {
    expect((await request(world.app).post(`${BASE}/test`)).status).toBe(401)
  })

  it('answers 409 preparation.testNotAllowed for a closed event', async () => {
    world.events.seed(
      anEvent({ id: WEDDING, ownerId: OWNER, slug: SLUG, joinCode: 'H7K2QM', status: 'closed' }),
    )
    const agent = await signedIn(world, 'owner')

    const response = await agent.post(`${BASE}/test`)

    expect([response.status, response.body.error.code]).toEqual([409, 'preparation.testNotAllowed'])
  })

  it('limits the starts to five an hour for an event: the sixth is 429', async () => {
    const agent = await signedIn(world, 'owner')

    const statuses: number[] = []
    for (let start = 0; start < 6; start += 1) {
      statuses.push((await agent.post(`${BASE}/test`)).status)
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429])
  })
})
