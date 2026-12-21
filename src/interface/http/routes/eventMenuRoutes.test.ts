import type { Express } from 'express'
import request from '../testing/request'
import type { Agent } from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeGetEventMenu, makeSaveEventMenu } from '../../../application/usecases/events/eventMenu'
import { AT, anEvent, aUser } from '../../../application/testing/builders'
import { FakeAuditLog } from '../../../application/testing/fakeAuditLog'
import { FakeEventMenuRepository } from '../../../application/testing/fakeEventMenuRepository'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { buildHarness, signInAs } from '../testing/middlewareHarness'
import type { HttpDeps } from '../types'
import { eventMenuRoutes } from './eventMenuRoutes'

/**
 * The host's menu routes (spec 52), driven through a real Express app. The menu is the owner's and a
 * co-organiser's (`manageEvent`): a moderator is 403, the owner of another event 404.
 */

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const ARCHIVED = asEventId('evt-archived')

const OWNER = '11111111-1111-4111-8111-111111111111'
const MODERATOR = '22222222-2222-4222-8222-222222222222'
const GALA_OWNER = '33333333-3333-4333-8333-333333333333'
const COHOST = '44444444-4444-4444-8444-444444444444'

const BASE = '/api/events/camille-et-sacha/menu'

const MENU = {
  courses: [
    { label: 'Entrée', dishes: ['Velouté de potiron'] },
    { label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] },
  ],
  showOnInvite: true,
}

interface World {
  readonly app: Express
  readonly menus: FakeEventMenuRepository
  readonly audit: FakeAuditLog
}

const buildWorld = (): World => {
  const users = new FakeUserRepository()
  const photos = new FakePhotoRepository()
  const memberships = new FakeMembershipRepository({ users })
  const events = new FakeEventRepository({ memberships, photos })
  const menus = new FakeEventMenuRepository(events)
  const audit = new FakeAuditLog().withAccounts(
    asUserId(OWNER),
    asUserId(MODERATOR),
    asUserId(GALA_OWNER),
    asUserId(COHOST),
  )

  const harness = buildHarness({
    routes: (app, harnessDeps) => {
      const deps: HttpDeps = { ...harnessDeps, events, memberships, users }
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/cohost', signInAs({ userId: COHOST, email: 'coorga@example.test' }))
      app.post('/sign-in/gala-owner', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))

      app.use(
        '/api',
        eventMenuRoutes({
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
            getEventMenu: makeGetEventMenu({ events, memberships, menus }),
            saveEventMenu: makeSaveEventMenu({
              events,
              memberships,
              menus,
              audit,
              clock: deps.clock,
            }),
          },
        }),
      )
    },
  })

  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'moderateur@example.test' }),
    aUser({ id: GALA_OWNER, email: 'gala@example.test' }),
    aUser({ id: COHOST, email: 'coorga@example.test' }),
  )
  events.seed(
    anEvent({ id: WEDDING, ownerId: OWNER, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
    anEvent({ id: GALA, ownerId: GALA_OWNER, slug: 'gala-annuel', joinCode: 'Z3N9PT' }),
    anEvent({
      id: ARCHIVED,
      ownerId: OWNER,
      slug: 'archive',
      joinCode: 'D6P7RS',
      status: 'archived',
    }),
  )
  memberships.seed(
    { eventId: WEDDING, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: WEDDING, userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: WEDDING, userId: asUserId(COHOST), role: 'cohost', grantedAt: AT },
    { eventId: GALA, userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
    { eventId: ARCHIVED, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
  )

  return { app: harness.app, menus, audit }
}

type Who = 'owner' | 'moderator' | 'cohost' | 'gala-owner'

const signedIn = async (world: World, who: Who): Promise<Agent> => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

describe('GET /api/events/:eventSlug/menu', () => {
  let world: World

  beforeEach(() => {
    world = buildWorld()
  })

  it('answers the empty, shown menu when none was written, and creates nothing', async () => {
    const response = await (await signedIn(world, 'owner')).get(BASE)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ menu: { courses: [], showOnInvite: true } })
    expect(await world.menus.find(WEDDING)).toBeNull()
  })

  it('answers the saved menu, to a co-organiser too', async () => {
    await (await signedIn(world, 'owner')).put(BASE).send(MENU).expect(200)

    const response = await (await signedIn(world, 'cohost')).get(BASE)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ menu: MENU })
  })

  it('answers 401 without a session', async () => {
    const response = await request(world.app).get(BASE)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404, never 403, for the owner of another event', async () => {
    const response = await (await signedIn(world, 'gala-owner')).get(BASE)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('refuses a moderator with 403: the menu is the host’s', async () => {
    const response = await (await signedIn(world, 'moderator')).get(BASE)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('auth.forbidden')
  })
})

describe('PUT /api/events/:eventSlug/menu', () => {
  let world: World

  beforeEach(() => {
    world = buildWorld()
  })

  it('saves the whole menu and answers it, cleaned', async () => {
    const response = await (await signedIn(world, 'owner')).put(BASE).send({
      courses: [
        { label: ' Plat ', dishes: [' Bœuf ', ''] },
        { label: '', dishes: [] },
      ],
    })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      menu: { courses: [{ label: 'Plat', dishes: ['Bœuf'] }], showOnInvite: true },
    })
    expect((await world.menus.find(WEDDING))?.courses).toEqual([
      { label: 'Plat', dishes: ['Bœuf'] },
    ])
  })

  it('shows the menu again when the switch is left out: the body is the whole menu', async () => {
    const agent = await signedIn(world, 'owner')
    await agent
      .put(BASE)
      .send({ ...MENU, showOnInvite: false })
      .expect(200)

    const response = await agent.put(BASE).send({ courses: MENU.courses })

    expect(response.body.menu.showOnInvite).toBe(true)
  })

  it('takes a menu with no course as no menu', async () => {
    const agent = await signedIn(world, 'owner')
    await agent.put(BASE).send(MENU).expect(200)

    await agent.put(BASE).send({ courses: [] }).expect(200)

    expect(await world.menus.find(WEDDING)).toBeNull()
  })

  it('answers a domain code for a field out of bounds, and writes nothing', async () => {
    const response = await (
      await signedIn(world, 'owner')
    )
      .put(BASE)
      .send({ courses: [{ label: 'x'.repeat(31), dishes: ['a'] }] })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('eventMenu.courseLabelInvalid')
    expect(await world.menus.find(WEDDING)).toBeNull()
  })

  it.each([
    ['an unknown key', { courses: [], extra: 1 }],
    ['no courses key', { showOnInvite: true }],
    ['courses that are not a list', { courses: 'x' }],
    ['more than twenty rows', { courses: Array.from({ length: 21 }, () => ({})) }],
    ['a switch that is not a boolean', { courses: [], showOnInvite: 'yes' }],
  ])('refuses %s with request.invalid', async (_name, body) => {
    const response = await (await signedIn(world, 'owner')).put(BASE).send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('refuses a course that is not an object with eventMenu.invalid', async () => {
    const response = await (await signedIn(world, 'owner')).put(BASE).send({ courses: ['Entrée'] })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('eventMenu.invalid')
  })

  it('refuses a moderator with 403, and the owner of another event with 404, writing nothing', async () => {
    expect((await (await signedIn(world, 'moderator')).put(BASE).send(MENU)).status).toBe(403)
    expect((await (await signedIn(world, 'gala-owner')).put(BASE).send(MENU)).status).toBe(404)
    expect(await world.menus.find(WEDDING)).toBeNull()
    expect(await world.menus.find(GALA)).toBeNull()
  })

  it('refuses an archived event with 409 event.immutable', async () => {
    const response = await (
      await signedIn(world, 'owner')
    )
      .put('/api/events/archive/menu')
      .send(MENU)

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('event.immutable')
  })

  it('answers 401 without a session', async () => {
    expect((await request(world.app).put(BASE).send(MENU)).status).toBe(401)
  })

  it('leaves one audit line per real change, with no word of the menu', async () => {
    const agent = await signedIn(world, 'owner')
    await agent.put(BASE).send(MENU)
    await agent.put(BASE).send(MENU)

    const lines = (await world.audit.list({ limit: 10 })).items
    expect(lines.map((line) => line.action)).toEqual(['event.menuSaved'])
    expect(JSON.stringify(lines)).not.toContain('Bœuf')
  })
})
