import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { beforeEach, describe, expect, it } from 'vitest'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'
import type { AlbumMailRound } from './albumGuestMails'

/**
 * G7, "the photos are online" (spec 45, PR 8): the gallery link mailed to the guests who asked, in the request that makes
 * the link. The link is in clear only in that request: what the budget holds is not retried, and the host is told how many
 * did not get it.
 */

const HOUR = 60 * 60 * 1000
const URL_OF_LINK = 'https://app.example.test/g/SECRET-gallery-token'

describe('G7, the gallery link mailed to the guests (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  const address = (name: string): string => `${name}@example.test`
  const reply = async (
    name: string,
    answer: 'yes' | 'maybe' | 'no' = 'yes',
    email: string | null = address(name.toLowerCase()),
  ): Promise<string> => {
    const sent = await scene.submit({
      token,
      name,
      answer,
      adults: 1,
      ...(email === null ? {} : { email }),
    })
    if (!sent.ok) throw new Error('no reply made')
    await scene.guestMail.idle()
    return sent.value.rsvp.id
  }
  const eventOf = async () => {
    const event = await scene.events.findById(WEDDING)
    if (event === null) throw new Error('no event')
    return event
  }
  const round = (over: Partial<AlbumMailRound> = {}): AlbumMailRound => ({
    galleryUrl: URL_OF_LINK,
    expiresAt: new Date(scene.clock.now().getTime() + 30 * 24 * HOUR),
    protectedByPassword: false,
    at: scene.clock.now(),
    ...over,
  })
  /** What the host's request does: plan, then start, then (in tests) wait for the attempt. */
  const mailGuests = async (over: Partial<AlbumMailRound> = {}) => {
    const planned = await scene.albumMails.plan(await eventOf(), round(over))
    planned.start()
    await scene.albumMails.idle()
    return planned.count
  }
  const albumMails = () => scene.mailer.sent.filter((mail) => mail.subject.includes('photos'))

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true, form: { maybe: true } })
    token = await scene.token()
  })

  it('writes to the yes and maybe replies that gave an address, and to nobody else', async () => {
    await reply('Léa', 'yes')
    await reply('Hugo', 'maybe')
    await reply('Inès', 'no')
    await reply('Zoé', 'yes', null)

    expect(await mailGuests()).toBe(2)

    expect(
      albumMails()
        .map((mail) => mail.to)
        .sort(),
    ).toEqual([address('hugo'), address('léa')])
  })

  it('says the link and its closing day, and nothing the host or the guest typed beyond the title', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, message: 'Apportez des gâteaux' })
    await reply('Léa')

    await mailGuests({ expiresAt: new Date('2027-01-17T10:00:00.000Z') })

    const [mail, ...others] = albumMails()
    expect(others).toEqual([])
    expect(mail?.subject).toBe('Les photos de la soirée sont en ligne')
    expect(mail?.text).toContain(URL_OF_LINK)
    expect(mail?.text).toContain('17 janvier 2027')
    expect(mail?.text).not.toContain('mot de passe')
    expect(mail?.text).not.toContain('gâteaux')
    expect(mail?.text).not.toContain('Léa')
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
  })

  it('tells a guest that a password protects the link, without giving it', async () => {
    await reply('Léa')

    await mailGuests({ protectedByPassword: true })

    expect(albumMails()[0]?.text).toContain('mot de passe')
  })

  it('never writes the link anywhere but the mail: not in the ledger, not in the log', async () => {
    await reply('Léa')
    await reply('Hugo')
    scene.mailer.failNextWith('rejected')
    await mailGuests()

    const logged = JSON.stringify(scene.logger.lines)
    expect(logged).not.toContain('SECRET-gallery-token')
    expect(logged).toContain('a guest mail was not sent')
    expect(logged).not.toContain('example.test')
    expect(JSON.stringify(scene.mailLedger.noted)).not.toContain('SECRET')
  })

  describe('who is written to, read again at the send', () => {
    it('leaves out a reply that moved to no between the plan and the send', async () => {
      const first = await scene.submit({
        token,
        name: 'Léa',
        answer: 'yes',
        adults: 1,
        email: address('lea'),
      })
      if (!first.ok) throw new Error('no reply')
      await scene.guestMail.idle()
      await reply('Hugo')
      const planned = await scene.albumMails.plan(await eventOf(), round())
      await scene.updateOwn({
        token,
        editToken: first.value.editToken,
        name: 'Léa',
        answer: 'no',
        adults: 1,
        email: address('lea'),
      })

      planned.start()
      await scene.albumMails.idle()

      expect(albumMails().map((mail) => mail.to)).toEqual([address('hugo')])
    })

    it('leaves out a guest who stopped the mails between the plan and the send', async () => {
      await reply('Léa')
      await reply('Hugo')
      const planned = await scene.albumMails.plan(await eventOf(), round())
      const [lea] = await scene.rsvps.listByEvent(WEDDING)
      const stop = lea === undefined ? null : await scene.contacts.findByRsvp(WEDDING, lea.id)
      await scene.stopMails({ stopToken: stop?.stopToken })

      planned.start()
      await scene.albumMails.idle()

      expect(albumMails()).toHaveLength(1)
    })

    it('writes once to a guest who already got an album mail, even with a second link another day', async () => {
      await reply('Léa')
      await mailGuests()
      scene.clock.advance(24 * HOUR)

      expect(await mailGuests()).toBe(0)
      expect(albumMails()).toHaveLength(1)
    })
  })

  describe('the gate', () => {
    it('writes to nobody when the invitation is cancelled', async () => {
      await reply('Léa')
      await scene.cancel({ eventId: WEDDING, actorId: OWNER })
      await scene.cancelMails.idle()

      expect(await mailGuests()).toBe(0)
      expect(albumMails()).toEqual([])
    })

    it('writes to nobody when the guests mails are switched off for the invitation', async () => {
      await reply('Léa')
      await scene.save({ eventId: WEDDING, actorId: OWNER, guestMails: false })

      expect(await mailGuests()).toBe(0)
    })

    it('writes to nobody when the box has the feature off', async () => {
      const off = await rsvpScene({ guestMails: false })

      const planned = await off.albumMails.plan(
        (await off.events.findById(WEDDING))!,
        round({ at: off.clock.now() }),
      )

      expect(planned.count).toBe(0)
    })

    it('writes to nobody, and notes nothing, when the box has no relay', async () => {
      await reply('Léa')
      Object.defineProperty(scene.mailer, 'canDeliver', { value: false })

      expect(await mailGuests()).toBe(0)
      expect(scene.mailLedger.noted.filter((n) => n.kind === 'album')).toEqual([])
    })

    it('writes to nobody when the invitation page is switched off', async () => {
      await reply('Léa')
      await scene.disable({ eventId: WEDDING, actorId: OWNER })

      expect(await mailGuests()).toBe(0)
    })

    it('writes to nobody when the event has no invitation', async () => {
      const bare = await rsvpScene({ invited: false })

      const planned = await bare.albumMails.plan(
        (await bare.events.findById(WEDDING))!,
        round({ at: bare.clock.now() }),
      )

      expect(planned.count).toBe(0)
    })
  })

  describe('the budget, by batches of ten, and no second try', () => {
    it('takes the places by batches of ten and holds what does not fit, counted as unsent', async () => {
      for (let n = 0; n < 25; n += 1) await reply('Invité' + n)
      const real = new FakeMailBudget(null, 12)
      const asked: number[] = []
      scene.mailBudget.take = async (day, n, options) => {
        asked.push(n)
        return real.take(day, n, options)
      }

      expect(await mailGuests()).toBe(25)

      expect(asked).toEqual([10, 10, 1, 1, 1])
      expect(albumMails()).toHaveLength(12)
      const told = await scene.albumMails.forecast(await eventOf(), scene.clock.now())
      expect(told).toEqual({ audience: 13, sent: 12, unsent: 13 })
    })

    it('does not retry what was held: the sweep never sends an album mail', async () => {
      await reply('Léa')
      scene.mailBudget.take = async () => false
      await mailGuests()
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)

      await scene.sweepGuestMails()

      expect(albumMails()).toEqual([])
    })

    it('reaches the held guests with a second link the same day, and never twice the others', async () => {
      await reply('Léa')
      await reply('Hugo')
      const real = new FakeMailBudget(null, 1)
      scene.mailBudget.take = (day, n, options) => real.take(day, n, options)
      await mailGuests()
      expect(albumMails()).toHaveLength(1)
      scene.mailBudget.take = async () => true

      expect(await mailGuests()).toBe(1)

      expect(
        albumMails()
          .map((mail) => mail.to)
          .sort(),
      ).toEqual([address('hugo'), address('léa')])
    })

    it('counts a mail the relay refused as unsent, and does not send it again the same day', async () => {
      await reply('Léa')
      scene.mailer.failNextWith('rejected')

      await mailGuests()

      expect(albumMails()).toEqual([])
      expect(await scene.albumMails.forecast(await eventOf(), scene.clock.now())).toEqual({
        audience: 1,
        sent: 0,
        unsent: 1,
      })
      expect(await mailGuests()).toBe(1)
      expect(albumMails()).toEqual([])
    })
  })

  describe('what the host is told', () => {
    it('gives the audience before any link exists', async () => {
      await reply('Léa')
      await reply('Hugo', 'maybe')
      await reply('Inès', 'no')

      expect(await scene.albumMails.forecast(await eventOf(), null)).toEqual({
        audience: 2,
        sent: 0,
        unsent: 0,
      })
    })

    it('says nobody when no guest left an address', async () => {
      await reply('Zoé', 'yes', null)

      expect(await scene.albumMails.forecast(await eventOf(), null)).toEqual({
        audience: 0,
        sent: 0,
        unsent: 0,
      })
    })

    it('reads the numbers of the day the link was made', async () => {
      await reply('Léa')
      const madeAt = scene.clock.now()
      await mailGuests()
      scene.clock.advance(48 * HOUR)

      expect(await scene.albumMails.forecast(await eventOf(), madeAt)).toEqual({
        audience: 0,
        sent: 1,
        unsent: 0,
      })
      expect(await scene.albumMails.forecast(await eventOf(), scene.clock.now())).toEqual({
        audience: 0,
        sent: 0,
        unsent: 0,
      })
    })
  })

  describe('an invitation without a start, and one that does not exist', () => {
    it('writes the mail all the same: it does not say when the party is', async () => {
      await reply('Léa')
      const held = await scene.invites.findByEvent(WEDDING)
      if (held === null) throw new Error('no invitation')
      await scene.invites.saveContent(
        GuestInvite.restore({ ...held.toProps(), content: { ...held.content, startsAt: null } }),
      )

      expect(await mailGuests()).toBe(1)
      expect(albumMails()).toHaveLength(1)
    })

    it('has nobody to forecast for an event with no invitation', async () => {
      const bare = await rsvpScene({ invited: false })

      expect(await bare.albumMails.forecast((await bare.events.findById(WEDDING))!, null)).toEqual({
        audience: 0,
        sent: 0,
        unsent: 0,
      })
    })
  })

  describe('a store that fails', () => {
    it('answers nobody to a plan, and zeros to a forecast', async () => {
      await reply('Léa')
      scene.rsvps.listByEvent = async () => {
        throw new Error('down')
      }

      const planned = await scene.albumMails.plan(await eventOf(), round())

      expect(planned.count).toBe(0)
      expect(await scene.albumMails.forecast(await eventOf(), null)).toEqual({
        audience: 0,
        sent: 0,
        unsent: 0,
      })
    })

    it('logs a round that throws something that is not an Error as unknown', async () => {
      await reply('Léa')
      scene.mailLedger.isSettled = async () => {
        throw 'down'
      }
      const planned = await scene.albumMails.plan(await eventOf(), round())

      planned.start()
      await scene.albumMails.idle()

      expect(scene.logger.lines.at(-1)?.context).toMatchObject({ error: 'unknown' })
    })

    it('logs a round that fails by name only, and never throws', async () => {
      await reply('Léa')
      scene.mailLedger.isSettled = async () => {
        throw new Error('db down: léa@example.test')
      }
      const planned = await scene.albumMails.plan(await eventOf(), round())

      planned.start()
      await scene.albumMails.idle()

      expect(scene.logger.messages('error')).toContain('the album mails failed')
      expect(JSON.stringify(scene.logger.lines)).not.toContain('léa@')
    })
  })
})
