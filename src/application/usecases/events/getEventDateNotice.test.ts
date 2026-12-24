import { beforeEach, describe, expect, it } from 'vitest'
import { MODERATOR, OWNER, PARTY, WEDDING } from '../../testing/guestInviteScene'
import { rsvpScene, type RsvpScene } from '../../testing/rsvpScene'
import { makeGetEventDateNotice } from './getEventDateNotice'

const HOUR = 60 * 60 * 1000
/** Noon in Paris, long before the party: no night to wait out. */
const NOON = new Date('2026-06-20T10:00:00Z')
const OTHER_DAY = '2026-12-20T18:00:00Z'

describe('getEventDateNotice (spec 54)', () => {
  let scene: RsvpScene

  beforeEach(async () => {
    scene = await rsvpScene()
    scene.clock.set(NOON)
  })

  const notice = async (
    startsAt: string | null = OTHER_DAY,
    { actorId = OWNER, startTimeKnown = true } = {},
  ) => {
    const answered = await makeGetEventDateNotice(scene)({
      eventId: WEDDING,
      actorId,
      startsAt,
      startTimeKnown,
      timeZone: startsAt === null ? null : PARTY.timeZone,
    })
    return answered.ok ? answered.value : answered.error.code
  }
  const nobody = (reason: string) => ({ willMail: 0, reason, sendsAt: null })
  const one = { willMail: 1, reason: null, sendsAt: null }

  /** The invitation on, replies asked, and one reply with its address unless `email` says otherwise. */
  const ready = async (email: string | null = 'lea@example.test'): Promise<void> => {
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    const sent = await scene.submit({
      token: await scene.token(),
      name: 'Léa',
      answer: 'yes',
      adults: 1,
      ...(email === null ? {} : { email }),
    })
    if (!sent.ok) throw new Error(sent.error.code)
    await scene.guestMail.idle()
  }

  const changeState = async (patch: Record<string, unknown>): Promise<void> => {
    const state = await scene.invites.findChangeState(WEDDING)
    if (state === null) throw new Error('no state')
    scene.invites.findChangeState = async () => ({ ...state, ...patch })
  }

  it('counts the guests another date would mail, and never names one', async () => {
    await ready()

    expect(await notice()).toEqual(one)
  })

  it('says why nobody would be mailed', async () => {
    expect(await notice()).toEqual(nobody('inviteOff'))
    await ready(null)
    expect(await notice()).toEqual(nobody('noAddress'))
    await scene.invites.setGuestMails(WEDDING, false)
    expect(await notice()).toEqual(nobody('mailsOff'))
    await scene.cancel({ eventId: WEDDING, actorId: OWNER })
    expect(await notice()).toEqual(nobody('cancelled'))
    Object.defineProperty(scene.mailer, 'canDeliver', { value: false })
    expect(await notice()).toEqual(nobody('noRelay'))
  })

  it('announces nobody for the hour put back after it was taken away', async () => {
    await ready()
    const removed = await scene.setDate({
      eventId: WEDDING,
      actorId: OWNER,
      startsAt: PARTY.startsAt,
      startTimeKnown: false,
      timeZone: PARTY.timeZone,
      endsAt: null,
    })
    if (!removed.ok) throw new Error(removed.error.code)

    expect(await notice(PARTY.startsAt)).toEqual(nobody('unchanged'))
  })

  it('says before the press that an invitation switched on cannot lose its date', async () => {
    await ready()

    expect(await notice(null)).toEqual(nobody('needsDate'))
  })

  it('says so once the three change mails of the event are spent', async () => {
    await ready()
    await changeState({ changeMailsSent: 3, changeRoundAt: null })

    expect(await notice()).toEqual(nobody('capReached'))
  })

  it('finishes a round already half sent, whatever the count and the day’s gap', async () => {
    await ready()
    await changeState({
      changeMailsSent: 3,
      changeRoundAt: new Date(NOON.getTime() - HOUR),
      lastChangeMailAt: new Date(NOON.getTime() - HOUR),
    })

    expect(await notice()).toEqual(one)
  })

  it('announces nothing for a date put back to what the guests were told', async () => {
    await ready()
    await scene.setDate({
      eventId: WEDDING,
      actorId: OWNER,
      startsAt: OTHER_DAY,
      startTimeKnown: true,
      timeZone: PARTY.timeZone,
      endsAt: null,
    })

    expect(await notice(PARTY.startsAt)).toEqual(nobody('unchanged'))
  })

  it('still announces a change that is pending when the date is saved as it stands', async () => {
    await ready()
    await scene.setDate({
      eventId: WEDDING,
      actorId: OWNER,
      startsAt: OTHER_DAY,
      startTimeKnown: true,
      timeZone: PARTY.timeZone,
      endsAt: null,
    })
    scene.clock.advance(HOUR)

    // The mail leaves two hours after the change, so one hour from now.
    expect(await notice()).toEqual({
      willMail: 1,
      reason: null,
      sendsAt: new Date(NOON.getTime() + 2 * HOUR),
    })
  })

  it('waits the day’s gap after the last change mail, and says from when', async () => {
    await ready()
    await changeState({ changeMailsSent: 1, lastChangeMailAt: new Date(NOON.getTime() - HOUR) })

    expect(await notice()).toEqual({
      willMail: 1,
      reason: null,
      sendsAt: new Date(NOON.getTime() + 23 * HOUR),
    })
  })

  it('waits out the night of the venue', async () => {
    await ready()
    // 20:00 in Paris: two hours later it is night, until 08:00.
    scene.clock.set(new Date('2026-06-20T18:00:00Z'))

    expect(await notice()).toEqual({
      willMail: 1,
      reason: null,
      sendsAt: new Date('2026-06-21T06:00:00Z'),
    })
  })

  it('says nobody is told of a start already behind', async () => {
    await ready()

    expect(await notice('2026-06-19T18:00:00Z')).toEqual(nobody('past'))
  })

  it('says nobody is told when the evening begins before the mail could leave', async () => {
    await ready()

    expect(await notice(new Date(NOON.getTime() + HOUR).toISOString())).toEqual(nobody('tooClose'))
    expect(await notice(new Date(NOON.getTime() + 2 * HOUR).toISOString())).toEqual(
      nobody('tooClose'),
    )
    expect(await notice(new Date(NOON.getTime() + 3 * HOUR).toISOString())).toEqual(one)
    // In the night the mail is held to the morning, past this start.
    scene.clock.set(new Date('2026-06-20T18:00:00Z'))
    expect(await notice('2026-06-21T05:00:00Z')).toEqual(nobody('tooClose'))
  })

  it('refuses a date it cannot read, with the code of the save', async () => {
    expect(await notice('next week')).toBe('guestInvite.startsAtInvalid')
  })

  it('is the host’s, not a moderator’s', async () => {
    expect(await notice(OTHER_DAY, { actorId: MODERATOR })).toBe('auth.forbidden')
  })
})
