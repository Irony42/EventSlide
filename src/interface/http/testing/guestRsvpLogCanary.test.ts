import request from './request'
import { FakeEventMenuRepository } from '../../../application/testing/fakeEventMenuRepository'
import { describe, expect, it } from 'vitest'
import { AT, aGuestInvite, anEvent } from '../../../application/testing/builders'
import { FakeClock } from '../../../application/testing/fakeClock'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import { FakeGuestHouseholdRepository } from '../../../application/testing/fakeGuestHouseholdRepository'
import { FakeGuestRsvpRepository } from '../../../application/testing/fakeGuestRsvpRepository'
import { FakeSecretTokens } from '../../../application/testing/fakeSecretTokens'
import { RecordingEventBus } from '../../../application/testing/recordingEventBus'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { makeViewGuestInvite } from '../../../application/usecases/guestInvites/viewGuestInvite'
import {
  makeDeleteOwnRsvp,
  makeGetOwnRsvp,
  makeUpdateOwnRsvp,
} from '../../../application/usecases/guestRsvps/ownRsvp'
import { makeViewHousehold } from '../../../application/usecases/guestRsvps/viewHousehold'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeGuestContactRepository } from '../../../application/testing/fakeGuestContactRepository'
import { FakeGuestMailLedger } from '../../../application/testing/fakeGuestMailLedger'
import { FakeGuestMailThrottle } from '../../../application/testing/fakeGuestMailThrottle'
import { FakeMailBudget } from '../../../application/testing/fakeMailBudget'
import { FakeMailer } from '../../../application/testing/fakeMailer'
import { createGuestMailGate } from '../../../application/usecases/guestMail/guestMailGate'
import { makeGuestMailGateReader } from '../../../application/usecases/guestMail/guestMailGateReader'
import { makeGuestMailReceipts } from '../../../application/usecases/guestMail/guestReceipts'
import { makeStopGuestMails } from '../../../application/usecases/guestMail/stopGuestMails'
import { makeViewOwnMail } from '../../../application/usecases/guestRsvps/viewOwnMail'
import { makeSubmitRsvp } from '../../../application/usecases/guestRsvps/submitRsvp'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { asEventId } from '../../../domain/shared/ids'
import { createPinoLogger } from '../../../infrastructure/logging/pinoLogger'
import { CSRF_HEADER } from '../middleware/csrf'
import { captureAllOutputWhile } from './captureOutput'
import { buildServerHarness } from './serverHarness'
import { csrfTokenFrom } from './signIn'

/**
 * A guest's reply must write nothing of it into any log (spec 30, section 5; docs/SECURITY.md R-13).
 *
 * What a reply holds is a name, a health constraint and a few words, and what opens it is a token:
 * the access log writes a line per request, the error handler logs what it catches, the use cases
 * have a logger. This runs the whole journey (answer, read, change, refuse, delete, and a link that
 * never existed) against a **real** logger and a **real, enabled** access log, and reads every byte
 * the process wrote, on every channel it could have used.
 *
 * Planted values are distinctive enough that finding one anywhere in the output is conclusive: the
 * name, the diet, the word, the token (which travels in a header), and the invitation's own link
 * (the access log already masks its path; this holds that line).
 */

const INSTANCE = { service: 'eventslide', version: 'rsvp-canary', instance: 'rsvp-canary-box' }
const NAME = 'Canary Nom 4d1e7b9a'
const DIET = 'canary-allergie-4d1e7b9a'
const WORD = 'canary-un-mot-4d1e7b9a'
const BOGUS_TOKEN = 'canary-bogus-edit-token-4d1e7b9a'
const LIVE = asEventId('evt-live')
const INVITE = '1111111111111111'
/** A household's personal link (it travels in a header) and its name, both planted. */
const HOUSEHOLD_LINK = '7QX0M4TZ2KD9WB3H'
const HOUSEHOLD_NAME = 'Canary Foyer 4d1e7b9a'
const BOGUS_HOUSEHOLD_LINK = 'canary-bogus-household-4d1e7b9a'

const journey = async (): Promise<{ editToken: string }> => {
  const logger = createPinoLogger({ level: 'trace', pretty: false, bindings: INSTANCE })
  const events = new FakeEventRepository().seed(
    anEvent({ id: LIVE, slug: 'vive', joinCode: 'H7K2QM', status: 'live' }),
  )
  const invites = new FakeGuestInviteRepository()
  invites.seed(
    aGuestInvite({
      eventId: LIVE,
      tokenByte: 1,
      enabled: true,
      title: 'Fête',
      startsAt: '2099-12-13T18:00:00Z',
      timeZone: 'Europe/Paris',
    }),
  )
  await invites.saveRsvpSettings(LIVE, {
    enabled: true,
    deadline: null,
    closedAt: null,
    form: DEFAULT_RSVP_FORM,
  })
  const rsvps = new FakeGuestRsvpRepository()
  const households = new FakeGuestHouseholdRepository().seed(
    aHousehold({ id: 'h-1', eventId: LIVE, token: HOUSEHOLD_LINK, name: HOUSEHOLD_NAME }),
  )
  const own = {
    events,
    invites,
    rsvps,
    households,
    secrets: new FakeSecretTokens(),
    bus: new RecordingEventBus(),
    clock: new FakeClock(AT),
  }
  const subject = buildServerHarness({
    logger,
    config: { accessLog: { enabled: true, level: 'trace', pretty: false, ...INSTANCE } },
    usecases: {
      viewGuestInvite: makeViewGuestInvite({
        menus: new FakeEventMenuRepository(),
        events,
        invites,
        rsvps,
        clock: own.clock,
        gateReader: makeGuestMailGateReader({
          events,
          invites,
          clients: new FakeClientRepository(),
        }),
      }),
      submitRsvp: makeSubmitRsvp({ ...own, ids: new SequentialIdGenerator() }),
      getOwnRsvp: makeGetOwnRsvp(own),
      updateOwnRsvp: makeUpdateOwnRsvp(own),
      deleteOwnRsvp: makeDeleteOwnRsvp(own),
      viewHousehold: makeViewHousehold(own),
    },
  })

  const agent = request.agent(subject.app)
  const csrf = csrfTokenFrom((await agent.get(`/api/i/${INVITE}`)).headers)
  const url = `/api/i/${INVITE}/rsvp`
  const created = await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', adults: 2, kids: 0, diet: DIET, message: WORD })
  const editToken = created.body.editToken as string

  await agent.get(url).set('X-Rsvp-Token', editToken)
  await agent
    .put(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Rsvp-Token', editToken)
    .send({ name: NAME, answer: 'maybe', adults: 1, diet: DIET, message: WORD })
  // Refusals: a reply the form refuses, a token that opens nothing, a stray key, a link that never was.
  await agent.post(url).set(CSRF_HEADER, csrf).send({ name: NAME, answer: DIET, message: WORD })
  await agent.get(url).set('X-Rsvp-Token', BOGUS_TOKEN)
  await agent
    .put(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Rsvp-Token', BOGUS_TOKEN)
    .send({ name: NAME, answer: 'yes', source: WORD })
  await agent
    .post('/api/i/9999999999999999/rsvp')
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', diet: DIET })
  await agent.delete(url).set(CSRF_HEADER, csrf).set('X-Rsvp-Token', editToken)

  // A household's own link: open it, answer, read, change, delete, and a link that opens nothing.
  const household = `/api/i/${INVITE}/household`
  await agent.get(household).set('X-Household-Token', HOUSEHOLD_LINK)
  await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Household-Token', HOUSEHOLD_LINK)
    .send({ name: HOUSEHOLD_NAME, answer: 'yes', adults: 2, kids: 0, diet: DIET, message: WORD })
  await agent.get(url).set('X-Household-Token', HOUSEHOLD_LINK)
  await agent
    .put(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Household-Token', HOUSEHOLD_LINK)
    .send({ name: HOUSEHOLD_NAME, answer: 'maybe', adults: 1, diet: DIET, message: WORD })
  await agent.get(household).set('X-Household-Token', BOGUS_HOUSEHOLD_LINK)
  await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Household-Token', BOGUS_HOUSEHOLD_LINK)
    .send({ name: HOUSEHOLD_NAME, answer: 'yes', diet: DIET })
  await agent.delete(url).set(CSRF_HEADER, csrf).set('X-Household-Token', HOUSEHOLD_LINK)

  return { editToken }
}

describe('the log canary: a guest’s reply', () => {
  it('writes neither the name, the diet, the word, the tokens (a reply’s, a household’s) nor the invitation’s link, on any channel', async () => {
    let planted = { editToken: '' }
    const output = await captureAllOutputWhile(async () => {
      planted = await journey()
    })

    expect(planted.editToken).not.toBe('')
    expect(output.length).toBeGreaterThan(0)
    for (const secret of [
      NAME,
      DIET,
      WORD,
      BOGUS_TOKEN,
      planted.editToken,
      INVITE,
      HOUSEHOLD_LINK,
      HOUSEHOLD_NAME,
      BOGUS_HOUSEHOLD_LINK,
    ]) {
      expect(output).not.toContain(secret)
    }
  })
})

/* ---- The address and the stop token (spec 45) ---------------------------------------------------- */

const ADDRESS = 'canary.adresse.4d1e7b9a@example.test'
const NEW_ADDRESS = 'canary.autre.4d1e7b9a@example.test'
const BAD_ADDRESS = 'canary-pas-une-adresse-4d1e7b9a'
const BOGUS_STOP = 'canary-bogus-stop-token-4d1e7b9a'

const mailJourney = async (): Promise<{ stopToken: string; editToken: string }> => {
  const logger = createPinoLogger({ level: 'trace', pretty: false, bindings: INSTANCE })
  const events = new FakeEventRepository().seed(
    anEvent({ id: LIVE, slug: 'vive', joinCode: 'H7K2QM', status: 'live' }),
  )
  const invites = new FakeGuestInviteRepository()
  invites.seed(
    aGuestInvite({
      eventId: LIVE,
      tokenByte: 1,
      enabled: true,
      title: 'Fête',
      startsAt: '2099-12-13T18:00:00Z',
      timeZone: 'Europe/Paris',
    }),
  )
  await invites.saveRsvpSettings(LIVE, {
    enabled: true,
    deadline: null,
    closedAt: null,
    form: DEFAULT_RSVP_FORM,
  })
  const contacts = new FakeGuestContactRepository()
  const mailLedger = new FakeGuestMailLedger().withContacts(contacts)
  const rsvps = new FakeGuestRsvpRepository({ contacts, mailLedger })
  const households = new FakeGuestHouseholdRepository()
  const secrets = new FakeSecretTokens()
  // The relay refuses the first mail, and its error text names the address, as a real relay's does.
  const mailer = new FakeMailer().failNextWith('rejected')
  const receipts = makeGuestMailReceipts({
    ledger: mailLedger,
    contacts,
    rsvps,
    throttle: new FakeGuestMailThrottle(),
    budget: new FakeMailBudget(null, null),
    mailer,
    logger,
    digest: (text) => secrets.digestOf(text),
    gate: createGuestMailGate(
      true,
      makeGuestMailGateReader({ events, invites, clients: new FakeClientRepository() }),
    ),
    secrets,
    publicUrl: 'https://app.example.test',
  })
  const own = {
    events,
    invites,
    rsvps,
    households,
    secrets,
    bus: new RecordingEventBus(),
    clock: new FakeClock(AT),
    guestMail: receipts,
  }
  const subject = buildServerHarness({
    logger,
    config: { accessLog: { enabled: true, level: 'trace', pretty: false, ...INSTANCE } },
    usecases: {
      viewGuestInvite: makeViewGuestInvite({
        menus: new FakeEventMenuRepository(),
        events,
        invites,
        rsvps,
        clock: own.clock,
        gateReader: makeGuestMailGateReader({
          events,
          invites,
          clients: new FakeClientRepository(),
        }),
      }),
      submitRsvp: makeSubmitRsvp({ ...own, ids: new SequentialIdGenerator() }),
      getOwnRsvp: makeGetOwnRsvp(own),
      updateOwnRsvp: makeUpdateOwnRsvp(own),
      deleteOwnRsvp: makeDeleteOwnRsvp(own),
      viewOwnMail: makeViewOwnMail(own),
      stopGuestMails: makeStopGuestMails({ contacts, bus: own.bus }),
    },
  })

  const agent = request.agent(subject.app)
  const csrf = csrfTokenFrom((await agent.get(`/api/i/${INVITE}`)).headers)
  const url = `/api/i/${INVITE}/rsvp`
  const created = await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', adults: 1, kids: 0, email: ADDRESS })
  const editToken = created.body.editToken as string
  await receipts.idle()
  const stopToken = (await contacts.findByEmail(LIVE, ADDRESS))[0]?.stopToken ?? ''

  await agent.get(url).set('X-Rsvp-Token', editToken)
  await agent
    .put(url)
    .set(CSRF_HEADER, csrf)
    .set('X-Rsvp-Token', editToken)
    .send({ name: NAME, answer: 'yes', adults: 1, kids: 0, email: NEW_ADDRESS })
  await receipts.idle()
  // Refusals: an address that is none, a non-text, the honeypot with an address.
  await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', email: BAD_ADDRESS })
  await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', email: [ADDRESS] })
  await agent
    .post(url)
    .set(CSRF_HEADER, csrf)
    .send({ name: NAME, answer: 'yes', email: ADDRESS, website: WORD })
  // The stop route: with the real token (as a mail client posts it, no cookie, no CSRF) and with one that opens nothing.
  await request(subject.app)
    .post(`/api/i/mail-stop/${stopToken}`)
    .type('form')
    .send('List-Unsubscribe=One-Click')
  await request(subject.app).post(`/api/i/mail-stop/${BOGUS_STOP}`).send({})
  await receipts.idle()
  return { stopToken, editToken }
}

describe('the log canary: the address and the stop token of a guest’s mails (spec 45)', () => {
  it('writes neither the address (a failed relay’s error included), nor the stop token, nor a stop token that opens nothing, on any channel', async () => {
    let planted = { stopToken: '', editToken: '' }
    const output = await captureAllOutputWhile(async () => {
      planted = await mailJourney()
    })

    expect(planted.stopToken).not.toBe('')
    expect(output.length).toBeGreaterThan(0)
    for (const secret of [
      ADDRESS,
      NEW_ADDRESS,
      BAD_ADDRESS,
      'canary.adresse',
      'example.test',
      planted.stopToken,
      BOGUS_STOP,
      planted.editToken,
      NAME,
      WORD,
    ]) {
      expect(output).not.toContain(secret)
    }
    // The route's own line is there, by its pattern: the access log named it by its pattern.
    expect(output).toContain('POST /api/i/mail-stop/:stopToken 204')
  })
})
