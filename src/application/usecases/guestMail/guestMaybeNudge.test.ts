import { beforeEach, describe, expect, it } from 'vitest'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import { asGuestRsvpId } from '../../../domain/shared/ids'
import { OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'

/**
 * G6, "Pouvez-vous confirmer avant le ... ?" (spec 45, PR 5): the guests who said maybe are written to once, three days
 * before the deadline, while the replies are open.
 */

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const DEADLINE = '2026-12-10'
/** 10:00 in Paris, three days before the deadline day. */
const DUE = new Date('2026-12-07T09:00:00.000Z')
const ADDRESS = (name: string): string => `${name}@example.test`

describe('G6, the nudge to the maybe (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true, deadline: DEADLINE })
    token = await scene.token()
  })

  const reply = async (
    name: string,
    answer: string,
    email: string | null = ADDRESS(name.toLowerCase()),
  ): Promise<string> => {
    const sent = await scene.submit({
      token,
      name,
      answer,
      adults: 1,
      ...(email === null ? {} : { email }),
    })
    if (!sent.ok) throw new Error(`no reply made: ${sent.error.code}`)
    await scene.guestMail.idle()
    return sent.value.rsvp.id
  }
  const nudges = () => scene.mailer.sent.filter((mail) => mail.subject.startsWith('Pouvez-vous'))
  const unsent = async () => (await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails

  it('writes to the maybe who gave an address, once, and says the deadline and gives the page', async () => {
    await reply('Hugo', 'maybe')
    await reply('Lea', 'yes')
    await reply('Ines', 'no')
    await reply('Zoe', 'maybe', null)
    scene.clock.set(DUE)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 1, failed: 0 })
    const [mail, ...others] = nudges()
    expect(others).toEqual([])
    expect(mail?.to).toBe(ADDRESS('hugo'))
    expect(mail?.subject).toContain('10 décembre 2026')
    expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)

    scene.clock.advance(DAY)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(nudges()).toHaveLength(1)
  })

  it('waits for the three days: nothing the day before', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(new Date(DUE.getTime() - DAY))

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0 })

    expect(nudges()).toEqual([])
  })

  it('gives a maybe that comes in later its own nudge, and never writes twice to the same reply', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    await scene.sweepGuestMails()
    await reply('Paul', 'maybe')

    await scene.sweepGuestMails()

    expect(nudges().map((mail) => mail.to)).toEqual([ADDRESS('hugo'), ADDRESS('paul')])
  })

  it('writes to nobody whose answer changed since: the nudge is for a maybe', async () => {
    const hugo = await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    await scene.hostUpdate({
      eventId: WEDDING,
      actorId: OWNER,
      rsvpId: asGuestRsvpId(hugo),
      name: 'Hugo',
      answer: 'yes',
      adults: 1,
    })

    await scene.sweepGuestMails()

    expect(nudges()).toEqual([])
  })

  it('does nothing when no deadline was typed, or when the replies are not asked', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, deadline: null })
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, deadline: DEADLINE, enabled: false })
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(nudges()).toEqual([])
  })

  it('does nothing once the host closed the replies by hand', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    await scene.close({ eventId: WEDDING, actorId: OWNER })

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

    expect(nudges()).toEqual([])
  })

  it('does nothing when the replies are full: the maybe have no place to confirm', async () => {
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, form: { capacity: 1 } })
    await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)

    await scene.sweepGuestMails()

    expect(nudges()).toEqual([])
  })

  it('waits for the morning in the invitation’s zone, and sends then', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(new Date('2026-12-07T21:30:00.000Z'))
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

    scene.clock.set(new Date('2026-12-08T07:30:00.000Z'))
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
  })

  it('holds the mail while the gate is closed, while the page is off, and nothing is counted', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    await scene.invites.setGuestMails(WEDDING, false)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

    await scene.invites.setGuestMails(WEDDING, true)
    await scene.disable({ eventId: WEDDING, actorId: OWNER })
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    expect(await unsent()).toBe(0)
  })

  it('counts the nudges the budget kept from leaving, once the replies stopped, and says nothing more', async () => {
    await reply('Hugo', 'maybe')
    await reply('Paul', 'maybe')
    scene.clock.set(DUE)
    scene.mailBudget.take = async () => false
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, skippedBudget: 2 })

    scene.clock.set(new Date('2026-12-11T10:00:00.000Z'))
    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 0, stale: 2 })
    expect(await unsent()).toBe(2)
    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
    expect(await unsent()).toBe(2)
    expect(nudges()).toEqual([])
  })

  it('counts nothing for a maybe who could not have been nudged: replies full at the deadline, or a reply that came after it', async () => {
    await scene.saveForm({
      eventId: WEDDING,
      actorId: OWNER,
      enabled: true,
      deadline: DEADLINE,
      form: { capacity: 1 },
    })
    await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    // The replies are full: the nudge was never due.
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    scene.clock.set(new Date('2026-12-11T10:00:00.000Z'))

    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })

    expect(await unsent()).toBe(0)
    expect(nudges()).toEqual([])
  })

  it('counts a maybe who gave an address after the deadline for nothing: nobody could have nudged it', async () => {
    const after = new Date('2026-12-11T08:00:00.000Z')
    const late = aRsvp({
      id: 'late',
      eventId: WEDDING,
      answer: 'maybe',
      createdAt: after,
      updatedAt: after,
    })
    await scene.rsvps.admit(late, {
      capacity: null,
      contact: { email: ADDRESS('late'), stopToken: 'S-late' },
    })
    scene.mailLedger.withReplies({ rsvpId: late.id, eventId: WEDDING })
    scene.clock.set(new Date('2026-12-11T10:00:00.000Z'))

    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })

    expect(await unsent()).toBe(0)
  })

  it('settles and counts the missed nudges in one step: a store that fails keeps both for the next pass', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    scene.mailBudget.take = async () => false
    await scene.sweepGuestMails()
    scene.clock.set(new Date('2026-12-11T10:00:00.000Z'))
    const settle = scene.mailLedger.settleSkipped.bind(scene.mailLedger)
    scene.mailLedger.settleSkipped = async () => {
      throw new Error('disk')
    }

    expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
    expect(await unsent()).toBe(0)

    scene.mailLedger.settleSkipped = settle
    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })
    expect(await unsent()).toBe(1)
  })

  it('counts nothing after the deadline when the gate is closed, or the replies were closed by hand', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(new Date('2026-12-11T10:00:00.000Z'))
    await scene.invites.setGuestMails(WEDDING, false)
    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
    expect(await unsent()).toBe(0)

    await scene.invites.setGuestMails(WEDDING, true)
    await scene.close({ eventId: WEDDING, actorId: OWNER })
    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
    expect(await unsent()).toBe(0)
  })

  it('does not look at an event whose deadline is long past', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(new Date('2026-12-14T10:00:00.000Z'))

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 0 })
    expect(await unsent()).toBe(0)
  })

  it('counts a settings row or a schedule that vanished as nothing to do', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    const settings = scene.invites.findRsvpSettings.bind(scene.invites)
    scene.invites.findRsvpSettings = async () => null
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, failed: 0 })
    scene.invites.findRsvpSettings = settings

    const find = scene.invites.findByEvent.bind(scene.invites)
    scene.invites.findByEvent = async (eventId) => {
      const held = await find(eventId)
      return held === null
        ? null
        : GuestInvite.restore({
            ...held.toProps(),
            content: { ...held.content, timeZone: null },
          })
    }
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, failed: 0 })
    expect(nudges()).toEqual([])
  })

  it('stops the rest of the sweep when the budget is spent, and keeps the nudge for the next pass', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    const take = scene.mailBudget.take.bind(scene.mailBudget)
    scene.mailBudget.take = async () => false
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, skippedBudget: 1 })

    scene.mailBudget.take = take
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
  })

  it('counts an event it cannot read as failed and goes on', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    scene.invites.eventsWithRsvpDeadlineBetween = async () => {
      throw new Error('disk')
    }

    expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
  })

  it('counts a part that throws on one event as failed', async () => {
    await reply('Hugo', 'maybe')
    scene.clock.set(DUE)
    scene.invites.findRsvpSettings = async () => {
      throw new Error('disk')
    }

    expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
  })
})
