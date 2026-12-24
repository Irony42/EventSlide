import type { Express } from 'express'
import type { Agent } from 'supertest'
import { describe, expect, it } from 'vitest'
import { aUser } from '../../../application/testing/builders'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import {
  CLIENT,
  HOST,
  NOW,
  OTHER_HOST,
  WEDDING,
  aCandidate,
  aStoredFeedback,
  feedbackScene,
  recordingNotice,
} from '../../../application/testing/feedbackScene'
import { makeFeedbackErasure } from '../../../application/usecases/feedback/feedbackErasure'
import {
  makeDecideFeedbackAsk,
  makeDeleteMyFeedback,
  makeGetMyFeedback,
  makeSubmitFeedback,
  makeWithdrawFeedbackPublication,
} from '../../../application/usecases/feedback/myFeedback'
import { asUserId } from '../../../domain/shared/ids'
import type { FeedbackSubmission } from '../presenters/dto'
import { buildHarness, signInAs } from '../testing/middlewareHarness'
import { notWiredUseCases } from '../testing/serverHarness'
import request from '../testing/request'
import type { HttpDeps } from '../types'
import { feedbackRoutes } from './feedbackRoutes'

/**
 * The hosts' feedback of the signed-in account (spec 43), `/api/me/feedback`, through a real Express app with the real use
 * cases over fakes: what the wire accepts, what it answers, that another account's evening or a moderator who owns nothing
 * is never reachable, and that a box with `HOST_FEEDBACK=off` asks nothing and takes no new feedback, but still lets an author see,
 * take back and delete theirs.
 */

const URL = '/api/me/feedback'
const MODERATOR = asUserId('user-moderator')

const SUBMISSION: FeedbackSubmission = {
  eventSlug: 'camille-et-sacha',
  rating: 5,
  text: 'Une belle soirée',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding',
  locale: 'fr',
}

const buildWorld = (options: { enabled?: boolean } = {}) => {
  const { feedback, clock, ids } = feedbackScene()
  const told = recordingNotice()
  const enabled = options.enabled ?? true
  const users = new FakeUserRepository()
  const harness = buildHarness({
    users,
    routes: (app, harnessDeps) => {
      const deps: HttpDeps = {
        ...harnessDeps,
        config: { ...harnessDeps.config, hostFeedback: enabled },
      }
      app.post('/sign-in/host', signInAs({ userId: HOST, email: 'hote@example.test' }))
      app.post('/sign-in/other', signInAs({ userId: OTHER_HOST, email: 'autre@example.test' }))
      app.post('/sign-in/moderator', signInAs({ userId: MODERATOR, email: 'modo@example.test' }))
      app.use(
        '/api',
        feedbackRoutes({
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
            ...notWiredUseCases(),
            getMyFeedback: makeGetMyFeedback({
              feedback,
              enabled,
              site: enabled ? 'eventslide.fr' : null,
              clock,
            }),
            submitFeedback: makeSubmitFeedback({ feedback, ids, notice: told.notice, clock }),
            decideFeedbackAsk: makeDecideFeedbackAsk({ feedback, clock }),
            withdrawFeedbackPublication: makeWithdrawFeedbackPublication({
              feedback,
              notice: told.notice,
              clock,
            }),
            deleteMyFeedback: makeDeleteMyFeedback({
              feedback,
              erasure: makeFeedbackErasure({ feedback, notice: told.notice, clock }),
              clock,
            }),
          },
        }),
      )
    },
  })
  users.seed(
    aUser({ id: HOST, email: 'hote@example.test' }),
    aUser({ id: OTHER_HOST, email: 'autre@example.test' }),
    aUser({ id: MODERATOR, email: 'modo@example.test' }),
  )
  return { app: harness.app as Express, feedback, told }
}

const signedIn = async (
  world: { app: Express },
  who: 'host' | 'other' | 'moderator' = 'host',
): Promise<Agent> => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

describe('GET /api/me/feedback', () => {
  it('names the evening the owner is asked about, and no feedback yet, no-store', async () => {
    const response = await (await signedIn(buildWorld())).get(URL)

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      enabled: true,
      site: 'eventslide.fr',
      ask: {
        eventSlug: 'camille-et-sacha',
        eventName: 'Camille et Sacha',
        photoCount: 12,
        startsAt: '2026-12-01T17:00:00.000Z',
        timeZone: 'Europe/Paris',
      },
      feedback: null,
    })
  })

  it('asks another account nothing about this evening, and neither a moderator who owns nothing', async () => {
    const world = buildWorld()

    for (const who of ['other', 'moderator'] as const) {
      const response = await (await signedIn(world, who)).get(URL)
      expect(response.body).toMatchObject({ enabled: true, ask: null, feedback: null })
    }
  })

  it('answers enabled: false with nothing else when HOST_FEEDBACK is off', async () => {
    const response = await (await signedIn(buildWorld({ enabled: false }))).get(URL)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ enabled: false, site: null, ask: null, feedback: null })
  })

  it('is 401 without a session', async () => {
    expect((await request(buildWorld().app).get(URL)).status).toBe(401)
  })
})

describe('POST /api/me/feedback', () => {
  it('stores the feedback, answers 201 with what the author reads back, and tells the operator once', async () => {
    const world = buildWorld()
    const agent = await signedIn(world)

    const response = await agent.post(URL).send(SUBMISSION)

    expect(response.status).toBe(201)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      rating: 5,
      text: 'Une belle soirée',
      publish: true,
      signatureName: 'Camille',
      occasion: 'wedding',
      createdAt: NOW.toISOString(),
    })
    expect(world.told.received).toHaveLength(1)
    const state = (await agent.get(URL)).body
    expect(state.feedback).toMatchObject({ rating: 5 })
    expect(state.ask).toBeNull()
  })

  it('answers 409 feedback.alreadyGiven for a second one', async () => {
    const agent = await signedIn(buildWorld())
    await agent.post(URL).send(SUBMISSION).expect(201)

    const again = await agent.post(URL).send(SUBMISSION)

    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('feedback.alreadyGiven')
  })

  it("answers 404 feedback.notAsked for another account's evening, and writes nothing", async () => {
    const world = buildWorld()

    for (const who of ['other', 'moderator'] as const) {
      const response = await (await signedIn(world, who)).post(URL).send(SUBMISSION)
      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('feedback.notAsked')
    }
    expect(world.feedback.all()).toEqual([])
  })

  it('answers 404 feedback.notAsked for an evening that does not exist', async () => {
    const response = await (
      await signedIn(buildWorld())
    )
      .post(URL)
      .send({ ...SUBMISSION, eventSlug: 'nope' })

    expect(response.body.error.code).toBe('feedback.notAsked')
  })

  it.each([
    ['a rating of 6', { rating: 6 }, 'feedback.ratingInvalid'],
    ['a text over 2000 characters', { text: 'a'.repeat(2001) }, 'feedback.textTooLong'],
    ['a publication without text', { text: ' ', publish: true }, 'feedback.textRequired'],
    ['a locale nobody speaks', { locale: 'xx' }, 'feedback.localeInvalid'],
    ['a publish that is not a boolean', { publish: 'yes' }, 'feedback.publishInvalid'],
    ['an occasion outside the list', { occasion: 'funeral' }, 'feedback.occasionInvalid'],
  ])('answers 400 for %s', async (_label, patch, code) => {
    const world = buildWorld()

    const response = await (await signedIn(world)).post(URL).send({ ...SUBMISSION, ...patch })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe(code)
    expect(world.feedback.all()).toEqual([])
  })

  it('refuses a stray key, such as an account id, with request.invalid', async () => {
    const response = await (
      await signedIn(buildWorld())
    )
      .post(URL)
      .send({ ...SUBMISSION, userId: OTHER_HOST })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 404 feature.unavailable when HOST_FEEDBACK is off', async () => {
    const response = await (
      await signedIn(buildWorld({ enabled: false }))
    )
      .post(URL)
      .send(SUBMISSION)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('feature.unavailable')
  })

  it('is 401 without a session', async () => {
    expect((await request(buildWorld().app).post(URL).send(SUBMISSION)).status).toBe(401)
  })
})

describe('PUT /api/me/feedback/ask', () => {
  it.each(['later', 'never'] as const)('records "%s" and answers 204', async (choice) => {
    const world = buildWorld()

    const response = await (
      await signedIn(world)
    )
      .put(`${URL}/ask`)
      .send({ eventSlug: 'camille-et-sacha', choice })

    expect(response.status).toBe(204)
    expect(await world.feedback.decisionOf(HOST)).toMatchObject({ choice, eventId: WEDDING })
  })

  it('never records an answer for an evening that is not the one asked about', async () => {
    const world = buildWorld()

    const response = await (
      await signedIn(world, 'other')
    )
      .put(`${URL}/ask`)
      .send({ eventSlug: 'camille-et-sacha', choice: 'never' })

    expect(response.status).toBe(404)
    expect(await world.feedback.decisionOf(OTHER_HOST)).toBeNull()
  })

  it('refuses another choice and a stray key', async () => {
    const agent = await signedIn(buildWorld())

    const wrongChoice = await agent
      .put(`${URL}/ask`)
      .send({ eventSlug: 'camille-et-sacha', choice: 'maybe' })
    const stray = await agent
      .put(`${URL}/ask`)
      .send({ eventSlug: 'camille-et-sacha', choice: 'later', userId: OTHER_HOST })

    expect([wrongChoice.status, stray.status]).toEqual([400, 400])
  })

  it('answers 404 when HOST_FEEDBACK is off', async () => {
    const response = await (
      await signedIn(buildWorld({ enabled: false }))
    )
      .put(`${URL}/ask`)
      .send({ eventSlug: 'camille-et-sacha', choice: 'later' })

    expect(response.status).toBe(404)
  })
})

describe('PATCH /api/me/feedback', () => {
  it('takes the publication back, keeps the feedback for its author, and tells the operator when it was published', async () => {
    const world = buildWorld()
    const agent = await signedIn(world)
    await world.feedback.insert(aStoredFeedback({ status: 'published' }))

    const response = await agent.patch(URL).send({ publish: false })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ publish: false, text: 'Une belle soirée' })
    expect(world.told.withdrawn).toEqual(['host-feedback-1'])
  })

  it('answers 404 feedback.notFound without a feedback, and refuses publish: true', async () => {
    const agent = await signedIn(buildWorld())

    const none = await agent.patch(URL).send({ publish: false })
    const wrong = await agent.patch(URL).send({ publish: true })

    expect(none.body.error.code).toBe('feedback.notFound')
    expect(wrong.status).toBe(400)
  })

  it('never reaches the feedback of another account', async () => {
    const world = buildWorld()
    await world.feedback.insert(aStoredFeedback({ userId: OTHER_HOST, status: 'published' }))

    const response = await (await signedIn(world)).patch(URL).send({ publish: false })

    expect(response.status).toBe(404)
    expect(world.feedback.all()[0]?.publish).toBe(true)
  })
})

describe('DELETE /api/me/feedback', () => {
  it('erases a feedback kept private and answers 204', async () => {
    const world = buildWorld()
    await world.feedback.insert(
      aStoredFeedback({ status: 'new', publish: false, signatureName: null, occasion: null }),
    )

    const response = await (await signedIn(world)).delete(URL)

    expect(response.status).toBe(204)
    expect(world.feedback.all()).toEqual([])
  })

  it('leaves a trace with no author and no text for a published one, and tells the operator', async () => {
    const world = buildWorld()
    await world.feedback.insert(aStoredFeedback({ status: 'published' }))

    await (await signedIn(world)).delete(URL).expect(204)

    expect(world.feedback.all()).toEqual([
      expect.objectContaining({ userId: null, text: '', status: 'withdrawn' }),
    ])
    expect(world.told.withdrawn).toEqual(['host-feedback-1'])
  })

  it('answers 404 without a feedback, and leaves the feedback of another account alone', async () => {
    const world = buildWorld()
    await world.feedback.insert(aStoredFeedback({ userId: OTHER_HOST }))

    const response = await (await signedIn(world)).delete(URL)

    expect(response.status).toBe(404)
    expect(world.feedback.all()).toHaveLength(1)
    expect(CLIENT).toBeDefined()
    expect(aCandidate().userId).toBe(HOST)
  })

  it('still lets the author take their feedback back and delete it when HOST_FEEDBACK is off', async () => {
    const world = buildWorld({ enabled: false })
    await world.feedback.insert(aStoredFeedback({ status: 'published' }))
    const agent = await signedIn(world)

    expect((await agent.get(URL)).body.feedback).toMatchObject({ publish: true })
    expect((await agent.patch(URL).send({ publish: false })).status).toBe(200)
    expect((await agent.delete(URL)).status).toBe(204)
    expect(world.feedback.all()).toEqual([expect.objectContaining({ userId: null, text: '' })])
  })
})

describe('every route of /api/me/feedback', () => {
  it.each([
    ['get', URL, undefined],
    ['post', URL, SUBMISSION],
    ['put', `${URL}/ask`, { eventSlug: 'camille-et-sacha', choice: 'later' }],
    ['patch', URL, { publish: false }],
    ['delete', URL, undefined],
  ] as const)('answers 401 to a visitor: %s %s', async (method, path, body) => {
    const world = buildWorld()

    const response = await request(world.app)[method](path).send(body)

    expect(response.status).toBe(401)
    expect(world.feedback.all()).toEqual([])
  })
})
