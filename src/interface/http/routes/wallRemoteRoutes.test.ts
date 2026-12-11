import type { Express } from 'express'
import request from '../testing/request'
import type { Agent } from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { AT, aPhoto, anEvent, aUser } from '../../../application/testing/builders'
import type { FakeClock } from '../../../application/testing/fakeClock'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { FakeWallScreens } from '../../../application/testing/fakeWallScreens'
import { FakeWallRemoteRepository } from '../../../application/testing/fakeWallRemoteRepository'
import { makeWallRemoteCommands } from '../../../application/usecases/wallRemote/changeWallRemote'
import { makeGetWallRemote } from '../../../application/usecases/wallRemote/getWallRemote'
import { DEFAULT_EVENT_THEME } from '../../../domain/events/eventTheme'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { buildHarness, signInAs } from '../testing/middlewareHarness'
import type { HttpDeps } from '../types'
import { wallRemoteRoutes } from './wallRemoteRoutes'

/**
 * The wall remote control routes (spec 40), through a real Express app: the moderator's role, the
 * idempotent PUTs, the state's wire shape, the events that are not `live`.
 */

const LIVE = asEventId('evt-live')
const GALA = asEventId('evt-gala')
const DRAFT = asEventId('evt-draft')
const NOCES = asEventId('evt-noces')
const MUTED = asEventId('evt-muted')
const OWNER = '11111111-1111-4111-8111-111111111111'
const MODERATOR = '22222222-2222-4222-8222-222222222222'
const GALA_OWNER = '33333333-3333-4333-8333-333333333333'
const P1 = '00000000-0000-4000-8000-000000000001'
const P_PENDING = '00000000-0000-4000-8000-000000000002'
const SECOND = 1000
const iso = (seconds: number): string => new Date(AT.getTime() + seconds * SECOND).toISOString()
const BASE = '/api/events/live/wall-remote'

interface World {
  readonly app: Express
  readonly clock: FakeClock
  readonly wallRemote: FakeWallRemoteRepository
  readonly screens: FakeWallScreens
  readonly published: () => readonly string[]
}

const buildWorld = (): World => {
  const users = new FakeUserRepository()
  const photos = new FakePhotoRepository()
  const memberships = new FakeMembershipRepository({ users })
  const events = new FakeEventRepository({ memberships, photos })
  const wallRemote = new FakeWallRemoteRepository()
  const screens = new FakeWallScreens()
  const types: string[] = []

  const harness = buildHarness({
    routes: (app, harnessDeps) => {
      const deps: HttpDeps = { ...harnessDeps, events, memberships, users }
      deps.bus.subscribeAll((event) => types.push(event.type))
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post('/sign-in/moderator', signInAs({ userId: MODERATOR, email: 'mod@example.test' }))
      app.post('/sign-in/gala-owner', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))

      const shared = {
        events,
        photos,
        memberships,
        wallRemote,
        screens,
        bus: deps.bus,
        clock: deps.clock,
      }
      const commands = makeWallRemoteCommands(shared)
      app.use(
        '/api',
        wallRemoteRoutes({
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
          usecases: { getWallRemote: makeGetWallRemote(shared), ...commands },
        }),
      )
    },
  })

  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'mod@example.test' }),
    aUser({ id: GALA_OWNER, email: 'gala@example.test' }),
  )
  events.seed(
    anEvent({ id: LIVE, ownerId: OWNER, slug: 'live', joinCode: 'H7K2QM', status: 'live' }),
    anEvent({ id: GALA, ownerId: GALA_OWNER, slug: 'gala', joinCode: 'Z3N9PT', status: 'live' }),
    anEvent({ id: DRAFT, ownerId: OWNER, slug: 'draft', joinCode: 'B4N9PT', status: 'draft' }),
    anEvent({
      id: NOCES,
      ownerId: OWNER,
      slug: 'noces',
      joinCode: 'C5M8QR',
      settings: { theme: { ...DEFAULT_EVENT_THEME, ambiance: 'noces' } },
    }),
    anEvent({
      id: MUTED,
      ownerId: OWNER,
      slug: 'muted',
      joinCode: 'D6P3RS',
      settings: {
        theme: { ...DEFAULT_EVENT_THEME, ambiance: 'noces' },
        wall: { momentEnabled: false },
      },
    }),
  )
  memberships.seed(
    { eventId: LIVE, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: LIVE, userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: GALA, userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
    { eventId: DRAFT, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: NOCES, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: NOCES, userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: MUTED, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
  )
  photos.seed(
    aPhoto({ id: P1, eventId: 'evt-live', status: 'published' }),
    aPhoto({ id: P_PENDING, eventId: 'evt-live', status: 'pending' }),
  )

  return { app: harness.app, clock: harness.clock, wallRemote, screens, published: () => types }
}

const signedIn = async (
  world: World,
  who: 'owner' | 'moderator' | 'gala-owner',
): Promise<Agent> => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

const idle = {
  paused: false,
  pausedAt: null,
  featured: null,
  qrHiddenUntil: null,
  moment: null,
  momentOffer: null,
  serverNowMs: AT.getTime(),
  screens: 0,
}

describe('the wall remote control routes', () => {
  let world: World

  beforeEach(() => {
    world = buildWorld()
  })

  it('answers the idle state with the server clock before any order', async () => {
    const response = await (await signedIn(world, 'moderator')).get(BASE)

    expect(response.status).toBe(200)
    expect(response.body).toEqual(idle)
  })

  it('carries the count of open walls on the read and on a write', async () => {
    world.screens.set(LIVE, 3)
    const agent = await signedIn(world, 'moderator')

    expect((await agent.get(BASE)).body.screens).toBe(3)
    expect((await agent.put(`${BASE}/pause`)).body.screens).toBe(3)
  })

  it('pauses with PUT, says since when, and resumes with DELETE', async () => {
    const agent = await signedIn(world, 'moderator')

    const paused = await agent.put(`${BASE}/pause`)
    expect(paused.status).toBe(200)
    expect(paused.body).toMatchObject({ paused: true, pausedAt: iso(0) })

    world.clock.advance(3600 * SECOND)
    expect((await agent.get(BASE)).body).toMatchObject({ paused: true, pausedAt: iso(0) })

    const resumed = await agent.delete(`${BASE}/pause`)
    expect(resumed.body).toMatchObject({ paused: false, pausedAt: null })
  })

  it('is idempotent: a second PUT pause keeps the first start and sends no second signal', async () => {
    const agent = await signedIn(world, 'moderator')
    await agent.put(`${BASE}/pause`)
    world.clock.advance(60 * SECOND)

    const again = await agent.put(`${BASE}/pause`)

    expect(again.body.pausedAt).toBe(iso(0))
    expect(world.published().filter((type) => type === 'wall.remoteChanged')).toHaveLength(1)
  })

  it('features a photograph for the seconds asked, and takes it off with DELETE', async () => {
    const agent = await signedIn(world, 'owner')

    const featured = await agent.put(`${BASE}/featured`).send({ photoId: P1, seconds: 30 })
    expect(featured.status).toBe(200)
    expect(featured.body.featured).toEqual({ photoId: P1, until: iso(30) })

    const off = await agent.delete(`${BASE}/featured`)
    expect(off.body.featured).toBeNull()
  })

  it('answers 409 wallRemote.notOnWall for a photograph that is not published', async () => {
    const response = await (
      await signedIn(world, 'moderator')
    )
      .put(`${BASE}/featured`)
      .send({ photoId: P_PENDING, seconds: 30 })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('wallRemote.notOnWall')
  })

  it('answers 400 wallRemote.durationInvalid, naming the allowed durations', async () => {
    const response = await (
      await signedIn(world, 'moderator')
    )
      .put(`${BASE}/featured`)
      .send({ photoId: P1, seconds: 45 })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('wallRemote.durationInvalid')
    expect(JSON.stringify(response.body)).toContain('15,30,60,600')
  })

  it('answers 400 for a body of the wrong shape, an unknown field or a photograph id that is not one', async () => {
    const agent = await signedIn(world, 'moderator')

    for (const body of [
      {},
      { photoId: P1 },
      { photoId: 'x', seconds: 30 },
      { photoId: P1, seconds: 30, a: 1 },
    ]) {
      expect((await agent.put(`${BASE}/featured`).send(body)).status).toBe(400)
    }
  })

  it('hides the QR card for ten minutes with PUT and shows it with DELETE', async () => {
    const agent = await signedIn(world, 'moderator')

    expect((await agent.put(`${BASE}/qr`)).body.qrHiddenUntil).toBe(iso(600))
    expect((await agent.delete(`${BASE}/qr`)).body.qrHiddenUntil).toBeNull()
  })

  describe('the host moment', () => {
    const NOCES_BASE = '/api/events/noces/wall-remote'

    it('offers the button on the read, launches it with PUT and no body, and cuts it with DELETE', async () => {
      const agent = await signedIn(world, 'moderator')
      expect((await agent.get(NOCES_BASE)).body.momentOffer).toEqual({
        kind: 'maries',
        lengthSeconds: 18,
      })

      const launched = await agent.put(`${NOCES_BASE}/moment`)
      expect(launched.status).toBe(200)
      expect(launched.body.moment).toEqual({ kind: 'maries', startedAt: iso(0), until: iso(18) })
      expect(world.published()).toContain('wall.remoteChanged')

      const ended = await agent.delete(`${NOCES_BASE}/moment`)
      expect(ended.body.moment).toBeNull()
    })

    it('answers 409 wallRemote.momentDisabled when the setting is off, and no offer on the read', async () => {
      const agent = await signedIn(world, 'owner')
      const refused = await agent.put('/api/events/muted/wall-remote/moment')
      expect(refused.status).toBe(409)
      expect(refused.body.error.code).toBe('wallRemote.momentDisabled')
      expect((await agent.get('/api/events/muted/wall-remote')).body.momentOffer).toBeNull()
    })

    it('answers 409 wallRemote.noMoment for an ambiance with none', async () => {
      const refused = await (await signedIn(world, 'owner')).put(`${BASE}/moment`)
      expect(refused.status).toBe(409)
      expect(refused.body.error.code).toBe('wallRemote.noMoment')
    })

    it("answers 409 wallRemote.eventNotOpen on a draft, 401 without a session, 404 to another event's owner", async () => {
      const owner = await signedIn(world, 'owner')
      expect((await owner.put('/api/events/draft/wall-remote/moment')).body.error.code).toBe(
        'wallRemote.eventNotOpen',
      )
      expect((await request(world.app).put(`${NOCES_BASE}/moment`)).status).toBe(401)
      expect((await request(world.app).delete(`${NOCES_BASE}/moment`)).status).toBe(401)
      const stranger = await signedIn(world, 'gala-owner')
      expect((await stranger.put(`${NOCES_BASE}/moment`)).status).toBe(404)
      expect((await stranger.delete(`${NOCES_BASE}/moment`)).status).toBe(404)
      expect(world.wallRemote.has(NOCES)).toBe(false)
    })
  })

  it('refuses a draft with 409 wallRemote.eventNotOpen, on the read and on every order', async () => {
    const agent = await signedIn(world, 'owner')
    const draft = '/api/events/draft/wall-remote'

    for (const response of [
      await agent.get(draft),
      await agent.put(`${draft}/pause`),
      await agent.put(`${draft}/qr`),
      await agent.put(`${draft}/featured`).send({ photoId: P1, seconds: 30 }),
    ]) {
      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('wallRemote.eventNotOpen')
    }
  })

  it('answers 401 without a session, for the read and for the orders', async () => {
    for (const response of [
      await request(world.app).get(BASE),
      await request(world.app).put(`${BASE}/pause`),
      await request(world.app).delete(`${BASE}/qr`),
      await request(world.app).put(`${BASE}/featured`).send({ photoId: P1, seconds: 30 }),
    ]) {
      expect(response.status).toBe(401)
    }
  })

  it('answers 404 to the owner of another event, for every route, and changes nothing', async () => {
    const stranger = await signedIn(world, 'gala-owner')

    for (const response of [
      await stranger.get(BASE),
      await stranger.put(`${BASE}/pause`),
      await stranger.delete(`${BASE}/pause`),
      await stranger.put(`${BASE}/qr`),
      await stranger.delete(`${BASE}/qr`),
      await stranger.delete(`${BASE}/featured`),
      await stranger.put(`${BASE}/featured`).send({ photoId: P1, seconds: 30 }),
    ]) {
      expect(response.status).toBe(404)
    }
    expect(world.wallRemote.has(LIVE)).toBe(false)
  })

  it('limits the writes of one account to sixty a minute, with Retry-After', async () => {
    const agent = await signedIn(world, 'moderator')

    for (let i = 0; i < 60; i += 1) {
      expect((await agent.put(`${BASE}/pause`)).status, `request ${i + 1}`).toBe(200)
    }
    const refused = await agent.put(`${BASE}/pause`)

    expect(refused.status).toBe(429)
    expect(refused.body.error.code).toBe('rate.limited')
    expect(refused.headers['retry-after']).toBeDefined()
  })
})
