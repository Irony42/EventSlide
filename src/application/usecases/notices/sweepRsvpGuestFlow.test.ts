import { describe, expect, it } from 'vitest'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS, type RsvpSettings } from '../../../domain/guestRsvps/rsvpSettings'
import type { RsvpAnswer, RsvpSource } from '../../../domain/guestRsvps/rsvp'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, aGuestInvite, anEvent, aUser } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventMailNoticeLedger } from '../../testing/fakeEventMailNoticeLedger'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestHouseholdRepository } from '../../testing/fakeGuestHouseholdRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeGuestRsvpRepository } from '../../testing/fakeGuestRsvpRepository'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { FakeMailPreferenceRepository } from '../../testing/fakeMailPreferenceRepository'
import { FakeMailer } from '../../testing/fakeMailer'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import { makeSweepRsvpNotices } from './sweepRsvpNotices'

/**
 * H1 (a place was freed while a waiting reply fits) and H2 (the first reply of a guest), spec 45, section 3.2, through the
 * sweep. The party is on 13 December at 19:00 in Paris, the places are 4, and the host and a co-host own the event.
 */

const WEDDING = asEventId('evt-wedding')
const HOST = asUserId('user-host')
const CO_HOST = asUserId('user-cohost')
const NOON_3RD = new Date('2026-12-03T12:00:00.000Z')
const HOUR = 3_600_000
const NBSP = String.fromCharCode(160)

const settings = (patch: Partial<RsvpSettings> = {}): RsvpSettings => ({
  ...DEFAULT_RSVP_SETTINGS,
  enabled: true,
  deadline: null,
  form: { ...DEFAULT_RSVP_FORM, capacity: 4 },
  ...patch,
})

interface Reply {
  readonly answer: RsvpAnswer
  readonly people: number
  readonly source?: RsvpSource
  /** Hours before the sweep. */
  readonly ago?: number
}

const build = async (
  options: {
    now?: Date
    settings?: RsvpSettings
    replies?: readonly Reply[]
    ticked?: readonly ReturnType<typeof asUserId>[]
    hostMailNotices?: boolean
    mail?: { readonly rsvp: boolean }
  } = {},
) => {
  const now = options.now ?? NOON_3RD
  const clients = new FakeClientRepository()
  const events = new FakeEventRepository({ clients })
  const users = new FakeUserRepository().seed(
    aUser({ id: HOST, email: 'hote@example.test' }),
    aUser({ id: CO_HOST, email: 'cohote@example.test' }),
  )
  const preferences = new FakeMailPreferenceRepository()
    .withUsers(HOST, CO_HOST)
    .withMembers({ eventId: WEDDING, userId: HOST }, { eventId: WEDDING, userId: CO_HOST })
  for (const userId of options.ticked ?? []) await preferences.setDigest(WEDDING, userId, true)
  if (options.mail !== undefined) await preferences.save(CO_HOST, { rsvp: options.mail.rsvp })
  const memberships = new FakeMembershipRepository({ users, mailPreferences: preferences }).seed(
    { eventId: WEDDING, userId: HOST, role: 'owner', grantedAt: AT },
    { eventId: WEDDING, userId: CO_HOST, role: 'owner', grantedAt: new Date(AT.getTime() + 1) },
  )
  const invites = new FakeGuestInviteRepository()
  const rsvps = new FakeGuestRsvpRepository()
  const households = new FakeGuestHouseholdRepository()
  const ledger = new FakeEventMailNoticeLedger().withEvents(WEDDING)
  const mailer = new FakeMailer()
  const clock = new FakeClock(now)

  events.seed(
    anEvent({ id: WEDDING, slug: 'camille-et-sacha', name: 'Camille et Sacha', status: 'live' }),
  )
  await invites.create(
    aGuestInvite({
      eventId: WEDDING,
      enabled: true,
      startsAt: '2026-12-13T18:00:00.000Z',
      timeZone: 'Europe/Paris',
    }),
  )
  const held = options.settings ?? settings()
  await invites.saveRsvpSettings(WEDDING, held)
  if (held.closedAt !== null) await invites.setRsvpClosedAt(WEDDING, held.closedAt)
  rsvps.setEventDates(WEDDING, { closedAt: null, startsAt: new Date('2026-12-13T18:00:00.000Z') })
  for (const [index, reply] of (options.replies ?? []).entries()) {
    const at = new Date(now.getTime() - (reply.ago ?? 1) * HOUR)
    rsvps.seed(
      aRsvp({
        id: `r-${index}`,
        eventId: WEDDING,
        name: 'Léa Martin',
        message: 'Merci beaucoup',
        diet: 'sans gluten',
        answer: reply.answer,
        adults: reply.people,
        kids: 0,
        source: reply.source ?? 'open',
        createdAt: at,
        updatedAt: at,
      }),
    )
  }

  const deps = {
    events,
    clients,
    invites,
    rsvps,
    households,
    memberships,
    notices: ledger,
    budget: new FakeMailBudget(null),
    mailer,
    clock,
    logger: new CapturingLogger(),
    capNoticeDays: 30,
    publicUrl: 'https://photos.example.test',
    hostMailNotices: options.hostMailNotices ?? true,
  }
  return { sweep: makeSweepRsvpNotices(deps), mailer, ledger, clock, deps, rsvps }
}

const kinds = (report: Awaited<ReturnType<Awaited<ReturnType<typeof build>>['sweep']>>) =>
  report.noticed.map((notice) => notice.kind)

/** Two people in, two places free, one waiting reply of one person that fits and one of three that does not. */
const FREED: readonly Reply[] = [
  { answer: 'yes', people: 2, ago: 100 },
  { answer: 'waitlist', people: 1, ago: 100 },
  { answer: 'waitlist', people: 3, ago: 100 },
]

const freed = (world: Awaited<ReturnType<typeof build>>) =>
  world.mailer.sent.filter((mail) => mail.subject.includes('place'))

describe('H1, a place was freed', () => {
  it('writes to the owners with three figures and the waiting list link, and no name', async () => {
    const world = await build({ replies: FREED })

    const report = await world.sweep()

    expect(kinds(report)).toEqual(['rsvpFreed'])
    expect(
      freed(world)
        .map((mail) => mail.to)
        .sort(),
    ).toEqual(['cohote@example.test', 'hote@example.test'])
    const text = freed(world)[0]?.text ?? ''
    expect(text).toContain(
      '2 places libres. 1 réponse en attente pourrait prendre une de ces places.',
    )
    expect(text).toContain(
      'https://photos.example.test/admin/events/camille-et-sacha/rsvps?tab=waitlist',
    )
    expect(text).not.toContain('Léa')
    expect(text).not.toContain('Merci')
    expect(text).not.toContain('gluten')
    expect(world.ledger.notedAt(WEDDING, 'rsvpFreed', 'freed@2/2')).toBeDefined()
  })

  it('writes once for a state: the next pass finds it noted', async () => {
    const world = await build({ replies: FREED })
    await world.sweep()

    expect(kinds(await world.sweep())).toEqual([])
    expect(freed(world)).toHaveLength(2)
  })

  it('owes nothing when no waiting reply fits in the free places, when nobody waits, or when the places are not limited', async () => {
    const tooBig = await build({
      replies: [
        { answer: 'yes', people: 2, ago: 100 },
        { answer: 'waitlist', people: 3, ago: 100 },
      ],
    })
    const nobody = await build({ replies: [{ answer: 'yes', people: 2, ago: 100 }] })
    const unlimited = await build({
      settings: settings({ form: { ...DEFAULT_RSVP_FORM, capacity: null } }),
      replies: FREED,
    })

    for (const world of [tooBig, nobody, unlimited]) {
      expect(kinds(await world.sweep())).not.toContain('rsvpFreed')
      expect(freed(world)).toEqual([])
    }
  })

  it('owes nothing once the replies are closed', async () => {
    const world = await build({
      settings: settings({ closedAt: new Date('2026-12-02T12:00:00.000Z') }),
      // A recent reply keeps the event among the candidates (the capacity list leaves a closed one out).
      replies: FREED.map((reply) => ({ ...reply, ago: 2 })),
    })

    const report = await world.sweep()

    expect(kinds(report)).toContain('rsvpFirst')
    expect(kinds(report)).not.toContain('rsvpFreed')
    expect(freed(world)).toEqual([])
  })

  it('writes at most three a event: a fourth state is not mailed', async () => {
    const world = await build({ replies: FREED })
    for (const key of ['sent@freed@4/9', 'sent@freed@3/9', 'sent@freed@1/9']) {
      await world.ledger.note(WEDDING, 'rsvpFreed', key, AT)
    }

    const report = await world.sweep()

    expect(kinds(report)).not.toContain('rsvpFreed')
    expect(freed(world)).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFreed', 'freed@2/2')).toBeUndefined()
  })

  it('writes the third and not the fourth', async () => {
    const world = await build({ replies: FREED })
    await world.ledger.note(WEDDING, 'rsvpFreed', 'sent@freed@4/9', AT)
    await world.ledger.note(WEDDING, 'rsvpFreed', 'sent@freed@3/9', AT)

    expect(kinds(await world.sweep())).toContain('rsvpFreed')
    expect(world.ledger.notedAt(WEDDING, 'rsvpFreed', 'sent@freed@2/2')).toBeDefined()
  })

  it('counts only the mails that left: states settled without one use no place', async () => {
    const world = await build({ replies: FREED })
    for (const key of ['freed@4/9', 'freed@3/9', 'freed@1/9']) {
      await world.ledger.note(WEDDING, 'rsvpFreed', key, AT)
    }

    expect(kinds(await world.sweep())).toContain('rsvpFreed')
    expect(freed(world)).toHaveLength(2)
  })

  it('notes no sent marker when the relay refused every mail', async () => {
    const world = await build({ replies: FREED })
    world.mailer.failNextWith('rejected').failNextWith('rejected')
    await world.sweep()

    expect(world.ledger.notedAt(WEDDING, 'rsvpFreed', 'sent@freed@2/2')).toBeUndefined()
  })

  it('does not write to an owner who switched the replies family off', async () => {
    const world = await build({ replies: FREED, mail: { rsvp: false } })

    await world.sweep()

    expect(freed(world).map((mail) => mail.to)).toEqual(['hote@example.test'])
  })

  it('waits for the morning, and notes nothing, at night in the zone of the invitation', async () => {
    const world = await build({ replies: FREED, now: new Date('2026-12-03T03:00:00.000Z') })

    expect(kinds(await world.sweep())).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFreed', 'freed@2/2')).toBeUndefined()
  })

  it('is not looked at when the host mail notices are off', async () => {
    const world = await build({ replies: FREED, hostMailNotices: false })

    await world.sweep()

    expect(freed(world)).toEqual([])
  })
})

describe('H2, the first reply of a guest', () => {
  const first = (world: Awaited<ReturnType<typeof build>>) =>
    world.mailer.sent.filter((mail) => mail.subject.startsWith('Première réponse'))

  it('tells the owners who did not tick the daily summary that it exists, and nobody else', async () => {
    const world = await build({
      replies: [{ answer: 'yes', people: 1, ago: 2 }],
      ticked: [HOST],
    })

    const report = await world.sweep()

    expect(kinds(report)).toEqual(['rsvpFirst'])
    expect(first(world).map((mail) => mail.to)).toEqual(['cohote@example.test'])
    const text = first(world)[0]?.text ?? ''
    expect(text).toContain(
      `Votre première réponse est arrivée pour «${NBSP}Camille et Sacha${NBSP}».`,
    )
    expect(text).toContain('/admin/events/camille-et-sacha/rsvps')
    expect(text).not.toContain('Léa')
  })

  it('writes once: the key is `first`', async () => {
    const world = await build({ replies: [{ answer: 'yes', people: 1, ago: 2 }] })
    await world.sweep()

    expect(kinds(await world.sweep())).toEqual([])
    expect(first(world)).toHaveLength(2)
    expect(world.ledger.notedAt(WEDDING, 'rsvpFirst', 'first')).toBeDefined()
  })

  it('notes it without a mail when every owner ticked the summary', async () => {
    const world = await build({
      replies: [{ answer: 'yes', people: 1, ago: 2 }],
      ticked: [HOST, CO_HOST],
    })

    const report = await world.sweep()

    expect(kinds(report)).toEqual(['rsvpFirst'])
    expect(first(world)).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFirst', 'first')).toBeDefined()
  })

  it('is not about a reply the host typed', async () => {
    const world = await build({
      replies: [{ answer: 'yes', people: 1, ago: 2, source: 'host' }],
    })

    expect(kinds(await world.sweep())).toEqual([])
    expect(first(world)).toEqual([])
  })

  it('is not looked for when the replies are old: no event is a candidate', async () => {
    const world = await build({ replies: [{ answer: 'yes', people: 1, ago: 60 }] })

    expect(kinds(await world.sweep())).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFirst', 'first')).toBeUndefined()
  })

  it('notes without a mail when the first reply is older than 48 hours and a later one just came', async () => {
    const world = await build({
      replies: [
        { answer: 'yes', people: 1, ago: 60 },
        { answer: 'yes', people: 1, ago: 1 },
      ],
    })

    const report = await world.sweep()

    expect(report.stale).toBe(1)
    expect(first(world)).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFirst', 'first')).toBeDefined()
  })

  it('is still worth sending 47 hours after the reply, and not 49', async () => {
    const soon = await build({ replies: [{ answer: 'yes', people: 1, ago: 47 }] })
    expect(kinds(await soon.sweep())).toEqual(['rsvpFirst'])
    expect(first(soon)).toHaveLength(2)

    const late = await build({
      replies: [
        { answer: 'yes', people: 1, ago: 49 },
        { answer: 'yes', people: 1, ago: 1 },
      ],
    })
    expect((await late.sweep()).stale).toBe(1)
    expect(first(late)).toEqual([])
  })

  it('is not written when the host mail notices are off', async () => {
    const world = await build({
      replies: [{ answer: 'yes', people: 1, ago: 2 }],
      hostMailNotices: false,
    })

    expect(kinds(await world.sweep())).toEqual([])
  })

  it('waits for the morning at night, and notes nothing', async () => {
    const world = await build({
      replies: [{ answer: 'yes', people: 1, ago: 2 }],
      now: new Date('2026-12-03T03:00:00.000Z'),
    })

    expect(kinds(await world.sweep())).toEqual([])
    expect(world.ledger.notedAt(WEDDING, 'rsvpFirst', 'first')).toBeUndefined()
  })
})
