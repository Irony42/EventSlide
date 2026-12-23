import { beforeEach, describe, expect, it } from 'vitest'
import { MODERATOR, OWNER, WEDDING } from '../../testing/guestInviteScene'
import { rsvpScene, type RsvpScene } from '../../testing/rsvpScene'
import { makeGetEventDateNotice } from './getEventDateNotice'

describe('getEventDateNotice (spec 54)', () => {
  let scene: RsvpScene

  beforeEach(async () => {
    scene = await rsvpScene()
  })

  const notice = async (actorId = OWNER) => {
    const answered = await makeGetEventDateNotice(scene)({ eventId: WEDDING, actorId })
    return answered.ok ? answered.value : answered.error.code
  }
  const nobody = (reason: string) => ({ willMail: 0, reason })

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

  it('counts the guests another date would mail, and never names one', async () => {
    await ready()

    expect(await notice()).toEqual({ willMail: 1, reason: null })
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

  it('says so once the three change mails of the event are spent', async () => {
    await ready()
    const change = await scene.invites.findChangeState(WEDDING)
    if (change === null) throw new Error('no state')
    scene.invites.findChangeState = async () => ({
      ...change,
      changeMailsSent: 3,
      changeRoundAt: null,
    })

    expect(await notice()).toEqual(nobody('capReached'))
  })

  it('finishes a round already half sent, whatever the count', async () => {
    await ready()
    const change = await scene.invites.findChangeState(WEDDING)
    if (change === null) throw new Error('no state')
    scene.invites.findChangeState = async () => ({
      ...change,
      changeMailsSent: 3,
      changeRoundAt: new Date('2026-12-01T09:00:00Z'),
    })

    expect(await notice()).toEqual({ willMail: 1, reason: null })
  })

  it('is the host’s, not a moderator’s', async () => {
    expect(await notice(MODERATOR)).toBe('auth.forbidden')
  })
})
