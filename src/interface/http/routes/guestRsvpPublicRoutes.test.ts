import request from '../testing/request'
import { FakeEventMenuRepository } from '../../../application/testing/fakeEventMenuRepository'
import { beforeEach, describe, expect, it } from 'vitest'
import { AT, aGuestInvite, anEvent } from '../../../application/testing/builders'
import { FakeClock } from '../../../application/testing/fakeClock'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import { FakeGuestHouseholdRepository } from '../../../application/testing/fakeGuestHouseholdRepository'
import { FakeGuestRsvpRepository } from '../../../application/testing/fakeGuestRsvpRepository'
import { FakeSecretTokens } from '../../../application/testing/fakeSecretTokens'
import { RecordingEventBus } from '../../../application/testing/recordingEventBus'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { makeCreateGuestbookEntry } from '../../../application/usecases/guestbook/createGuestbookEntry'
import { makePostAbsentNote } from '../../../application/usecases/guestRsvps/postAbsentNote'
import { makeViewGuestInvite } from '../../../application/usecases/guestInvites/viewGuestInvite'
import {
  makeDeleteOwnRsvp,
  makeGetOwnRsvp,
  makeUpdateOwnRsvp,
} from '../../../application/usecases/guestRsvps/ownRsvp'
import { makeViewHousehold } from '../../../application/usecases/guestRsvps/viewHousehold'
import { makeViewInviteAddress } from '../../../application/usecases/guestRsvps/viewInviteAddress'
import { FakeGuestContactRepository } from '../../../application/testing/fakeGuestContactRepository'
import { FakeGuestMailLedger } from '../../../application/testing/fakeGuestMailLedger'
import { FakeGuestMailThrottle } from '../../../application/testing/fakeGuestMailThrottle'
import { FakeMailBudget } from '../../../application/testing/fakeMailBudget'
import { FakeMailer } from '../../../application/testing/fakeMailer'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { CapturingLogger } from '../../../application/testing/capturingLogger'
import {
  makeGuestMailReceipts,
  type GuestMailReceipts,
} from '../../../application/usecases/guestMail/guestReceipts'
import { createGuestMailGate } from '../../../application/usecases/guestMail/guestMailGate'
import { makeGuestMailGateReader } from '../../../application/usecases/guestMail/guestMailGateReader'
import {
  makeGuestRecover,
  type GuestRecover,
} from '../../../application/usecases/guestMail/guestRecover'
import { makeStopGuestMails } from '../../../application/usecases/guestMail/stopGuestMails'
import { makeViewOwnMail } from '../../../application/usecases/guestRsvps/viewOwnMail'
import { makeSubmitRsvp } from '../../../application/usecases/guestRsvps/submitRsvp'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { GuestInviteToken } from '../../../domain/guestInvites/guestInviteToken'
import { asEventId } from '../../../domain/shared/ids'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { CSRF_HEADER } from '../middleware/csrf'
import { csrfTokenFrom } from '../testing/signIn'
import { buildServerHarness } from '../testing/serverHarness'

/**
 * The guests' replies on the invitation's page (spec 30), through the real server: the 8 KB parser
 * mounted ahead of the global one, the CSRF gate, the two write limiters built once, and the
 * headers of the invitation namespace. The use cases are the real ones over fakes.
 *
 * What these defend is the first public write nobody is signed in for: it answers one neutral 404
 * for a link that cannot be served, takes a token only in a header, refuses a stray field, and
 * says nothing a guest typed in any error.
 */

const LIVE = asEventId('evt-live')
const OTHER = asEventId('evt-other')
const LIVE_TOKEN = '1111111111111111'
const OTHER_TOKEN = '2222222222222222'
/** What a minted token looks like: Crockford letters and digits. */
const LETTERS_TOKEN = (() => {
  const made = GuestInviteToken.fromBytes(Uint8Array.from({ length: 16 }, (_, i) => i * 37 + 11))
  if (!made.ok) throw new Error('token')
  return made.value
})()
const URL = `/api/i/${LIVE_TOKEN}/rsvp`

const PARTY = {
  title: 'Léa fête ses 40 ans',
  startsAt: '2099-12-13T18:00:00Z',
  timeZone: 'Europe/Paris',
}
const ANSWER = { name: 'Léa Martin', answer: 'yes', adults: 2, kids: 1, diet: 'sans gluten' }

interface World {
  readonly app: ReturnType<typeof buildServerHarness>['app']
  readonly rsvps: FakeGuestRsvpRepository
  readonly households: FakeGuestHouseholdRepository
  readonly bus: RecordingEventBus
  readonly invites: FakeGuestInviteRepository
  readonly guests: FakeGuestRepository
  readonly guestbook: FakeGuestbookRepository
  readonly contacts: FakeGuestContactRepository
  readonly mailer: FakeMailer
  readonly receipts: GuestMailReceipts
  readonly recover: GuestRecover
}

const buildWorld = async (
  limits: { readonly read?: number; readonly write?: number } = {},
): Promise<World> => {
  const events = new FakeEventRepository()
  const invites = new FakeGuestInviteRepository()
  const contacts = new FakeGuestContactRepository()
  const mailLedger = new FakeGuestMailLedger().withContacts(contacts)
  const rsvps = new FakeGuestRsvpRepository({ contacts, mailLedger })
  const households = new FakeGuestHouseholdRepository()
  const mailer = new FakeMailer()
  const bus = new RecordingEventBus()
  const guests = new FakeGuestRepository()
  const guestbook = new FakeGuestbookRepository()
  const secrets = new FakeSecretTokens()
  const clock = new FakeClock(AT)
  const ids = new SequentialIdGenerator()

  events.seed(
    anEvent({ id: LIVE, slug: 'vive', joinCode: 'H7K2QM', status: 'live' }),
    anEvent({ id: OTHER, slug: 'autre', joinCode: 'B4N9PT', status: 'live' }),
    anEvent({ id: asEventId('evt-letters'), slug: 'lettres', joinCode: 'C5M8QR', status: 'live' }),
  )
  invites.seed(
    aGuestInvite({ eventId: LIVE, tokenByte: 1, enabled: true, ...PARTY }),
    aGuestInvite({ eventId: OTHER, tokenByte: 2, enabled: true, ...PARTY }),
    GuestInvite.restore({
      ...aGuestInvite({ eventId: asEventId('evt-letters'), enabled: true, ...PARTY }).toProps(),
      token: LETTERS_TOKEN,
    }),
  )
  for (const eventId of [LIVE, OTHER]) {
    await invites.saveRsvpSettings(eventId, {
      enabled: true,
      deadline: null,
      closedAt: null,
      form: DEFAULT_RSVP_FORM,
    })
  }

  const mailDeps = {
    ledger: mailLedger,
    contacts,
    rsvps,
    throttle: new FakeGuestMailThrottle(),
    budget: new FakeMailBudget(null, null),
    mailer,
    logger: new CapturingLogger(),
    digest: (text: string) => secrets.digestOf(text),
    gate: createGuestMailGate(
      true,
      makeGuestMailGateReader({ events, invites, clients: new FakeClientRepository() }),
    ),
    secrets,
    publicUrl: 'https://app.example.test',
  }
  const receipts = makeGuestMailReceipts(mailDeps)
  const recover = makeGuestRecover({ ...mailDeps, events, invites, households, clock })
  const access = { events, invites }
  const own = { ...access, rsvps, households, secrets, bus, clock, guestMail: receipts }
  const harness = buildServerHarness({
    config: {
      rateLimits: {
        ...{
          uploadPerMinute: 12,
          uploadPerIpPerMinute: 300,
          joinPerMinute: 20,
          loginPerMinute: 10,
          reactionPerMinute: 30,
          reactionPerIpPerMinute: 600,
          guestWritePerMinute: 300,
          galleryPerMinute: 60,
          galleryMediaPerMinute: 600,
          galleryUnlockPerClient: 10,
          galleryUnlockPerLink: 50,
          eventCreationPerHour: 20,
          invitationsPerHour: 30,
          venuePhotosPerHour: 10,
          bookRequestsPerHour: 20,
          logosPerHour: 10,
        },
        guestInvitePerMinute: limits.read ?? 200,
        guestRsvpWritePerMinute: limits.write ?? 30,
      },
    },
    usecases: {
      viewGuestInvite: makeViewGuestInvite({
        menus: new FakeEventMenuRepository(),
        events,
        invites,
        rsvps,
        clock,
        gateReader: makeGuestMailGateReader({
          events,
          invites,
          clients: new FakeClientRepository(),
        }),
      }),
      submitRsvp: makeSubmitRsvp({ ...own, ids }),
      viewOwnMail: makeViewOwnMail(own),
      stopGuestMails: makeStopGuestMails({ contacts, bus }),
      requestRecoverLink: recover.request,
      confirmRecover: recover.confirm,
      getOwnRsvp: makeGetOwnRsvp(own),
      updateOwnRsvp: makeUpdateOwnRsvp(own),
      deleteOwnRsvp: makeDeleteOwnRsvp(own),
      viewHousehold: makeViewHousehold(own),
      viewInviteAddress: makeViewInviteAddress(own),
      postAbsentNote: makePostAbsentNote({
        ...access,
        rsvps,
        households,
        secrets,
        guests,
        createEntry: makeCreateGuestbookEntry({ events, guestbook, ids, bus, clock }),
        ids,
        clock,
      }),
    },
  })
  return {
    app: harness.app,
    rsvps,
    households,
    bus,
    invites,
    guests,
    guestbook,
    contacts,
    mailer,
    receipts,
    recover,
  }
}

/** A guest's browser: it opens the page (which issues the CSRF cookie) and then writes. */
const guest = async (world: World) => {
  const agent = request.agent(world.app)
  const page = await agent.get(`/api/i/${LIVE_TOKEN}`)
  const csrf = csrfTokenFrom(page.headers)
  return {
    agent,
    page,
    post: (body: unknown, url = URL) =>
      agent
        .post(url)
        .set(CSRF_HEADER, csrf)
        .send(body as object),
    put: (editToken: string, body: unknown, url = URL) =>
      agent
        .put(url)
        .set(CSRF_HEADER, csrf)
        .set('X-Rsvp-Token', editToken)
        .send(body as object),
    get: (editToken?: string, url = URL) =>
      editToken === undefined ? agent.get(url) : agent.get(url).set('X-Rsvp-Token', editToken),
    del: (editToken?: string, url = URL) =>
      editToken === undefined
        ? agent.delete(url).set(CSRF_HEADER, csrf)
        : agent.delete(url).set(CSRF_HEADER, csrf).set('X-Rsvp-Token', editToken),
    csrf,
  }
}

describe('GET /api/i/:token: the rsvp block', () => {
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
  })

  it('tells the guest where the window stands, with the form they must see and no more', async () => {
    const { page } = await guest(world)

    expect(page.status).toBe(200)
    expect(page.body.rsvp).toEqual({
      state: 'open',
      deadline: null,
      form: {
        maybe: true,
        partySize: { enabled: true, max: 4 },
        kidsSeparate: true,
        diet: true,
        companionNames: false,
        meals: { enabled: false, options: [] },
        questions: [],
        visibility: 'off',
        moments: [],
        limited: false,
      },
      absentNoteAvailable: true,
      mailOffered: true,
    })
  })

  it('says off for an invitation whose host asked nothing', async () => {
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: false,
      deadline: null,
      closedAt: null,
      form: DEFAULT_RSVP_FORM,
    })

    const { page } = await guest(world)

    expect(page.body.rsvp.state).toBe('off')
  })
})

describe('the proof on the page', () => {
  it('names who agreed to be named and counts the people, and nothing else', async () => {
    const world = await buildWorld()
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: true,
      deadline: null,
      closedAt: null,
      form: { ...DEFAULT_RSVP_FORM, visibility: 'names' },
    })
    const { post } = await guest(world)
    await post(ANSWER)
    const { page } = await guest(world)

    expect(page.body.rsvp.proof).toEqual({ count: 3, names: [] })
    expect(JSON.stringify(page.body.rsvp)).not.toMatch(/Martin|gluten/)
  })
})

describe('POST /api/i/:token/rsvp', () => {
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
  })

  it('creates the reply, answers 201 with what the guest typed and the token to keep, and stores only its digest', async () => {
    const { post } = await guest(world)

    const response = await post(ANSWER)

    expect(response.status).toBe(201)
    expect(response.body).toEqual({
      rsvp: {
        name: 'Léa Martin',
        answer: 'yes',
        adults: 2,
        kids: 1,
        diet: 'sans gluten',
        message: null,
        companions: [],
        meals: [],
        moments: [],
        answers: [],
        showName: false,
        absentNoteSent: false,
        updatedAt: AT.toISOString(),
      },
      mail: null,
      receipt: 'none',
      editToken: 'secret-1',
    })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['referrer-policy']).toBe('no-referrer')
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
    const stored = await world.rsvps.listByEvent(LIVE)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.source).toBe('open')
    expect(JSON.stringify(stored[0]?.toProps())).not.toContain('secret-1')
    expect(world.bus.published).toEqual([{ type: 'rsvp.changed', eventId: LIVE }])
  })

  it('is refused 403 without the CSRF header, like every write of the instance, and stores nothing', async () => {
    const agent = request.agent(world.app)
    await agent.get(`/api/i/${LIVE_TOKEN}`)

    const response = await agent.post(URL).send(ANSWER)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('request.csrfMissing')
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('takes 8 KB of JSON and answers 413 request.tooLarge beyond it, ahead of anything else', async () => {
    const { post } = await guest(world)

    const small = await post({ ...ANSWER, message: 'a'.repeat(5_000) })
    const large = await post({ ...ANSWER, message: 'a'.repeat(9_000) })

    expect(small.status).toBe(400)
    expect(small.body.error.code).toBe('rsvp.messageTooLong')
    expect(large.status).toBe(413)
    expect(large.body.error.code).toBe('request.tooLarge')
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('takes the largest reply the form can hold, written in four-byte characters', async () => {
    const { post } = await guest(world)
    const wide = (count: number): string => '😀'.repeat(count)
    const largest = {
      name: wide(60),
      answer: 'yes',
      adults: 5,
      kids: 5,
      diet: wide(120),
      message: wide(280),
      companions: Array.from({ length: 9 }, () => wide(40)),
      meals: Array.from({ length: 10 }, () => wide(40)),
      answers: ['a', 'b', 'c'].map((id) => ({ questionId: id.repeat(8), value: wide(120) })),
    }
    // About 6.7 KB: over the old 4 KB, under the 8 KB the page is given.
    expect(Buffer.byteLength(JSON.stringify(largest))).toBeGreaterThan(6_000)

    const response = await post(largest)

    expect(response.status).not.toBe(413)
  })

  it('refuses a stray key as a malformed request: no source, household, id or token is a guest’s to send', async () => {
    const { post } = await guest(world)

    for (const stray of [
      { source: 'host' },
      { householdId: 'h-1' },
      { id: 'mine' },
      { editTokenHash: 'x' },
    ]) {
      const response = await post({ ...ANSWER, ...stray })

      expect([response.status, response.body.error.code]).toEqual([400, 'request.invalid'])
    }
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('answers the domain’s codes, and never repeats what the guest typed', async () => {
    const { post } = await guest(world)

    const nameless = await post({ ...ANSWER, name: '   ' })
    const typed = await post({ ...ANSWER, answer: 'peut-être-secret-9f3e' })

    expect([nameless.status, nameless.body.error.code]).toEqual([400, 'rsvp.nameEmpty'])
    expect([typed.status, typed.body.error.code]).toEqual([400, 'rsvp.answerInvalid'])
    expect(JSON.stringify(typed.body)).not.toContain('secret-9f3e')
  })

  it('is refused 409 rsvp.closed once the host closed it, and 409 rsvp.off while it is not asked', async () => {
    const { post } = await guest(world)
    await world.invites.setRsvpClosedAt(LIVE, AT)
    const closed = await post(ANSWER)
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: false,
      deadline: null,
      closedAt: null,
      form: DEFAULT_RSVP_FORM,
    })
    const off = await post(ANSWER)

    expect([closed.status, closed.body.error.code]).toEqual([409, 'rsvp.closed'])
    expect([off.status, off.body.error.code]).toEqual([409, 'rsvp.off'])
  })

  it('answers the same 201 to a script that fills the honeypot, and stores nothing', async () => {
    const { post, get } = await guest(world)

    const trapped = await post({ ...ANSWER, website: 'https://spam.example' })

    expect(trapped.status).toBe(201)
    expect(typeof trapped.body.editToken).toBe('string')
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
    expect(world.bus.published).toEqual([])
    const reread = await get(trapped.body.editToken as string)
    expect([reread.status, reread.body.error.code]).toEqual([404, 'rsvp.notFound'])
  })

  it('answers the one neutral 404 for an invitation that cannot be served, a malformed token included', async () => {
    const { post } = await guest(world)

    const unknown = await post(ANSWER, '/api/i/9999999999999999/rsvp')
    const malformed = await post(ANSWER, '/api/i/not-a-token!/rsvp')
    const tooLong = await post(ANSWER, `/api/i/${'1'.repeat(300)}/rsvp`)

    for (const refused of [unknown, malformed, tooLong]) {
      expect([refused.status, refused.body.error.code]).toEqual([404, 'guestInvite.notAvailable'])
    }
    expect(unknown.body).toEqual(malformed.body)
  })
})

describe('GET, PUT, DELETE /api/i/:token/rsvp: a guest’s own reply', () => {
  let world: World
  let editToken: string

  beforeEach(async () => {
    world = await buildWorld()
  })

  const created = async () => {
    const session = await guest(world)
    const response = await session.post(ANSWER)
    editToken = response.body.editToken as string
    return session
  }

  it('reads the reply back with the token in the header, and with nothing else', async () => {
    const { get } = await created()

    const read = await get(editToken)

    expect(read.status).toBe(200)
    expect(read.body.rsvp).toMatchObject({ name: 'Léa Martin', answer: 'yes', adults: 2 })
    expect(read.headers['cache-control']).toBe('no-store')
  })

  it('never takes the token from a path or a query: only the header opens a reply', async () => {
    const { agent } = await created()

    const inQuery = await agent.get(`${URL}?token=${editToken}&editToken=${editToken}`)
    const noHeader = await agent.get(URL)

    expect([inQuery.status, inQuery.body.error.code]).toEqual([404, 'rsvp.notFound'])
    expect([noHeader.status, noHeader.body.error.code]).toEqual([404, 'rsvp.notFound'])
  })

  it('does not open the reply of another event with its token', async () => {
    const { agent } = await created()

    const response = await agent.get(`/api/i/${OTHER_TOKEN}/rsvp`).set('X-Rsvp-Token', editToken)

    expect([response.status, response.body.error.code]).toEqual([404, 'rsvp.notFound'])
  })

  it('changes the reply, and refuses a stray key and a wrong token', async () => {
    const { put } = await created()

    const changed = await put(editToken, { name: 'Léa M.', answer: 'no' })
    const stray = await put(editToken, { name: 'Léa', answer: 'yes', website: 'x' })
    const wrong = await put('nope', { name: 'Léa', answer: 'yes' })

    expect(changed.status).toBe(200)
    expect(changed.body.rsvp).toMatchObject({ name: 'Léa M.', answer: 'no', adults: 0 })
    expect([stray.status, stray.body.error.code]).toEqual([400, 'request.invalid'])
    expect([wrong.status, wrong.body.error.code]).toEqual([404, 'rsvp.notFound'])
  })

  it('is refused a change once the window is closed (409), but still read and still deletable', async () => {
    const { put, get, del } = await created()
    await world.invites.setRsvpClosedAt(LIVE, AT)

    const change = await put(editToken, { name: 'Léa', answer: 'yes', adults: 1 })
    const read = await get(editToken)
    const erased = await del(editToken)

    expect([change.status, change.body.error.code]).toEqual([409, 'rsvp.closed'])
    expect(read.status).toBe(200)
    expect(erased.status).toBe(204)
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('deletes with a 204, and the second delete is the same 204: the wish is already done', async () => {
    const { del, get } = await created()

    const first = await del(editToken)
    const second = await del(editToken)

    expect(first.status).toBe(204)
    expect(second.status).toBe(204)
    expect((await get(editToken)).status).toBe(404)
  })

  it('answers the neutral 404 for a token too long to be one, whatever the method, without reading anything', async () => {
    const { get, put, del } = await created()
    const dead = `/api/i/${'1'.repeat(300)}/rsvp`

    const answers = [
      await get(editToken, dead),
      await put(editToken, { name: 'A', answer: 'yes' }, dead),
      await del(editToken, dead),
    ]

    for (const answer of answers) {
      expect([answer.status, answer.body.error.code]).toEqual([404, 'guestInvite.notAvailable'])
    }
  })

  it('answers the neutral 404 of the page for every method when the link cannot be served', async () => {
    const { get, put, del } = await created()
    const dead = '/api/i/9999999999999999/rsvp'

    const answers = [
      await get(editToken, dead),
      await put(editToken, { name: 'A', answer: 'yes' }, dead),
      await del(editToken, dead),
    ]

    for (const answer of answers) {
      expect([answer.status, answer.body.error.code]).toEqual([404, 'guestInvite.notAvailable'])
    }
  })
})

describe('POST /api/i/:token/rsvp/recover and /confirm (spec 45, G2)', () => {
  const ADDRESS = 'lea.martin@example.test'
  const RECOVER = `${URL}/recover`
  const CONFIRM = `${URL}/recover/confirm`
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
  })

  const keyOf = (): string => {
    const mail = world.mailer.sent.find((sent) => sent.subject.startsWith('Retrouver'))
    return /#k=([A-Za-z0-9_-]+)/.exec(mail?.text ?? '')?.[1] ?? ''
  }

  it('answers 202 { requested } for an address that matches, one that matches nothing and a honeypot: same status, same body', async () => {
    const { post } = await guest(world)
    await post({ ...ANSWER, email: ADDRESS })

    const known = await post({ email: ADDRESS }, RECOVER)
    const unknown = await post({ email: 'nobody@example.test' }, RECOVER)
    const bad = await post({ email: 'not an address' }, RECOVER)
    const trap = await post({ email: ADDRESS, website: 'http://spam.example' }, RECOVER)
    await world.recover.idle()

    for (const response of [known, unknown, bad, trap]) {
      expect([response.status, response.body]).toEqual([202, { requested: true }])
    }
    expect(world.mailer.sent.filter((sent) => sent.subject.startsWith('Retrouver'))).toHaveLength(1)
  })

  it('opens the link in a fresh browser: a new token comes back, the old one is 404, and a second tap is 404 rsvp.recoverExpired', async () => {
    const lost = await guest(world)
    const created = await lost.post({ ...ANSWER, email: ADDRESS })
    const old = created.body.editToken as string
    await lost.post({ email: ADDRESS }, RECOVER)
    await world.recover.idle()
    const key = keyOf()

    const fresh = await guest(world)
    const opened = await fresh.post({ recoverToken: key }, CONFIRM)
    const again = await fresh.post({ recoverToken: key }, CONFIRM)

    expect(opened.status).toBe(200)
    expect(Object.keys(opened.body)).toEqual(['editToken'])
    const token = opened.body.editToken as string
    expect(token).not.toBe(old)
    expect((await fresh.get(token)).status).toBe(200)
    expect((await fresh.get(old)).status).toBe(404)
    expect([again.status, again.body.error.code]).toEqual([404, 'rsvp.recoverExpired'])
  })

  it('is refused 403 without the CSRF header, a stray key is 400, and a dead or overlong invitation token is the neutral 404', async () => {
    const { agent, post } = await guest(world)
    const tooLong = 'x'.repeat(65)

    const noCsrf = await agent.post(RECOVER).send({ email: ADDRESS })
    const noCsrfConfirm = await agent.post(CONFIRM).send({ recoverToken: 'x' })
    const stray = await post({ email: ADDRESS, extra: 1 }, RECOVER)
    const dead = await post({ email: ADDRESS }, `/api/i/9999999999999999/rsvp/recover`)
    const deadConfirm = await post(
      { recoverToken: 'x' },
      `/api/i/9999999999999999/rsvp/recover/confirm`,
    )
    const overlong = await post({ email: ADDRESS }, `/api/i/${tooLong}/rsvp/recover`)
    const overlongConfirm = await post(
      { recoverToken: 'x' },
      `/api/i/${tooLong}/rsvp/recover/confirm`,
    )

    expect([overlong.status, overlong.body]).toEqual([404, dead.body])
    expect([overlongConfirm.status, overlongConfirm.body]).toEqual([404, deadConfirm.body])

    expect(noCsrf.status).toBe(403)
    expect(noCsrfConfirm.status).toBe(403)
    expect(stray.status).toBe(400)
    expect([dead.status, dead.body.error.code]).toEqual([404, 'guestInvite.notAvailable'])
    expect([deadConfirm.status, deadConfirm.body.error.code]).toEqual([
      404,
      'guestInvite.notAvailable',
    ])
  })

  it('shares the write budget of the replies', async () => {
    const limited = await buildWorld({ write: 2 })
    const { post } = await guest(limited)

    const first = await post({ email: ADDRESS }, RECOVER)
    const second = await post({ recoverToken: 'x' }, CONFIRM)
    const third = await post({ email: ADDRESS }, RECOVER)

    expect([first.status, second.status]).toEqual([202, 404])
    expect([third.status, third.body.error.code]).toEqual([429, 'rate.limited'])
  })
})

describe('the recovery request’s own limiter (spec 45)', () => {
  it('allows ten a minute per address, then 429, apart from the replies’ write budget', async () => {
    const world = await buildWorld({ write: 6_000 })
    const { post } = await guest(world)
    const RECOVER = `${URL}/recover`
    const ADDRESS = 'lea.martin@example.test'

    const statuses: number[] = []
    for (let i = 0; i < 10; i += 1) statuses.push((await post({ email: ADDRESS }, RECOVER)).status)
    const eleventh = await post({ email: ADDRESS }, RECOVER)
    const answer = await post(ANSWER)
    const confirm = await post({ recoverToken: 'x' }, `${URL}/recover/confirm`)

    expect(new Set(statuses)).toEqual(new Set([202]))
    expect([eleventh.status, eleventh.body.error.code]).toEqual([429, 'rate.limited'])
    // The other writes of the same address are not spent by it.
    expect(answer.status).toBe(201)
    expect(confirm.status).toBe(404)
  })
})

describe('the limiters of the replies', () => {
  it('limits the writes per address across the three methods, one budget, and leaves the reads alone', async () => {
    const world = await buildWorld({ write: 3 })
    const { post, put, del, get } = await guest(world)
    const first = await post(ANSWER)
    const token = first.body.editToken as string

    const second = await put(token, { name: 'Léa', answer: 'yes', adults: 1 })
    const third = await del(token)
    const fourth = await post(ANSWER)
    const read = await get(token)

    expect([first.status, second.status, third.status]).toEqual([201, 200, 204])
    expect([fourth.status, fourth.body.error.code]).toEqual([429, 'rate.limited'])
    expect(read.status).toBe(404)
  })

  it('limits one invitation across every address: 300 a minute, and another invitation is untouched', async () => {
    const world = await buildWorld({ write: 6_000 })
    const { del } = await guest(world)

    const statuses = new Set<number>()
    for (let i = 0; i < 300; i += 1) statuses.add((await del('nope')).status)
    const flooded = await del('nope')
    const other = await del('nope', `/api/i/${OTHER_TOKEN}/rsvp`)

    expect([...statuses]).toEqual([204])
    expect([flooded.status, flooded.body.error.code]).toEqual([429, 'rate.limited'])
    expect(other.status).toBe(204)
    // A real token, with letters in it: a bucket of its own, not the one invented links share.
    const real = await del('nope', `/api/i/${LETTERS_TOKEN.value}/rsvp`)
    expect(real.status).toBe(204)
  }, 60_000)

  it('gives every invented link one shared bucket, and a real token with letters its own', async () => {
    expect(LETTERS_TOKEN.value).toMatch(/[A-Z]/)
    const world = await buildWorld({ write: 6_000 })
    const { del } = await guest(world)

    for (let i = 0; i < 300; i += 1) await del('nope', `/api/i/inv${i}!/rsvp`)
    const invented = await del('nope', '/api/i/inv-last!/rsvp')
    const real = await del('nope', `/api/i/${LETTERS_TOKEN.value}/rsvp`)

    expect([invented.status, invented.body.error.code]).toEqual([429, 'rate.limited'])
    expect(real.status).toBe(204)
  }, 60_000)

  it('shares one read budget between the page, the logo and a guest’s own reply', async () => {
    const world = await buildWorld({ read: 3 })
    const agent = request.agent(world.app)

    const page = await agent.get(`/api/i/${LIVE_TOKEN}`)
    const own = await agent.get(URL).set('X-Rsvp-Token', 'nope')
    const again = await agent.get(`/api/i/${LIVE_TOKEN}`)
    const refused = await agent.get(URL).set('X-Rsvp-Token', 'nope')

    expect([page.status, own.status, again.status]).toEqual([200, 404, 200])
    expect([refused.status, refused.body.error.code]).toEqual([429, 'rate.limited'])
  })
})

describe('a household’s own link: GET /api/i/:token/household and the reply routes (lot 3)', () => {
  const LINK = '7QX0M4TZ2KD9WB3H'
  const OTHER_LINK = '8RY1N5V0A3MEXC4J'
  const HOUSEHOLD_URL = `/api/i/${LIVE_TOKEN}/household`
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    world.households.seed(
      aHousehold({ id: 'h-1', eventId: LIVE, token: LINK, name: 'Famille Martin', places: 4 }),
      aHousehold({ id: 'h-2', eventId: OTHER, token: OTHER_LINK, name: 'Les Autres', places: 2 }),
    )
  })

  const withLink = async (link: string = LINK) => {
    const browser = await guest(world)
    const set = <T extends { set: (name: string, value: string) => T }>(call: T): T =>
      call.set('X-Household-Token', link)
    return {
      ...browser,
      view: (url = HOUSEHOLD_URL) => set(browser.agent.get(url)),
      send: (body: unknown) =>
        set(browser.agent.post(URL).set(CSRF_HEADER, browser.csrf)).send(body as object),
      change: (body: unknown) =>
        set(browser.agent.put(URL).set(CSRF_HEADER, browser.csrf)).send(body as object),
      read: () => set(browser.agent.get(URL)),
      erase: () => set(browser.agent.delete(URL).set(CSRF_HEADER, browser.csrf)),
    }
  }

  it('shows the household its name and places, and its reply once it gave one, with the page’s headers', async () => {
    const household = await withLink()

    const before = await household.view()
    await household.send({ ...ANSWER, name: 'Famille Martin' }).expect(201)
    const after = await household.view()

    expect(before.status).toBe(200)
    expect(before.body).toEqual({
      household: { name: 'Famille Martin', places: 4, moments: [] },
      mail: null,
    })
    expect(after.body.household.rsvp).toMatchObject({ name: 'Famille Martin', answer: 'yes' })
    expect(before.headers['cache-control']).toBe('no-store')
    expect(before.headers['referrer-policy']).toBe('no-referrer')
    expect(before.headers['x-robots-tag']).toContain('noindex')
    expect(JSON.stringify(after.body)).not.toContain(LINK)
  })

  it('creates the household’s reply with 201 and no reply token, then changes it with 200, never doubling it', async () => {
    const household = await withLink()

    const created = await household.send({
      name: 'Famille Martin',
      answer: 'yes',
      adults: 2,
      kids: 2,
    })
    const again = await household.send({ name: 'Famille Martin', answer: 'no' })

    expect(created.status).toBe(201)
    expect(created.body).not.toHaveProperty('editToken')
    expect(created.body.rsvp).toMatchObject({ answer: 'yes', adults: 2, kids: 2 })
    expect(again.status).toBe(200)
    expect(again.body).not.toHaveProperty('editToken')
    expect(again.body.rsvp.answer).toBe('no')
    const stored = await world.rsvps.listByEvent(LIVE)
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({
      householdId: 'h-1',
      source: 'household',
      editTokenHash: null,
    })
  })

  it('takes the household’s places as the ceiling', async () => {
    const household = await withLink()

    const tooMany = await household.send({
      name: 'Famille Martin',
      answer: 'yes',
      adults: 3,
      kids: 2,
    })

    expect(tooMany.status).toBe(400)
    expect(tooMany.body.error.code).toBe('rsvp.partyTooBig')
    expect(tooMany.body.error.details).toEqual({ max: 4 })
  })

  it('reads, changes and deletes the one reply with the link alone', async () => {
    const household = await withLink()
    await household.send({ name: 'Famille Martin', answer: 'yes', adults: 2 }).expect(201)

    const read = await household.read()
    const changed = await household.change({ name: 'Famille Martin', answer: 'yes', adults: 4 })
    const erased = await household.erase()
    const gone = await household.read()

    expect(read.status).toBe(200)
    expect(changed.status).toBe(200)
    expect(changed.body.rsvp.adults).toBe(4)
    expect(erased.status).toBe(204)
    expect(gone.status).toBe(404)
    expect(gone.body.error.code).toBe('rsvp.notFound')
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('answers 404 rsvp.notFound for a link that is another event’s, unknown or malformed, and 404 notAvailable for a dead page first', async () => {
    for (const link of [OTHER_LINK, '00000000000000AA', 'short', 'X'.repeat(300)]) {
      const household = await withLink(link)
      const view = await household.view()
      const send = await household.send({ name: 'A', answer: 'no' })
      expect([link.slice(0, 6), view.status, view.body.error.code]).toEqual([
        link.slice(0, 6),
        404,
        'rsvp.notFound',
      ])
      expect([link.slice(0, 6), send.status, send.body.error.code]).toEqual([
        link.slice(0, 6),
        404,
        'rsvp.notFound',
      ])
    }
    const dead = await (await withLink()).view(`/api/i/${OTHER_TOKEN.replace(/2/g, '3')}/household`)
    expect(dead.status).toBe(404)
    expect(dead.body.error.code).toBe('guestInvite.notAvailable')
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('opens nothing without the header: a link in the path or the query is not a key', async () => {
    const household = await withLink()
    await household.send({ name: 'Famille Martin', answer: 'no' }).expect(201)

    const bare = await household.agent.get(HOUSEHOLD_URL)
    const inQuery = await household.agent.get(`${HOUSEHOLD_URL}?token=${LINK}`)
    const inPath = await household.agent.get(`${HOUSEHOLD_URL}/${LINK}`)

    expect(bare.status).toBe(404)
    expect(bare.body.error.code).toBe('rsvp.notFound')
    expect(inQuery.status).toBe(404)
    expect(inPath.status).toBe(404)
  })

  it('refuses a write without the CSRF token, and a stray field, as every write of the page', async () => {
    const household = await withLink()

    const noCsrf = await household.agent
      .post(URL)
      .set('X-Household-Token', LINK)
      .send({ name: 'A', answer: 'no' })
    const stray = await household.send({ name: 'A', answer: 'no', householdId: 'h-2' })

    expect(noCsrf.status).toBe(403)
    expect(stray.status).toBe(400)
    expect(await world.rsvps.listByEvent(LIVE)).toEqual([])
  })

  it('is closed with the replies: no change once closed, but the household still reads and erases', async () => {
    const household = await withLink()
    await household.send({ name: 'Famille Martin', answer: 'yes', adults: 2 }).expect(201)
    await world.invites.setRsvpClosedAt(LIVE, AT)

    const change = await household.change({ name: 'Famille Martin', answer: 'no' })
    const read = await household.read()
    const erased = await household.erase()

    expect(change.status).toBe(409)
    expect(change.body.error.code).toBe('rsvp.closed')
    expect(read.status).toBe(200)
    expect(erased.status).toBe(204)
  })

  it('shares the write limiter with the guests’ replies', async () => {
    const limited = await buildWorld({ write: 2 })
    limited.households.seed(aHousehold({ id: 'h-1', eventId: LIVE, token: LINK }))
    const browser = await guest(limited)
    const send = () =>
      browser.agent
        .post(URL)
        .set(CSRF_HEADER, browser.csrf)
        .set('X-Household-Token', LINK)
        .send({ name: 'A', answer: 'no' })

    const statuses = [(await send()).status, (await send()).status, (await send()).status]

    expect(statuses).toEqual([201, 200, 429])
  })
})

describe('the moments of the party (lot 4)', () => {
  const BRUNCH = { id: 'aaaaaaaa', label: 'Brunch' }
  const DINNER = { id: 'bbbbbbbb', label: 'Dîner' }
  const HOUSEHOLD_LINK = '7QX0M4TZ2KD9WB3H'
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: true,
      deadline: null,
      closedAt: null,
      form: { ...DEFAULT_RSVP_FORM, moments: [BRUNCH, DINNER] },
    })
    world.households.seed(
      aHousehold({
        id: 'h-1',
        eventId: LIVE,
        token: HOUSEHOLD_LINK,
        name: 'Famille Martin',
        places: 4,
        moments: [DINNER.id],
      }),
    )
  })

  it('tells the page the moments to choose among, and nothing about who chose them', async () => {
    const { page } = await guest(world)

    expect(page.body.rsvp.form.moments).toEqual([BRUNCH, DINNER])
  })

  it('refuses a yes that names no moment, and keeps the ones chosen, in the form order', async () => {
    const { post } = await guest(world)

    const none = await post(ANSWER)
    const chosen = await post({ ...ANSWER, moments: [DINNER.id, BRUNCH.id] })

    expect(none.status).toBe(400)
    expect(none.body.error.code).toBe('rsvp.momentsRequired')
    expect(chosen.status).toBe(201)
    expect(chosen.body.rsvp.moments).toEqual([BRUNCH.id, DINNER.id])
  })

  it('judges the honeypot like a real reply', async () => {
    const { post } = await guest(world)

    const trap = await post({ ...ANSWER, website: 'x' })

    expect(trap.status).toBe(400)
    expect(trap.body.error.code).toBe('rsvp.momentsRequired')
  })

  it('shows a household only the moments it is invited to, and judges its reply by them', async () => {
    const browser = await guest(world)
    const view = await browser.agent
      .get(`/api/i/${LIVE_TOKEN}/household`)
      .set('X-Household-Token', HOUSEHOLD_LINK)
    const send = (moments: string[]) =>
      browser.agent
        .post(URL)
        .set(CSRF_HEADER, browser.csrf)
        .set('X-Household-Token', HOUSEHOLD_LINK)
        .send({ ...ANSWER, moments })

    const onlyBrunch = await send([BRUNCH.id])
    const both = await send([BRUNCH.id, DINNER.id])

    expect(view.body.household.moments).toEqual([DINNER])
    expect(onlyBrunch.status).toBe(400)
    expect(onlyBrunch.body.error.code).toBe('rsvp.momentsRequired')
    expect(both.body.rsvp.moments).toEqual([DINNER.id])
  })
})

describe('limited places (lot 4)', () => {
  it('answers 409 rsvp.full to a held yes that grows beyond the places, and a yes over the places as a waiting-list entry', async () => {
    const world = await buildWorld()
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: true,
      deadline: null,
      closedAt: null,
      form: { ...DEFAULT_RSVP_FORM, capacity: 3 },
    })
    const { post, put } = await guest(world)

    const first = await post({ ...ANSWER, adults: 2, kids: 0 })
    const second = await post({ ...ANSWER, name: 'Hugo', adults: 2, kids: 0 })
    const grown = await put(first.body.editToken, { ...ANSWER, adults: 4, kids: 0 })

    expect(first.body.rsvp.answer).toBe('yes')
    expect(second.status).toBe(201)
    expect(second.body.rsvp.answer).toBe('waitlist')
    expect(grown.status).toBe(409)
    expect(grown.body.error.code).toBe('rsvp.full')
  })

  it('tells the page the places are limited, and nothing more', async () => {
    const world = await buildWorld()
    await world.invites.saveRsvpSettings(LIVE, {
      enabled: true,
      deadline: null,
      closedAt: null,
      form: { ...DEFAULT_RSVP_FORM, capacity: 3 },
    })

    const { page } = await guest(world)

    expect(page.body.rsvp.form.limited).toBe(true)
    expect(JSON.stringify(page.body.rsvp)).not.toMatch(/capacity/)
  })
})

describe('POST /api/i/:token/absent-note: the word of a guest who cannot come (lot 4)', () => {
  const NOTE_URL = `/api/i/${LIVE_TOKEN}/absent-note`
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
  })

  /** A guest who answered no, with the token to keep. */
  const answeredNo = async () => {
    const g = await guest(world)
    const created = await g.post({ name: 'Léa Martin', answer: 'no' })
    const editToken = created.body.editToken as string
    const note = (body: unknown, token: string | null = editToken) => {
      const sent = g.agent.post(NOTE_URL).set(CSRF_HEADER, g.csrf)
      return (token === null ? sent : sent.set('X-Rsvp-Token', token)).send(body as object)
    }
    return { g, editToken, note }
  }

  it('is 201 with nothing but its own word, and the entry is the guestbook’s: signed with the first name, nothing in the answer', async () => {
    const { note } = await answeredNo()

    const posted = await note({ text: 'Dommage, on pense à vous' })

    expect(posted.status).toBe(201)
    expect(posted.body).toEqual({ absentNoteSent: true })
    expect(posted.headers['cache-control']).toBe('no-store')
    const [entry] = await world.guestbook.listByStatuses(LIVE, ['published', 'pending'], 10)
    expect(entry?.text?.value).toBe('Dommage, on pense à vous')
    expect(await world.guests.list(LIVE)).toEqual([])
  })

  it('signs with the signature the guest edited, judges it like a name, and holds the note whatever the mode', async () => {
    const { note } = await answeredNo()

    const refused = await note({ text: 'Merci', signature: 'A'.repeat(41) })
    expect([refused.status, refused.body.error.code]).toEqual([400, 'displayName.tooLong'])
    expect((await note({ text: 'Merci', signature: 'Léa et Hugo' })).status).toBe(201)

    const [entry] = await world.guestbook.listByStatuses(LIVE, ['published', 'pending'], 10)
    expect(entry?.status).toBe('pending')
    expect((await world.guests.findById(LIVE, entry?.guestId as never))?.displayName?.value).toBe(
      'Léa et Hugo',
    )
  })

  it('reads the reply’s own token in a header only: none, a wrong one or a link in the path opens nothing', async () => {
    const { note, g, editToken } = await answeredNo()

    expect((await note({ text: 'Merci' }, null)).body.error.code).toBe('rsvp.notFound')
    expect((await note({ text: 'Merci' }, 'wrong')).body.error.code).toBe('rsvp.notFound')
    const inPath = await g.agent
      .post(`${NOTE_URL}?token=${editToken}`)
      .set(CSRF_HEADER, g.csrf)
      .send({ text: 'Merci' })
    expect(inPath.body.error.code).toBe('rsvp.notFound')
    expect(await world.guestbook.listByStatuses(LIVE, ['published', 'pending'], 10)).toEqual([])
  })

  it('is the one neutral 404 for a link that cannot be served', async () => {
    const { g, editToken } = await answeredNo()

    for (const token of ['nope', '9999999999999999', OTHER_TOKEN]) {
      const refused = await g.agent
        .post(`/api/i/${token}/absent-note`)
        .set(CSRF_HEADER, g.csrf)
        .set('X-Rsvp-Token', editToken)
        .send({ text: 'Merci' })
      expect(refused.status).toBe(404)
    }
  })

  it('refuses a write without the CSRF token, a stray field, and a guest who did not say no', async () => {
    const { g, editToken, note } = await answeredNo()

    const noCsrf = await g.agent
      .post(NOTE_URL)
      .set('X-Rsvp-Token', editToken)
      .send({ text: 'Merci' })
    expect(noCsrf.status).toBe(403)
    const stray = await note({ text: 'Merci', guestId: 'someone' })
    expect([stray.status, stray.body.error.code]).toEqual([400, 'request.invalid'])
    await g.put(editToken, { name: 'Léa Martin', answer: 'yes', adults: 1 })
    expect((await note({ text: 'Merci' })).body.error.code).toBe('rsvp.absentNoteUnavailable')
  })

  it('is 409 rsvp.off while the invitation is cancelled, and writes nothing', async () => {
    const { note } = await answeredNo()
    await world.invites.cancel(LIVE, new Date())

    const refused = await note({ text: 'Merci' })

    expect([refused.status, refused.body.error.code]).toEqual([409, 'rsvp.off'])
    expect(await world.guestbook.listByStatuses(LIVE, ['published', 'pending'], 10)).toEqual([])
  })

  it('judges the text by the guestbook’s rules, and allows one word per reply', async () => {
    const { note } = await answeredNo()

    expect((await note({ text: '  ' })).body.error.code).toBe('guestbook.empty')
    expect((await note({ text: 'x'.repeat(600) })).body.error.code).toBe('guestbook.tooLong')
    expect((await note({ text: 'Merci' })).status).toBe(201)
    const again = await note({ text: 'Encore' })
    expect([again.status, again.body.error.code]).toEqual([409, 'rsvp.absentNoteSent'])
  })

  it('answers a script as a person and writes nothing, and says what a guest typed nowhere in an error', async () => {
    const { note } = await answeredNo()

    const bot = await note({ text: 'http://spam.example', website: 'x' })

    expect(bot.status).toBe(201)
    expect(await world.guestbook.listByStatuses(LIVE, ['published', 'pending'], 10)).toEqual([])
    const refused = await note({ text: '   ' })
    expect(JSON.stringify(refused.body)).not.toContain('Léa')
  })

  it('tells the page that a word was left with the reply, and offers it while the guestbook is on', async () => {
    const { g, editToken, note } = await answeredNo()

    expect((await g.get(editToken)).body.rsvp.absentNoteSent).toBe(false)
    expect((await g.page).body.rsvp.absentNoteAvailable).toBe(true)
    await note({ text: 'Merci' })
    expect((await g.get(editToken)).body.rsvp.absentNoteSent).toBe(true)
  })

  it('shares the write limiter with the replies', async () => {
    world = await buildWorld({ write: 2 })
    const { note } = await answeredNo()

    const statuses = [(await note({ text: 'Un' })).status, (await note({ text: 'Deux' })).status]

    expect(statuses).toContain(429)
  })
})

describe('GET /api/i/:token/address: the address kept for those who come (spec 33)', () => {
  const ADDRESS_URL = `/api/i/${LIVE_TOKEN}/address`
  const LINK = '7QX0M4TZ2KD9WB3H'
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    world.invites.seed(
      aGuestInvite({
        eventId: LIVE,
        tokenByte: 1,
        enabled: true,
        ...PARTY,
        venueName: 'Salle des fêtes',
        address: '1 rue de la Gare',
        addressAfterReply: true,
      }),
    )
    world.households.seed(
      aHousehold({ id: 'h-1', eventId: LIVE, token: LINK, name: 'Famille Martin', places: 4 }),
    )
  })

  it('leaves the address out of the page, keeps the venue, and says it is kept back', async () => {
    const { page } = await guest(world)

    expect(page.status).toBe(200)
    expect(page.body.venueName).toBe('Salle des fêtes')
    expect(page.body.addressHidden).toBe(true)
    expect('address' in page.body).toBe(false)
    expect(JSON.stringify(page.body)).not.toContain('rue de la Gare')
  })

  it('gives a "yes" its address with its token in the header, with the page’s headers', async () => {
    const session = await guest(world)
    const sent = await session.post(ANSWER).expect(201)

    const read = await session.agent
      .get(ADDRESS_URL)
      .set('X-Rsvp-Token', sent.body.editToken as string)

    expect(read.status).toBe(200)
    expect(read.body).toEqual({ address: '1 rue de la Gare' })
    expect(read.headers['cache-control']).toBe('no-store')
    expect(read.headers['referrer-policy']).toBe('no-referrer')
  })

  it('refuses a "no" with 403 guestInvite.addressForReplies', async () => {
    const session = await guest(world)
    const sent = await session.post({ name: 'Paul', answer: 'no' }).expect(201)

    const read = await session.agent
      .get(ADDRESS_URL)
      .set('X-Rsvp-Token', sent.body.editToken as string)

    expect(read.status).toBe(403)
    expect(read.body.error.code).toBe('guestInvite.addressForReplies')
    expect(JSON.stringify(read.body)).not.toContain('rue de la Gare')
  })

  it('opens nothing without the header: a token in the query is not a key', async () => {
    const session = await guest(world)
    const sent = await session.post(ANSWER).expect(201)
    const token = sent.body.editToken as string

    const bare = await session.agent.get(ADDRESS_URL)
    const inQuery = await session.agent.get(`${ADDRESS_URL}?token=${token}`)

    for (const refused of [bare, inQuery]) {
      expect(refused.status).toBe(404)
      expect(refused.body.error.code).toBe('rsvp.notFound')
    }
  })

  it('gives a household that said "yes" its address by its link', async () => {
    const session = await guest(world)
    await session.agent
      .post(URL)
      .set(CSRF_HEADER, session.csrf)
      .set('X-Household-Token', LINK)
      .send({ ...ANSWER, name: 'Famille Martin' })
      .expect(201)

    const read = await session.agent.get(ADDRESS_URL).set('X-Household-Token', LINK)

    expect(read.body).toEqual({ address: '1 rue de la Gare' })
  })

  it('answers the neutral 404 of the page for a link that cannot be served', async () => {
    const read = await request(world.app).get('/api/i/ZZZZZZZZZZZZZZZZ/address')

    expect(read.status).toBe(404)
    expect(read.body.error.code).toBe('guestInvite.notAvailable')
  })
})

describe('the address a guest gives with a reply (spec 45)', () => {
  let world: World
  const ADDRESS = 'lea.martin@example.test'

  beforeEach(async () => {
    world = await buildWorld()
  })

  it('takes an address on the creation: the masked address and `sending` come back, G1 leaves, nothing else says it', async () => {
    const { post } = await guest(world)

    const response = await post({ ...ANSWER, email: ADDRESS })
    await world.receipts.idle()

    expect(response.status).toBe(201)
    expect(response.body.mail).toEqual({ masked: 'l***@example.test' })
    expect(response.body.receipt).toBe('sending')
    expect(JSON.stringify(response.body)).not.toContain(ADDRESS)
    expect(world.mailer.sent.map((mail) => mail.to)).toEqual([ADDRESS])
  })

  it('answers the honeypot like a real reply with an address, and writes and sends nothing', async () => {
    const { post } = await guest(world)

    const response = await post({ ...ANSWER, email: ADDRESS, website: 'http://spam.example' })
    await world.receipts.idle()

    expect(response.status).toBe(201)
    expect(response.body.receipt).toBe('sending')
    expect(response.body.mail).toEqual({ masked: 'l***@example.test' })
    expect(await world.contacts.countFor(LIVE)).toBe(0)
    expect(world.mailer.sent).toEqual([])
  })

  it('refuses an address that is not a text (400 request.invalid) and one that is not an address (400 rsvp.emailInvalid)', async () => {
    const { post } = await guest(world)

    const notText = await post({ ...ANSWER, email: 42 })
    const notMail = await post({ ...ANSWER, email: 'lea@localhost' })

    expect(notText.status).toBe(400)
    expect(notText.body.error.code).toBe('request.invalid')
    expect(notMail.status).toBe(400)
    expect(notMail.body.error.code).toBe('rsvp.emailInvalid')
    expect(await world.rsvps.count(LIVE)).toBe(0)
  })

  it('reads and changes the address with the reply’s token, masked every time', async () => {
    const { post, put, get } = await guest(world)
    const created = await post({ ...ANSWER, email: ADDRESS })
    const editToken = created.body.editToken as string

    const read = await get(editToken)
    const changed = await put(editToken, { ...ANSWER, email: 'autre.adresse@example.test' })
    const erased = await put(editToken, { ...ANSWER, email: null })
    const after = await get(editToken)

    expect(read.body.mail).toEqual({ masked: 'l***@example.test' })
    expect(changed.body.mail).toEqual({ masked: 'a***@example.test' })
    expect(erased.body.mail).toBeNull()
    expect(after.body.mail).toBeNull()
    expect(JSON.stringify([read.body, changed.body])).not.toMatch(/lea\.martin|autre\.adresse/)
  })

  it('refuses a fourth change of address in a day with 429 and the rule’s code', async () => {
    const { post, put } = await guest(world)
    const created = await post({ ...ANSWER })
    const editToken = created.body.editToken as string
    for (const n of [1, 2, 3]) {
      expect((await put(editToken, { ...ANSWER, email: `a${n}@example.test` })).status).toBe(200)
    }

    const fourth = await put(editToken, { ...ANSWER, email: 'a4@example.test' })

    expect(fourth.status).toBe(429)
    expect(fourth.body.error.code).toBe('rsvp.emailTooManyChanges')
  })
})

describe('POST /api/i/mail-stop/:stopToken (spec 45)', () => {
  let world: World
  const ADDRESS = 'lea.martin@example.test'
  const STOP = 'STOP-TOKEN-0001'

  beforeEach(async () => {
    world = await buildWorld()
    const { post } = await guest(world)
    await post({ ...ANSWER, email: ADDRESS })
    await world.receipts.idle()
    expect((await world.contacts.findByEmail(LIVE, ADDRESS))[0]?.stopToken).toBeDefined()
  })

  const stopTokenOfReply = async (): Promise<string> =>
    (await world.contacts.findByEmail(LIVE, ADDRESS))[0]?.stopToken ?? STOP

  it('erases the address with no cookie, no CSRF token and a JSON body, and answers 204', async () => {
    const token = await stopTokenOfReply()

    const response = await request(world.app).post(`/api/i/mail-stop/${token}`).send({})

    expect(response.status).toBe(204)
    expect(response.text).toBe('')
    expect(await world.contacts.countFor(LIVE)).toBe(0)
    expect(await world.rsvps.count(LIVE)).toBe(1)
  })

  it('takes the form a mail client posts (RFC 8058) and carries no cookie back', async () => {
    const token = await stopTokenOfReply()

    const response = await request(world.app)
      .post(`/api/i/mail-stop/${token}`)
      .type('form')
      .send('List-Unsubscribe=One-Click')

    expect(response.status).toBe(204)
    expect(response.headers['set-cookie']).toBeUndefined()
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['referrer-policy']).toBe('no-referrer')
    expect(await world.contacts.countFor(LIVE)).toBe(0)
  })

  it('answers 204 to every other token, an erased one, a malformed one and a long one, and writes nothing', async () => {
    const token = await stopTokenOfReply()
    await request(world.app).post(`/api/i/mail-stop/${token}`)

    const answers = await Promise.all(
      [token, 'unknown', 'x'.repeat(300), 'a%20b'].map((stop) =>
        request(world.app).post(`/api/i/mail-stop/${stop}`).send({}),
      ),
    )

    expect(answers.map((answer) => answer.status)).toEqual([204, 204, 204, 204])
  })

  it('answers 204 to a body it cannot read, and to one the namespace parser would have refused', async () => {
    const token = await stopTokenOfReply()

    const malformed = await request(world.app)
      .post(`/api/i/mail-stop/${token}`)
      .set('Content-Type', 'application/json')
      .send('{"List-Unsubscribe": ')
    const large = await request(world.app)
      .post(`/api/i/mail-stop/${token}`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ pad: 'x'.repeat(3_000) }))

    expect([malformed.status, large.status]).toEqual([204, 204])
    // The malformed one was not erased by it, the next clean call does the work.
    expect(await world.contacts.countFor(LIVE)).toBe(1)
  })

  it('has a budget of its own: 120 a minute per address, whatever the replies’ write limit is', async () => {
    const strict = await buildWorld({ write: 3 })

    const statuses = new Set<number>()
    for (let i = 0; i < 120; i += 1) {
      statuses.add((await request(strict.app).post('/api/i/mail-stop/unknown').send({})).status)
    }
    const flooded = await request(strict.app).post('/api/i/mail-stop/unknown').send({})

    expect([...statuses]).toEqual([204])
    expect([flooded.status, flooded.body.error.code]).toEqual([429, 'rate.limited'])
  }, 60_000)

  it('refuses a GET: a link a virus scanner follows never erases anything', async () => {
    const token = await stopTokenOfReply()

    const response = await request(world.app).get(`/api/i/mail-stop/${token}`)

    expect(response.status).not.toBe(204)
    expect(await world.contacts.countFor(LIVE)).toBe(1)
  })

  it('keeps the reply’s own routes behind the CSRF gate', async () => {
    const response = await request(world.app).post(URL).send(ANSWER)

    expect(response.status).toBe(403)
  })
})
