import { describe, expect, it } from 'vitest'
import {
  DAY,
  HOST,
  NOW,
  OTHER_HOST,
  aCandidate,
  aStoredFeedback,
  feedbackScene,
  recordingNotice,
} from '../../testing/feedbackScene'
import { asEventId } from '../../../domain/shared/ids'
import { makeFeedbackErasure } from './feedbackErasure'
import {
  makeDecideFeedbackAsk,
  makeDeleteMyFeedback,
  makeGetMyFeedback,
  makeSubmitFeedback,
  makeWithdrawFeedbackPublication,
} from './myFeedback'

/**
 * What a host does with the opinion the box asks of them (spec 43), through the use cases: when the card shows, what
 * giving a feedback checks and stores, what "later" and "never" do, and how a feedback is taken back or deleted.
 */

const SUBMISSION = {
  userId: HOST,
  eventSlug: 'camille-et-sacha',
  rating: 5,
  text: 'Une belle soirée',
  publish: true,
  signatureName: ' Camille ',
  occasion: 'wedding',
  locale: 'fr',
}

const world = (candidates = [aCandidate()]) => {
  const scene = feedbackScene(candidates)
  const told = recordingNotice()
  const { feedback, clock, ids } = scene
  return {
    ...scene,
    told,
    get: makeGetMyFeedback({ feedback, enabled: true, site: 'eventslide.fr', clock }),
    submit: makeSubmitFeedback({ feedback, ids, notice: told.notice, clock }),
    decide: makeDecideFeedbackAsk({ feedback, clock }),
    withdraw: makeWithdrawFeedbackPublication({ feedback, notice: told.notice, clock }),
    remove: makeDeleteMyFeedback({
      feedback,
      erasure: makeFeedbackErasure({ feedback, notice: told.notice, clock }),
      clock,
    }),
  }
}

describe('getMyFeedback', () => {
  it('says nothing is enabled, and asks no question, when HOST_FEEDBACK is off', async () => {
    const { feedback, clock } = feedbackScene()
    const get = makeGetMyFeedback({ feedback, enabled: false, site: null, clock })

    expect(await get({ userId: HOST })).toEqual({
      enabled: false,
      site: null,
      ask: null,
      feedback: null,
    })
  })

  it('offers the finished evening of a client the account owns, with the site named in the consent box', async () => {
    const { get } = world()

    expect(await get({ userId: HOST })).toEqual({
      enabled: true,
      site: 'eventslide.fr',
      ask: {
        eventSlug: 'camille-et-sacha',
        eventName: 'Camille et Sacha',
        photoCount: 12,
        startsAt: new Date('2026-12-01T17:00:00.000Z'),
        timeZone: 'Europe/Paris',
      },
      feedback: null,
    })
  })

  it('offers nothing to an account that owns no evening', async () => {
    const { get } = world()

    expect((await get({ userId: OTHER_HOST })).ask).toBeNull()
  })

  it('offers nothing for an evening that is not finished, has under 10 photographs, or finished over 60 days ago', async () => {
    const quiet = aCandidate({
      status: 'live',
      closedAt: null,
      lastPhotoAt: new Date(NOW.getTime() - 3_600_000),
    })
    const few = aCandidate({ guestPhotoCount: 9 })
    const old = aCandidate({ closedAt: new Date(NOW.getTime() - 61 * DAY) })

    for (const candidate of [quiet, few, old]) {
      const { get } = world([candidate])
      expect((await get({ userId: HOST })).ask).toBeNull()
    }
  })

  it('offers the most recent of several finished evenings', async () => {
    const older = aCandidate({
      eventId: asEventId('evt-old'),
      eventSlug: 'old',
      closedAt: new Date(NOW.getTime() - 9 * DAY),
    })
    const { get } = world([older, aCandidate()])

    expect((await get({ userId: HOST })).ask?.eventSlug).toBe('camille-et-sacha')
  })

  it('shows the feedback already given, and no card any more', async () => {
    const { get, feedback } = world()
    await feedback.insert(aStoredFeedback())

    const state = await get({ userId: HOST })

    expect(state.ask).toBeNull()
    expect(state.feedback?.rating).toBe(5)
  })
})

describe('submitFeedback', () => {
  it('stores the feedback of the evening asked about, trimmed, for the owner, and tells the operator', async () => {
    const { submit, feedback, told } = world()

    const result = await submit(SUBMISSION)

    expect(result.ok && result.value).toMatchObject({
      id: 'host-feedback-1',
      userId: HOST,
      clientId: 'client-1',
      eventId: 'evt-wedding',
      eventPhotoCount: 12,
      rating: 5,
      publish: true,
      signatureName: 'Camille',
      occasion: 'wedding',
      status: 'new',
      consentVersion: 1,
      consentedAt: NOW,
    })
    expect(await feedback.findByUser(HOST)).not.toBeNull()
    expect(told.received.map((row) => row.id)).toEqual(['host-feedback-1'])
  })

  it('refuses a second feedback with feedback.alreadyGiven, whatever the evening', async () => {
    const { submit, feedback, told } = world()
    await feedback.insert(aStoredFeedback())

    const result = await submit(SUBMISSION)

    expect(!result.ok && result.error.code).toBe('feedback.alreadyGiven')
    expect(told.received).toEqual([])
  })

  it('refuses a race lost in the repository with feedback.alreadyGiven too', async () => {
    const { feedback, clock, ids, told } = world()
    const racing = {
      ...feedback,
      listCandidates: feedback.listCandidates.bind(feedback),
      decisionOf: feedback.decisionOf.bind(feedback),
      findByUser: async () => null,
      insert: async () => false,
    }
    const submit = makeSubmitFeedback({ feedback: racing, ids, notice: told.notice, clock })

    const result = await submit(SUBMISSION)

    expect(!result.ok && result.error.code).toBe('feedback.alreadyGiven')
    expect(told.received).toEqual([])
  })

  it('answers feedback.notAsked for an evening that is not the one asked about, or when nothing is', async () => {
    const { submit } = world()
    const elsewhere = await submit({ ...SUBMISSION, eventSlug: 'another-party' })
    const nobody = await submit({ ...SUBMISSION, userId: OTHER_HOST })

    expect(!elsewhere.ok && elsewhere.error.code).toBe('feedback.notAsked')
    expect(!nobody.ok && nobody.error.code).toBe('feedback.notAsked')
  })

  it('answers feedback.notAsked to an account that said never', async () => {
    const { submit, decide } = world()
    await decide({ userId: HOST, eventSlug: 'camille-et-sacha', choice: 'never' })

    const result = await submit(SUBMISSION)

    expect(!result.ok && result.error.code).toBe('feedback.notAsked')
  })

  it('refuses what the domain refuses, and stores nothing', async () => {
    const { submit, feedback, told } = world()

    const result = await submit({ ...SUBMISSION, text: '   ' })

    expect(!result.ok && result.error.code).toBe('feedback.textRequired')
    expect(await feedback.findByUser(HOST)).toBeNull()
    expect(told.received).toEqual([])
  })
})

describe('decideFeedbackAsk', () => {
  it('takes "later" for the evening asked about, and the card is gone', async () => {
    const { decide, get } = world()

    const result = await decide({ userId: HOST, eventSlug: 'camille-et-sacha', choice: 'later' })

    expect(result).toEqual({ ok: true, value: undefined })
    expect((await get({ userId: HOST })).ask).toBeNull()
  })

  it('brings the card back for an evening that finishes after "later", and never after "never"', async () => {
    const { decide, get, feedback, clock } = world()
    await decide({ userId: HOST, eventSlug: 'camille-et-sacha', choice: 'later' })
    clock.advance(DAY)
    feedback.addCandidate(
      aCandidate({
        eventId: asEventId('evt-next'),
        eventSlug: 'next',
        status: 'closed',
        closedAt: new Date(clock.now().getTime() - 1000),
      }),
    )

    expect((await get({ userId: HOST })).ask?.eventSlug).toBe('next')

    await decide({ userId: HOST, eventSlug: 'next', choice: 'never' })
    expect((await get({ userId: HOST })).ask).toBeNull()
  })

  it('refuses a decision about another evening, or by an account asked nothing', async () => {
    const { decide } = world()

    const elsewhere = await decide({ userId: HOST, eventSlug: 'x', choice: 'never' })
    const nobody = await decide({
      userId: OTHER_HOST,
      eventSlug: 'camille-et-sacha',
      choice: 'never',
    })

    expect(!elsewhere.ok && elsewhere.error.code).toBe('feedback.notAsked')
    expect(!nobody.ok && nobody.error.code).toBe('feedback.notAsked')
  })
})

describe('withdrawFeedbackPublication', () => {
  it('keeps the feedback of its author and stops its publication, quietly when it was set aside', async () => {
    const { withdraw, feedback, told } = world()
    await feedback.insert(aStoredFeedback({ status: 'set_aside' }))

    const result = await withdraw({ userId: HOST })

    expect(result.ok && result.value).toMatchObject({
      publish: false,
      signatureName: null,
      text: 'Une belle soirée',
      status: 'set_aside',
    })
    expect(told.withdrawn).toEqual([])
    expect((await feedback.findByUser(HOST))?.publish).toBe(false)
  })

  it('turns a published feedback into a trace for the operator, and tells them', async () => {
    const { withdraw, feedback, told } = world()
    await feedback.insert(aStoredFeedback({ status: 'published' }))

    await withdraw({ userId: HOST })

    expect((await feedback.findByUser(HOST))?.status).toBe('withdrawn')
    expect(told.withdrawn).toEqual(['host-feedback-1'])
  })

  it('does not write for a feedback that was not to be published', async () => {
    const { withdraw, feedback, told } = world()
    await feedback.insert(aStoredFeedback({ publish: false, signatureName: null, occasion: null }))

    const result = await withdraw({ userId: HOST })

    expect(result.ok).toBe(true)
    expect(told.withdrawn).toEqual([])
  })

  it('answers feedback.notFound without a feedback', async () => {
    const { withdraw } = world()

    const result = await withdraw({ userId: HOST })

    expect(!result.ok && result.error.code).toBe('feedback.notFound')
  })
})

describe('deleteMyFeedback', () => {
  it('deletes a feedback kept private, without a word to the operator', async () => {
    const { remove, feedback, told } = world()
    await feedback.insert(aStoredFeedback({ publish: false, signatureName: null, occasion: null }))

    expect(await remove({ userId: HOST })).toEqual({ ok: true, value: undefined })

    expect(feedback.all()).toEqual([])
    expect(told.withdrawn).toEqual([])
  })

  it('leaves a trace with no text of a published one, and tells the operator', async () => {
    const { remove, feedback, told } = world()
    await feedback.insert(aStoredFeedback({ status: 'published' }))

    await remove({ userId: HOST })

    expect(feedback.all()).toEqual([
      expect.objectContaining({ userId: null, text: '', signatureName: null, status: 'withdrawn' }),
    ])
    expect(told.withdrawn).toEqual(['host-feedback-1'])
    expect(await feedback.findByUser(HOST)).toBeNull()
  })

  it('does not ask again once the author deleted their feedback', async () => {
    const { remove, get, feedback } = world()
    expect((await get({ userId: HOST })).ask).not.toBeNull()
    await feedback.insert(aStoredFeedback())

    await remove({ userId: HOST })

    expect(await feedback.decisionOf(HOST)).toMatchObject({ choice: 'never' })
    expect((await get({ userId: HOST })).ask).toBeNull()
  })

  it('answers feedback.notFound without a feedback', async () => {
    const { remove } = world()

    const result = await remove({ userId: HOST })

    expect(!result.ok && result.error.code).toBe('feedback.notFound')
  })
})
