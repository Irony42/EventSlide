import type { Express } from 'express'
import request from '../testing/request'
import type { Agent } from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeAcknowledgePreparation } from '../../../application/usecases/preparation/acknowledgePreparation'
import { makeGetPreparation } from '../../../application/usecases/preparation/getPreparation'
import { makeSetPreparationDismissed } from '../../../application/usecases/preparation/setPreparationDismissed'
import { AT, anEvent, aUser } from '../../../application/testing/builders'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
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
}

const buildWorld = (): World => {
  const users = new FakeUserRepository()
  const memberships = new FakeMembershipRepository({ users })
  const events = new FakeEventRepository({ memberships })
  const preparation = new FakePreparationRepository().withEvents(WEDDING, GALA)

  const harness = buildHarness({
    routes: (app, harnessDeps) => {
      const deps: HttpDeps = { ...harnessDeps, events, memberships, users }
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/gala-owner', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))

      const common = { events, memberships, preparation, clock: deps.clock }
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
            setPreparationDismissed: makeSetPreparationDismissed(common),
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
  return { app: harness.app, preparation }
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
        { key: 'appearance', state: 'todo', doneAt: null, optional: false },
        { key: 'moderation', state: 'todo', doneAt: null, optional: false },
        { key: 'print', state: 'todo', doneAt: null, optional: false },
        { key: 'wall', state: 'todo', doneAt: null, optional: false },
        { key: 'moderator', state: 'done', doneAt: null, optional: true },
      ],
      doneCount: 0,
      requiredCount: 4,
      allDone: false,
      dismissed: false,
      collapsed: false,
    })
  })

  it('shows a date as ISO text once the fact happened', async () => {
    await world.preparation.acknowledge(WEDDING, 'print', AT)
    const agent = await signedIn(world, 'owner')
    const response = await agent.get(BASE)
    expect(response.body.items[2]).toEqual({
      key: 'print',
      state: 'done',
      doneAt: AT.toISOString(),
      optional: false,
    })
  })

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
