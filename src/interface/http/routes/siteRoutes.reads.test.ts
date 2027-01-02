import { describe, expect, it } from 'vitest'
import { asClientId, asEventId } from '../../../domain/shared/ids'
import { AT, aClient, aGuest, aPhoto, anEvent, atPlus } from '../../../application/testing/builders'
import { CSRF_HEADER } from '../middleware/csrf'
import { ADDRESS, CONTENT, ID, aBox } from '../testing/siteBox'
import { aLiveLoad, aServerReading } from '../../../application/testing/fakeServerMonitor'
import { HARNESS_APP_VERSION } from '../testing/siteHarness'

/**
 * Ring 4. What an operator reads of the box (`GET /api/site/clients`, `/clients/:clientId/events`,
 * `/accounts`, `/audit`), through the assembled server over real storage.
 *
 * Who may call them is `siteRoutes.test.ts`'s; that none of them can carry content is
 * `siteRoutes.contentFree.test.ts`'s. What is held here is what each one **says**: the shape of
 * a row, the scoping of a client's events to that client, how a page ends, and what a malformed
 * request is told.
 */

const operatorGets = async (path: string) => {
  const { site } = await aBox()
  const caller = await site.signInAsOperator()
  return { site, response: await caller.agent.get(path) }
}

const idsOf = (rows: readonly { readonly id: string }[]): string[] => rows.map((row) => row.id)

describe('GET /api/site/clients', () => {
  it('lists every client of the box with its ceilings and what it uses, and nothing it holds', async () => {
    const { response } = await operatorGets('/api/site/clients')

    expect(response.status).toBe(200)
    expect(idsOf(response.body.items).sort()).toEqual(
      [ID.clientK, ID.clientL, ID.clientEmpty].sort(),
    )
    const camille = response.body.items.find((row: { id: string }) => row.id === ID.clientK)
    expect(camille).toEqual({
      id: ID.clientK,
      name: 'Camille et Sacha',
      signupNote: null,
      createdAt: AT.toISOString(),
      suspendedAt: null,
      purgeAfter: null,
      ceilings: {
        maxEvents: null,
        maxTotalBytes: null,
        maxEventQuotaBytes: null,
        maxRetentionDays: null,
        clipsAllowed: true,
        booksAllowed: true,
        channelsAllowed: true,
        liveAllowed: true,
        maxLiveDays: null,
        maxEventsPerPeriod: null,
        periodStartedAt: null,
      },
      eventsCreatedInPeriod: 0,
      usage: { eventCount: 1, liveEventCount: 1, memberCount: 3, usedBytes: 0, lastPhotoAt: null },
    })
    expect(response.body.next).toBeNull()
  })

  it('dates a client by when the newest photograph of its albums arrived, as an ISO instant', async () => {
    const { site } = await aBox()
    const guestId = '12121212-1212-4212-8212-121212121212'
    await site.world.addGuest(aGuest({ id: guestId, eventId: ID.eventK }))
    for (const [id, ms] of [
      ['13131313-1313-4313-8313-131313131313', 5_000],
      ['14141414-1414-4414-8414-141414141414', 9_000],
    ] as const) {
      await site.world.addPhoto(
        aPhoto({
          id,
          eventId: ID.eventK,
          author: { kind: 'guest', id: guestId },
          createdAt: atPlus(ms),
        }),
      )
    }
    const caller = await site.signInAsOperator()

    const response = await caller.agent.get('/api/site/clients')
    const rows = response.body.items as { id: string; usage: { lastPhotoAt: string | null } }[]

    expect(rows.find((row) => row.id === ID.clientK)?.usage.lastPhotoAt).toBe(
      atPlus(9_000).toISOString(),
    )
    expect(rows.find((row) => row.id === ID.clientEmpty)?.usage.lastPhotoAt).toBeNull()
  })

  it('is never kept by a cache: it moves with every upload and is nobody else’s to hold', async () => {
    const { response } = await operatorGets('/api/site/clients')

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('shows a client that is suspended as such, with the instant', async () => {
    const { site } = await aBox()
    await site.world.addClient(
      aClient({ id: '99999999-9999-4999-8999-999999999999', name: 'Gelé', suspendedAt: atPlus(5) }),
    )
    const caller = await site.signInAsOperator()

    const response = await caller.agent.get('/api/site/clients')

    const frozen = response.body.items.find(
      (row: { id: string }) => row.id === '99999999-9999-4999-8999-999999999999',
    )
    expect(frozen.suspendedAt).toBe(atPlus(5).toISOString())
  })

  it('pages with the cursor it hands out, without repeating or skipping a client, and ends with a null', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()

    const first = await caller.agent.get('/api/site/clients?limit=2')
    const second = await caller.agent.get(`/api/site/clients?limit=2&after=${first.body.next}`)

    expect(first.body.items).toHaveLength(2)
    expect(first.body.next).not.toBeNull()
    expect(second.body.items).toHaveLength(1)
    expect(second.body.next).toBeNull()
    expect([...idsOf(first.body.items), ...idsOf(second.body.items)].sort()).toEqual(
      [ID.clientK, ID.clientL, ID.clientEmpty].sort(),
    )
  })

  it('answers an empty page, and not the first one again, for a cursor that names nobody', async () => {
    const { response } = await operatorGets(
      '/api/site/clients?after=99999999-9999-4999-8999-999999999999',
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ items: [], next: null })
  })

  it.each([
    ['a page of zero', '?limit=0'],
    ['a negative page', '?limit=-1'],
    ['a page over the bound', '?limit=201'],
    ['a page that is not a number', '?limit=many'],
    ['a fractional page', '?limit=1.5'],
    ['a cursor that is not an id', '?after=client-k'],
    ['a filter this contract does not have', '?name=Camille'],
    ['a second spelling of the cursor', '?cursor=abc'],
  ])('answers 400 request.invalid for %s, and reads nothing', async (_label, query) => {
    const { response } = await operatorGets(`/api/site/clients${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('GET /api/site/clients/:clientId/events', () => {
  it('lists the client’s events as ids, statuses, dates and sizes, with no name, slug, join code or photograph', async () => {
    const { response } = await operatorGets(`/api/site/clients/${ID.clientK}/events`)

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      items: [
        {
          id: ID.eventK,
          status: 'live',
          createdAt: AT.toISOString(),
          startsAt: null,
          openedAt: AT.toISOString(),
          closedAt: null,
          quotaBytes: expect.any(Number),
          usedBytes: 0,
          photoCount: 0,
        },
      ],
      next: null,
    })
    expect(JSON.stringify(response.body)).not.toContain(CONTENT.eventName)
    expect(JSON.stringify(response.body)).not.toContain(CONTENT.slug)
    expect(JSON.stringify(response.body)).not.toContain(CONTENT.joinCode)
  })

  it('answers an empty page for a client with no event, which is not a client that does not exist', async () => {
    const { response } = await operatorGets(`/api/site/clients/${ID.clientEmpty}/events`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ items: [], next: null })
  })

  it('answers 404 client.notFound for a client that does not exist', async () => {
    const { response } = await operatorGets(
      '/api/site/clients/99999999-9999-4999-8999-999999999999/events',
    )

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('client.notFound')
  })

  it('answers 400 for an id that is not one, before any storage is asked', async () => {
    const { response } = await operatorGets('/api/site/clients/not-an-id/events')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('never lists another client’s event: tenant isolation holds for the operator’s own read model', async () => {
    const { site, response } = await operatorGets(`/api/site/clients/${ID.clientK}/events`)
    const other = await (
      await site.signInAsOperator()
    ).agent.get(`/api/site/clients/${ID.clientL}/events`)

    expect(idsOf(response.body.items)).toEqual([ID.eventK])
    expect(idsOf(other.body.items)).toEqual([ID.eventL])
  })

  it('answers an empty page, not the client’s first page, for a cursor that is another client’s event', async () => {
    const { response } = await operatorGets(
      `/api/site/clients/${ID.clientK}/events?after=${ID.eventL}`,
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ items: [], next: null })
  })

  it('answers 400 for a page outside the bound and for a key this contract does not have', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()

    const tooBig = await caller.agent.get(`/api/site/clients/${ID.clientK}/events?limit=500`)
    const unknown = await caller.agent.get(`/api/site/clients/${ID.clientK}/events?status=live`)

    expect([tooBig.status, unknown.status]).toEqual([400, 400])
  })
})

describe('GET /api/site/clients/:clientId/stats', () => {
  it('answers counts for the client and one entry per event of its page, in the declared shape', async () => {
    const { response } = await operatorGets(`/api/site/clients/${ID.clientK}/stats`)

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.totals).toEqual({
      photos: 0,
      hostPhotos: 0,
      clips: 0,
      hostClips: 0,
      clipDurationMs: 0,
      guests: 0,
      telegramGuests: 0,
      senders: 0,
      reactions: 0,
      guestLocales: null,
    })
    expect(response.body.events).toEqual([
      {
        eventId: ID.eventK,
        clips: 0,
        guests: 0,
        senders: 0,
        reactions: 0,
        peakPerMinute: 0,
        invitationLanguage: null,
        rhythmStart: null,
        rhythm: [],
      },
    ])
  })

  it('names the same events as /events for the same cursor, and none of another client', async () => {
    const { site, response } = await operatorGets(`/api/site/clients/${ID.clientK}/stats`)
    const caller = await site.signInAsOperator()
    const foreign = await caller.agent.get(
      `/api/site/clients/${ID.clientK}/stats?after=${ID.eventL}`,
    )

    expect(response.body.events.map((row: { eventId: string }) => row.eventId)).toEqual([ID.eventK])
    expect(foreign.status).toBe(200)
    expect(foreign.body.events).toEqual([])
  })

  it('answers 404 client.notFound for an unknown client and 400 for a bad id or key', async () => {
    const { site, response } = await operatorGets(
      '/api/site/clients/99999999-9999-4999-8999-999999999999/stats',
    )
    const caller = await site.signInAsOperator()
    const badId = await caller.agent.get('/api/site/clients/not-an-id/stats')
    const badKey = await caller.agent.get(`/api/site/clients/${ID.clientK}/stats?status=live`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('client.notFound')
    expect([badId.status, badKey.status]).toEqual([400, 400])
  })
})

describe('GET /api/site/accounts', () => {
  it('lists every account by address, with the clients it belongs to, and says which one operates the box', async () => {
    const { response } = await operatorGets('/api/site/accounts')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    const byAddress = Object.fromEntries(
      response.body.items.map((row: { email: string }) => [row.email, row]),
    )
    expect(Object.keys(byAddress).sort()).toEqual(Object.values(ADDRESS).sort())
    expect(byAddress[ADDRESS.operator]).toMatchObject({ siteRole: 'operator', clients: [] })
    expect(byAddress[ADDRESS.owner]).toMatchObject({
      siteRole: 'none',
      disabledAt: null,
      mustChangePassword: false,
      ownedEventCount: 1,
      clients: [{ clientId: ID.clientK, role: 'owner' }],
    })
    expect(byAddress[ADDRESS.member].clients).toEqual([{ clientId: ID.clientK, role: 'member' }])
    expect(byAddress[ADDRESS.stranger]).toMatchObject({ clients: [], ownedEventCount: 0 })
  })

  it('names no hash and no display name: a row is how the account is recognised and what it may do', async () => {
    const { response } = await operatorGets('/api/site/accounts')

    for (const row of response.body.items) {
      expect(Object.keys(row).sort()).toEqual(
        [
          'clients',
          'createdAt',
          'disabledAt',
          'email',
          'id',
          'lastLoginAt',
          'mustChangePassword',
          'ownedEventCount',
          'siteRole',
          'termsAcceptedAt',
          'termsVersion',
        ].sort(),
      )
    }
  })

  it('pages like the clients do', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()

    const first = await caller.agent.get('/api/site/accounts?limit=4')
    const second = await caller.agent.get(`/api/site/accounts?limit=4&after=${first.body.next}`)

    expect(first.body.items).toHaveLength(4)
    expect(second.body.items).toHaveLength(2)
    expect(second.body.next).toBeNull()
  })

  it.each([
    ['a page outside the bound', '?limit=0'],
    ['a filter this contract does not have', '?email=ops'],
    ['a cursor that is not an id', '?after=compte-1'],
  ])('answers 400 request.invalid for %s', async (_label, query) => {
    const { response } = await operatorGets(`/api/site/accounts${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('GET /api/site/audit', () => {
  const rename = async (
    site: Awaited<ReturnType<typeof aBox>>['site'],
    caller: Awaited<ReturnType<typeof site.signInAsOperator>>,
    clientId: string,
    name: string,
  ) =>
    caller.agent.patch(`/api/site/clients/${clientId}`).set(CSRF_HEADER, caller.csrf).send({ name })

  it('reads the whole box when no client is named, newest first: the operator’s view is unfiltered', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    await rename(site, caller, ID.clientK, 'Camille et Sacha, mariés')
    await rename(site, caller, ID.clientL, 'Fondation Bleue, 2e édition')

    const response = await caller.agent.get('/api/site/audit')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(
      response.body.items.map((entry: { action: string; clientId: string }) => [
        entry.action,
        entry.clientId,
      ]),
    ).toEqual([
      ['client.renamed', ID.clientL],
      ['client.renamed', ID.clientK],
    ])
  })

  it('names the operator behind a line, which the client’s own view never does', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    await rename(site, caller, ID.clientK, 'Camille et Sacha, mariés')

    const response = await caller.agent.get('/api/site/audit')

    expect(response.body.items[0]).toMatchObject({
      action: 'client.renamed',
      actor: { kind: 'operator', userId: ID.operator, label: null },
      subject: { type: 'client', id: ID.clientK },
      clientId: ID.clientK,
      details: {},
      at: AT.toISOString(),
    })
  })

  it('reads one client’s lines when `clientId` names it, and no other’s', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    await rename(site, caller, ID.clientK, 'Camille et Sacha, mariés')
    await rename(site, caller, ID.clientL, 'Fondation Bleue, 2e édition')

    const response = await caller.agent.get(`/api/site/audit?clientId=${ID.clientK}`)

    expect(response.body.items.map((entry: { clientId: string }) => entry.clientId)).toEqual([
      ID.clientK,
    ])
  })

  it('pages with the cursor it hands out and ends with a null', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    for (const name of ['Un', 'Deux', 'Trois']) {
      await rename(site, caller, ID.clientEmpty, `Client ${name}`)
    }

    const first = await caller.agent.get('/api/site/audit?limit=2')
    const second = await caller.agent.get(`/api/site/audit?limit=2&before=${first.body.next}`)

    expect(first.body.items).toHaveLength(2)
    expect(second.body.items).toHaveLength(1)
    expect(second.body.next).toBeNull()
    expect(first.body.items[1].seq).toBeGreaterThan(second.body.items[0].seq)
  })

  it('shows the reason an operator gave for a change of ceilings, which a client’s owner is not shown', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    await caller.agent
      .put(`/api/site/clients/${ID.clientK}/ceilings`)
      .set(CSRF_HEADER, caller.csrf)
      .send({ ceilings: { maxEvents: 3 }, reason: 'Forfait mis à jour, ticket 42' })
      .expect(200)

    const response = await caller.agent.get('/api/site/audit')

    expect(response.body.items[0].details).toMatchObject({
      reason: 'Forfait mis à jour, ticket 42',
      before: { maxEvents: null },
      after: { maxEvents: 3 },
    })
  })

  it('checks again, at the door, what an old row holds: a string that is no instant and no reason is dropped', async () => {
    const { site } = await aBox()
    const caller = await site.signInAsOperator()
    // A row written under an older allow-list can say anything: it must still be readable, and
    // what it says in text must not reach the wire.
    site.db
      .prepare(
        `INSERT INTO audit_log (at, actor_kind, action, subject_type, subject_id, client_id, details)
         VALUES (?, 'system', 'client.ceilingsChanged', 'client', ?, ?, ?)`,
      )
      .run(
        AT.toISOString(),
        ID.clientK,
        ID.clientK,
        JSON.stringify({
          count: 3,
          note: 'ne pas montrer',
          at: AT.toISOString(),
          nested: { caption: 'une légende', n: 1 },
          list: ['a'],
          reason: ' pas canonique ',
          // A sentence that would pass as a reason, but only the top of an entry may carry one.
          after: { reason: 'une phrase plausible' },
        }),
      )

    const response = await caller.agent.get('/api/site/audit')

    expect(response.body.items[0].details).toEqual({
      count: 3,
      at: AT.toISOString(),
      nested: { n: 1 },
      after: {},
    })
  })

  it.each([
    ['a page of zero', '?limit=0'],
    ['a page over the bound', '?limit=201'],
    ['a cursor of zero', '?before=0'],
    ['a client that is not an id', '?clientId=client-k'],
    ['a filter this contract does not have', '?actor=operateur'],
  ])('answers 400 request.invalid for %s', async (_label, query) => {
    const { response } = await operatorGets(`/api/site/audit${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers an empty page for a client the log has never heard of', async () => {
    const { response } = await operatorGets(
      `/api/site/audit?clientId=${asClientId('99999999-9999-4999-8999-999999999999')}`,
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ items: [], next: null })
  })
})

describe('GET /api/site/activation', () => {
  it('answers counts for the period, and the threshold the finished step used', async () => {
    const { response } = await operatorGets('/api/site/activation?period=all')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toMatchObject({
      period: 'all',
      since: null,
      finishedMinPhotos: 10,
      accounts: { created: 3, withEvent: 2 },
      events: { created: 2, withGuestPhoto: 0, finished: 0, shared: 0 },
    })
  })

  it('counts the last thirty days when no period is named, from the clock the box runs on', async () => {
    const { response } = await operatorGets('/api/site/activation')

    expect(response.status).toBe(200)
    expect(response.body.period).toBe('30d')
    expect(response.body.since).toBe(
      new Date(new Date(response.body.asOf).getTime() - 30 * 86_400_000).toISOString(),
    )
  })

  it('refuses a period it does not know, and a key it does not read', async () => {
    expect((await operatorGets('/api/site/activation?period=1y')).response.status).toBe(400)
    expect((await operatorGets('/api/site/activation?period=all&x=1')).response.status).toBe(400)
  })
})

describe('GET /api/site/stats', () => {
  it('answers the figures of the period, instants as ISO text, and never caches them', async () => {
    const { response } = await operatorGets('/api/site/stats?period=7d')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toMatchObject({
      period: '7d',
      finishedMinPhotos: 10,
      activity: { photos: 0, clips: 0, medianPhotosPerEvent: null },
    })
    expect(response.body.activity.changes).not.toBeNull()
    expect(response.body.heatmap).toHaveLength(168)
    expect(response.body.languages.guests).toBeNull()
    expect(response.body.accounts.accounts).toBeGreaterThan(0)
    expect(new Date(response.body.asOf).toISOString()).toBe(response.body.asOf)
  })

  it('has no change against a previous period for all time, and reads thirty days when none is named', async () => {
    const all = await operatorGets('/api/site/stats?period=all')
    const named = await operatorGets('/api/site/stats')

    expect(all.response.body.activity.changes).toBeNull()
    expect(all.response.body.since).toBeNull()
    expect(named.response.body.period).toBe('30d')
  })

  it('refuses a period it does not know, and a key it does not read', async () => {
    expect((await operatorGets('/api/site/stats?period=1y')).response.status).toBe(400)
    expect((await operatorGets('/api/site/stats?period=all&x=1')).response.status).toBe(400)
  })
})

describe('GET /api/site/diagnostic', () => {
  it('answers a state for each optional capability, and nothing but closed words', async () => {
    const { response } = await operatorGets('/api/site/diagnostic')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      checks: [
        { id: 'ffmpeg', state: 'ok' },
        { id: 'voice', state: 'off' },
        // supertest speaks plain http, so the request is not secure, and the harness's address is http too
        { id: 'https', state: 'missing' },
        { id: 'publicUrl', state: 'missing' },
        { id: 'microphone', state: 'ok' },
        { id: 'push', state: 'ok' },
        { id: 'mail', state: 'ok' },
        { id: 'telegram', state: 'ok' },
      ],
    })
  })
})

describe('GET /api/site/server', () => {
  it('answers the box in the closed shape, uncached, with the two versions and nothing like a path', async () => {
    const { site, response } = await operatorGets('/api/site/server')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.health).toBe('ok')
    expect(response.body.identity).toMatchObject({
      appVersion: HARNESS_APP_VERSION,
      nodeVersion: 'v22.11.0',
      cores: 4,
    })
    expect(response.body.disk.media).toEqual({
      freeBytes: 50_000_000_000,
      totalBytes: 100_000_000_000,
    })
    expect(response.body.now.photoProcessing).toEqual({ running: 1, limit: 2, waiting: 0 })
    expect(response.body.services.checks).toHaveLength(8)
    expect(response.body.diskTrend).toEqual({ days: [], growthBytesPerDay: 0, daysToFull: null })
    expect(Date.parse(response.body.identity.appStartedAt)).not.toBeNaN()
    expect(JSON.stringify(response.body)).not.toMatch(/[\\/]\w+[\\/]\w+/)
    expect(site.clock.now()).toEqual(AT)
  })

  it('says alert when the photographs disk is under the floor, and carries the server errors seen', async () => {
    const { site } = await aBox()
    site.serverMonitor.probe.reading = aServerReading({
      media: { freeBytes: 1_000_000_000, totalBytes: 100_000_000_000 },
    })
    site.serverMonitor.http.record(503, 40)
    const caller = await site.signInAsOperator()

    const response = await caller.agent.get('/api/site/server')

    expect(response.body.health).toBe('alert')
    expect(response.body.http.serverErrors24h).toBe(1)
    expect(response.body.http.lastServerErrorAt).toBe(AT.toISOString())
  })

  it('says whose each open wall is: the event’s id and date, its client, and the screens', async () => {
    const { site } = await aBox()
    const eventId = 'abababab-abab-4bab-8bab-abababababab'
    const startsAt = new Date('2026-12-17T18:00:00.000Z')
    await site.world.addEvent(
      anEvent({
        id: eventId,
        ownerId: ID.owner,
        clientId: ID.clientK,
        slug: 'mur-ouvert',
        joinCode: 'H7K2QZ',
        startsAt,
      }),
    )
    site.serverMonitor.load.load = aLiveLoad({
      streams: {
        open: 6,
        wallScreens: 2,
        walls: [{ eventId: asEventId(eventId), screens: 2 }],
      },
    })
    const caller = await site.signInAsOperator()

    const response = await caller.agent.get('/api/site/server')

    expect(response.body.now.streams).toEqual({ open: 6, wallScreens: 2 })
    expect(response.body.now.walls).toEqual([
      {
        eventId,
        clientId: ID.clientK,
        clientName: 'Camille et Sacha',
        startsAt: startsAt.toISOString(),
        screens: 2,
      },
    ])
  })

  it('refuses a parameter it does not know', async () => {
    const { response } = await operatorGets('/api/site/server?path=/data')

    expect(response.status).toBe(400)
  })
})
