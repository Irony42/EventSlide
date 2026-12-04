import { describe, expect, it } from 'vitest'
import { asEventId } from '../../../domain/shared/ids'
import { AT, aGuestInvite, aUser, aClient } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeEventMailNoticeLedger } from '../../testing/fakeEventMailNoticeLedger'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { FakeMailPreferenceRepository } from '../../testing/fakeMailPreferenceRepository'
import { FakeMailer } from '../../testing/fakeMailer'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import {
  DAY,
  HOST,
  NOW,
  OTHER_HOST,
  WEDDING,
  aCandidate,
  aStoredFeedback,
  feedbackScene,
} from '../../testing/feedbackScene'
import { makeSweepFeedbackAsks, type SweepFeedbackAsksDeps } from './sweepFeedbackAsks'

/**
 * The one mail that asks a host for their opinion (spec 43, section 3.3). It is 13:00 in Paris on Friday 4 December, the
 * wedding closed two days ago.
 */

const build = async (
  options: {
    candidates?: Parameters<typeof feedbackScene>[0]
    now?: Date
    enabled?: boolean
    hostMailNotices?: boolean
    budgetMax?: number | null
    zone?: string | null
    mailPreferences?: boolean
    clientLocale?: 'fr' | 'en'
    disabledHost?: boolean
  } = {},
) => {
  const { feedback, clock } = feedbackScene(options.candidates)
  if (options.now !== undefined) clock.set(options.now)
  const users = new FakeUserRepository().seed(
    aUser({ id: HOST, email: 'hote@example.test' }),
    aUser({ id: OTHER_HOST, email: 'autre@example.test' }),
  )
  if (options.disabledHost === true) {
    const host = await users.findById(HOST)
    if (host !== null) await users.save(host.disable(AT))
  }
  const preferences = new FakeMailPreferenceRepository().withUsers(HOST, OTHER_HOST)
  if (options.mailPreferences === false) await preferences.save(HOST, { event: false })
  const clients = new FakeClientRepository().seed(
    aClient({ id: 'client-1', locale: options.clientLocale ?? 'fr' }),
  )
  const invites = new FakeGuestInviteRepository()
  if (options.zone !== null) {
    await invites.create(
      aGuestInvite({ eventId: WEDDING, enabled: true, timeZone: options.zone ?? 'Europe/Paris' }),
    )
  }
  const ledger = new FakeEventMailNoticeLedger().withEvents(WEDDING, asEventId('evt-next'))
  const mailer = new FakeMailer()
  const logger = new CapturingLogger()
  const deps: SweepFeedbackAsksDeps = {
    feedback,
    users,
    preferences,
    clients,
    invites,
    notices: ledger,
    budget: new FakeMailBudget(options.budgetMax ?? null),
    mailer,
    clock,
    logger,
    publicUrl: 'https://photos.example.test',
    hostMailNotices: options.hostMailNotices ?? true,
    enabled: options.enabled ?? true,
  }
  return { sweep: makeSweepFeedbackAsks(deps), feedback, ledger, mailer, logger, clock, deps }
}

describe('sweepFeedbackAsks', () => {
  it('writes once to the owner of a finished evening, in the client language, and notes it first', async () => {
    const world = await build()

    const report = await world.sweep()

    expect(report).toMatchObject({ noticed: 1, sent: 1, unsent: 0, skippedBudget: 0, failed: [] })
    expect(world.mailer.sent).toHaveLength(1)
    expect(world.mailer.sent[0]?.to).toBe('hote@example.test')
    expect(world.mailer.sent[0]?.subject).toBe('Alors, cette soirée ?')
    expect(world.mailer.sent[0]?.text).toContain('« Camille et Sacha » a reçu 12 photos')
    expect(world.mailer.sent[0]?.text).toContain('https://photos.example.test/admin/feedback\n')
    expect(world.ledger.noted).toEqual([
      { eventId: WEDDING, kind: 'feedbackAsk', key: 'ask:user-host' },
    ])
    expect(await world.feedback.wasMailed(HOST)).toBe(true)
  })

  it('writes in the language of the client', async () => {
    const world = await build({ clientLocale: 'en' })

    await world.sweep()

    expect(world.mailer.sent[0]?.subject).toBe('So, how was the evening?')
  })

  it('never writes twice to an account: a second pass, and a later evening, send nothing', async () => {
    const world = await build()
    await world.sweep()

    world.clock.advance(DAY)
    world.feedback.addCandidate(
      aCandidate({
        eventId: asEventId('evt-next'),
        eventSlug: 'next',
        closedAt: new Date(world.clock.now().getTime() - 1000),
      }),
    )
    const again = await world.sweep()

    expect(again).toMatchObject({ noticed: 0, sent: 0 })
    expect(world.mailer.sent).toHaveLength(1)
  })

  it('does not write to an account that gave a feedback, said never, or is not asked about anything', async () => {
    const gave = await build()
    await gave.feedback.insert(aStoredFeedback())
    const never = await build()
    await never.feedback.saveDecision(HOST, { choice: 'never', eventId: WEDDING, decidedAt: NOW })
    const nothing = await build({ candidates: [aCandidate({ guestPhotoCount: 3 })] })

    for (const world of [gave, never, nothing]) {
      expect(await world.sweep()).toMatchObject({ noticed: 0, sent: 0 })
    }
  })

  it('writes to every owner once, each about their own evening', async () => {
    const world = await build({
      candidates: [
        aCandidate(),
        aCandidate({ userId: OTHER_HOST, eventId: asEventId('evt-next'), eventSlug: 'next' }),
      ],
    })

    const report = await world.sweep()

    expect(report.noticed).toBe(2)
    expect(world.mailer.sent.map((mail) => mail.to).sort()).toEqual([
      'autre@example.test',
      'hote@example.test',
    ])
  })

  it('writes after "later" only for an evening that finished after the decision, still once', async () => {
    const world = await build()
    await world.feedback.saveDecision(HOST, {
      choice: 'later',
      eventId: WEDDING,
      decidedAt: new Date(NOW.getTime() - DAY),
    })
    expect(await world.sweep()).toMatchObject({ sent: 0 })

    world.feedback.addCandidate(
      aCandidate({
        eventId: asEventId('evt-next'),
        eventSlug: 'next',
        closedAt: new Date(NOW.getTime() - 3_600_000),
      }),
    )
    expect(await world.sweep()).toMatchObject({ sent: 1 })
  })

  it('notes without writing when the owner switched the event family off, and does not ask again', async () => {
    const world = await build({ mailPreferences: false })

    const report = await world.sweep()

    expect(report).toMatchObject({ noticed: 1, sent: 0 })
    expect(world.mailer.sent).toEqual([])
    expect(await world.feedback.wasMailed(HOST)).toBe(true)
  })

  it('waits for the night to end, and writes at the next pass', async () => {
    const world = await build({ now: new Date('2026-12-04T03:00:00.000Z') })
    world.feedback.addCandidate(aCandidate({ closedAt: new Date('2026-12-02T12:00:00.000Z') }))

    expect(await world.sweep()).toMatchObject({ noticed: 0, sent: 0 })
    expect(await world.feedback.wasMailed(HOST)).toBe(false)

    world.clock.set(NOW)
    expect(await world.sweep()).toMatchObject({ noticed: 1, sent: 1 })
  })

  it('holds back what the day budget refuses, without noting it', async () => {
    const world = await build({ budgetMax: 0 })

    const report = await world.sweep()

    expect(report).toMatchObject({ noticed: 0, sent: 0, skippedBudget: 1 })
    expect(world.ledger.noted).toEqual([])
    expect(await world.feedback.wasMailed(HOST)).toBe(false)
  })

  it('notes an evening whose offer ran out exactly now without writing about it', async () => {
    const world = await build({
      candidates: [aCandidate({ closedAt: new Date(NOW.getTime() - 60 * DAY) })],
    })

    const report = await world.sweep()

    expect(report).toMatchObject({ noticed: 1, sent: 0 })
  })

  it('finds the notice already noted by another pass, and only notes the account', async () => {
    const world = await build()
    await world.ledger.note(WEDDING, 'feedbackAsk', 'ask:user-host', NOW)

    const report = await world.sweep()

    expect(report).toMatchObject({ noticed: 0, sent: 0 })
    expect(world.mailer.sent).toEqual([])
    expect(await world.feedback.wasMailed(HOST)).toBe(true)
  })

  it('skips a disabled or unknown account', async () => {
    const disabled = await build({ disabledHost: true })
    const unknown = await build({ candidates: [aCandidate({ userId: asUserIdLike('ghost') })] })

    expect(await disabled.sweep()).toMatchObject({ noticed: 0, sent: 0 })
    expect(await unknown.sweep()).toMatchObject({ noticed: 0, sent: 0 })
  })

  it('writes with no invitation (UTC quiet hours) and with no client row (the default language)', async () => {
    const noInvite = await build({ zone: null })
    const noClient = await build()
    noClient.deps.clients.findById = async () => null

    expect(await noInvite.sweep()).toMatchObject({ sent: 1 })
    expect(await makeSweepFeedbackAsks(noClient.deps)()).toMatchObject({ sent: 1 })
  })

  it('sends and notes nothing when the setting, the notices or the relay is off', async () => {
    const off = await build({ enabled: false })
    const noNotices = await build({ hostMailNotices: false })
    const noRelay = await build()
    const quiet = makeSweepFeedbackAsks({
      ...noRelay.deps,
      mailer: { canDeliver: false, send: noRelay.mailer.send.bind(noRelay.mailer) },
    })

    expect(await off.sweep()).toMatchObject({ noticed: 0, sent: 0 })
    expect(await noNotices.sweep()).toMatchObject({ noticed: 0, sent: 0 })
    expect(await quiet()).toMatchObject({ noticed: 0, sent: 0 })
    expect(
      off.ledger.noted.length + noNotices.ledger.noted.length + noRelay.ledger.noted.length,
    ).toBe(0)
  })

  it('reports an account it could not examine, and goes on', async () => {
    const world = await build({
      candidates: [
        aCandidate({ userId: OTHER_HOST, eventId: asEventId('evt-next'), eventSlug: 'next' }),
        aCandidate(),
      ],
    })
    const original = world.deps.users.findById.bind(world.deps.users)
    world.deps.users.findById = async (id) => {
      if (id === OTHER_HOST) throw new Error('disk')
      return original(id)
    }

    const report = await world.sweep()

    expect(report.failed).toEqual([OTHER_HOST])
    expect(report.noticed).toBe(1)
    expect(world.logger.find('a feedback ask could not be examined')).toBeDefined()
  })

  it('names a failure that is not an Error as unknown', async () => {
    const world = await build()
    world.deps.users.findById = async () => {
      throw 'boom'
    }

    await world.sweep()

    expect(world.logger.find('a feedback ask could not be examined')?.context).toEqual({
      error: 'unknown',
    })
  })

  it('reports nothing when the evenings cannot be listed', async () => {
    const world = await build()
    world.deps.feedback.listCandidates = async () => {
      throw new Error('disk')
    }

    expect(await world.sweep()).toMatchObject({ noticed: 0, failed: [] })
    expect(world.logger.find('feedback asks could not list the evenings')).toBeDefined()
  })

  it('logs a failure that is not an Error without a message', async () => {
    const world = await build()
    world.deps.feedback.listCandidates = async () => {
      throw 'boom'
    }

    await world.sweep()

    expect(world.logger.find('feedback asks could not list the evenings')?.context).toEqual({
      error: 'unknown',
    })
  })
})

function asUserIdLike(value: string): typeof HOST {
  return value as typeof HOST
}
