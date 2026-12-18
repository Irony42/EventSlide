import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asGuestRsvpId, asShareLinkId } from '../../../domain/shared/ids'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'
import type { AlbumMailRound } from './albumGuestMails'

/**
 * G7, "the photos are online" (spec 45, PR 8): the gallery link mailed to the guests who asked, in the request that makes
 * the link. The link is in clear only in that request: what the budget holds is not retried, and the host is told how many
 * did not get it.
 */

const HOUR = 60 * 60 * 1000
const LINK = asShareLinkId('link-1')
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
    linkId: LINK,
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

  it('writes the closing day in the invitation’s zone, not in UTC', async () => {
    const held = await scene.invites.findByEvent(WEDDING)
    if (held === null) throw new Error('no invitation')
    await scene.invites.saveContent(
      GuestInvite.restore({
        ...held.toProps(),
        content: { ...held.content, timeZone: 'Asia/Tokyo' },
      }),
    )
    await reply('Léa')

    await mailGuests({ expiresAt: new Date('2027-01-17T22:30:00.000Z') })

    expect(albumMails()[0]?.text).toContain('18 janvier 2027')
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

    it('writes again to every guest with a new link, even the same day and even to those who got the old one', async () => {
      await reply('Léa')
      await reply('Hugo')
      expect(await mailGuests()).toBe(2)

      expect(await mailGuests({ linkId: asShareLinkId('link-2') })).toBe(2)

      expect(albumMails()).toHaveLength(4)
    })

    it('writes once to a guest for one link, whatever the number of rounds asked for it', async () => {
      await reply('Léa')
      await mailGuests()

      expect(await mailGuests()).toBe(0)
      expect(albumMails()).toHaveLength(1)
    })

    it('writes once to an address shared by two replies, and counts it once', async () => {
      await reply('Léa', 'yes', 'famille@example.test')
      await reply('Hugo', 'maybe', 'famille@example.test')
      await reply('Inès')

      expect(await mailGuests()).toBe(2)

      expect(
        albumMails()
          .map((mail) => mail.to)
          .sort(),
      ).toEqual(['famille@example.test', address('inès')])
    })

    it('reads the ledger once for the replies attempted, not once per guest', async () => {
      for (let n = 0; n < 4; n += 1) await reply('Invité' + n)
      let settledReads = 0
      let perGuestReads = 0
      const settledRsvps = scene.mailLedger.settledRsvps.bind(scene.mailLedger)
      scene.mailLedger.settledRsvps = async (...args) => {
        settledReads += 1
        return settledRsvps(...args)
      }
      scene.mailLedger.isSettled = async () => {
        perGuestReads += 1
        return false
      }
      scene.mailLedger.hasSentWithPrefix = async () => {
        perGuestReads += 1
        return false
      }

      await mailGuests()

      expect(settledReads).toBe(2)
      expect(perGuestReads).toBe(0)
      expect(albumMails()).toHaveLength(4)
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
      const told = await scene.albumMails.forecast(await eventOf(), LINK, true)
      expect(told).toEqual({
        audience: 25,
        round: { planned: 25, sent: 12, unsent: 13, done: true },
      })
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

    it('reaches the held guests with the next link, which is another key, and the others again too', async () => {
      await reply('Léa')
      await reply('Hugo')
      const real = new FakeMailBudget(null, 1)
      scene.mailBudget.take = (day, n, options) => real.take(day, n, options)
      await mailGuests()
      expect(albumMails()).toHaveLength(1)
      scene.mailBudget.take = async () => true

      expect(await mailGuests({ linkId: asShareLinkId('link-2') })).toBe(2)

      expect(albumMails()).toHaveLength(3)
    })

    it('counts a mail the relay refused as unsent for that link, and does not retry it for it', async () => {
      await reply('Léa')
      scene.mailer.failNextWith('rejected')

      await mailGuests()

      expect(albumMails()).toEqual([])
      expect(await scene.albumMails.forecast(await eventOf(), LINK, true)).toEqual({
        audience: 1,
        round: { planned: 1, sent: 0, unsent: 1, done: true },
      })
      expect(await mailGuests()).toBe(0)
      expect(albumMails()).toEqual([])
    })

    it('counts as planned only the guests attempted: one whose reply left meanwhile is neither sent nor unsent', async () => {
      await reply('Léa')
      const gone = await reply('Hugo')
      const planned = await scene.albumMails.plan(await eventOf(), round())
      await scene.rsvps.delete(WEDDING, asGuestRsvpId(gone))
      planned.start()
      await scene.albumMails.idle()

      expect(await scene.albumMails.forecast(await eventOf(), LINK, false)).toEqual({
        audience: 0,
        round: { planned: 1, sent: 1, unsent: 0, done: true },
      })
    })
  })

  describe('what the host is told', () => {
    it('gives the audience before any link exists, and no round', async () => {
      await reply('Léa')
      await reply('Hugo', 'maybe')
      await reply('Inès', 'no')

      expect(await scene.albumMails.forecast(await eventOf(), null, true)).toEqual({
        audience: 2,
        round: null,
      })
    })

    it('says nobody when no guest left an address', async () => {
      await reply('Zoé', 'yes', null)

      expect(await scene.albumMails.forecast(await eventOf(), null, true)).toEqual({
        audience: 0,
        round: null,
      })
    })

    it('does not work the audience out when it is not asked for', async () => {
      await reply('Léa')
      let listed = 0
      const listByEvent = scene.rsvps.listByEvent.bind(scene.rsvps)
      scene.rsvps.listByEvent = async (...args) => {
        listed += 1
        return listByEvent(...args)
      }

      expect(await scene.albumMails.forecast(await eventOf(), LINK, false)).toEqual({
        audience: 0,
        round: null,
      })
      expect(listed).toBe(0)
    })

    it('reads the round of the link asked for, whatever the day', async () => {
      await reply('Léa')
      await mailGuests()
      scene.clock.advance(48 * HOUR)

      expect(await scene.albumMails.forecast(await eventOf(), LINK, false)).toEqual({
        audience: 0,
        round: { planned: 1, sent: 1, unsent: 0, done: true },
      })
      expect(
        await scene.albumMails.forecast(await eventOf(), asShareLinkId('link-2'), false),
      ).toEqual({ audience: 0, round: null })
    })

    it('says the round is not done while it is in flight, with the guests it writes to', async () => {
      await reply('Léa')
      await reply('Hugo')
      const planned = await scene.albumMails.plan(await eventOf(), round())
      planned.start()

      expect(await scene.albumMails.forecast(await eventOf(), LINK, false)).toMatchObject({
        round: { planned: 2, done: false },
      })
      await scene.albumMails.idle()
      expect(await scene.albumMails.forecast(await eventOf(), LINK, false)).toEqual({
        audience: 0,
        round: { planned: 2, sent: 2, unsent: 0, done: true },
      })
    })
  })

  describe('one round at a time for an event', () => {
    it('takes the place at once, so a second plan back to back is busy, and a started round holds it', async () => {
      await reply('Léa')
      const event = await eventOf()

      const first = await scene.albumMails.plan(event, round())
      const second = await scene.albumMails.plan(event, round({ linkId: asShareLinkId('link-2') }))

      expect(first.busy).toBe(false)
      expect(second).toMatchObject({ busy: true, count: 0 })
      expect(scene.albumMails.busy(event.id)).toBe(true)
      first.start()
      expect(scene.albumMails.busy(event.id)).toBe(true)
      expect((await scene.albumMails.plan(event, round())).busy).toBe(true)
      await scene.albumMails.idle()
      expect(scene.albumMails.busy(event.id)).toBe(false)
      expect(albumMails()).toHaveLength(1)
    })

    it('gives the place back when the round is released, and a late release never frees another round', async () => {
      await reply('Léa')
      const event = await eventOf()
      const first = await scene.albumMails.plan(event, round())

      first.release()
      expect(scene.albumMails.busy(event.id)).toBe(false)
      const second = await scene.albumMails.plan(event, round({ linkId: asShareLinkId('link-2') }))
      first.release()

      expect(scene.albumMails.busy(event.id)).toBe(true)
      second.release()
      expect(scene.albumMails.busy(event.id)).toBe(false)
    })

    it('does not hold the place of a round that writes to nobody, and a release after a start changes nothing', async () => {
      const event = await eventOf()
      const nobody = await scene.albumMails.plan(event, round())
      expect(nobody.count).toBe(0)
      expect(scene.albumMails.busy(event.id)).toBe(false)

      await reply('Léa')
      const planned = await scene.albumMails.plan(event, round())
      planned.start()
      planned.start()
      planned.release()
      expect(scene.albumMails.busy(event.id)).toBe(true)
      await scene.albumMails.idle()
      expect(albumMails()).toHaveLength(1)
    })

    it('holds nothing for another event', async () => {
      await reply('Léa')
      await scene.albumMails.plan(await eventOf(), round())

      expect(scene.albumMails.busy(asEventId('another'))).toBe(false)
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

      expect(
        await bare.albumMails.forecast((await bare.events.findById(WEDDING))!, null, true),
      ).toEqual({ audience: 0, round: null })
    })
  })

  describe('a store that fails', () => {
    it('answers degraded to a plan, logging the code and never the link, and nothing to a forecast', async () => {
      await reply('Léa')
      scene.rsvps.listByEvent = async () => {
        throw new TypeError('down: ' + URL_OF_LINK)
      }

      const planned = await scene.albumMails.plan(await eventOf(), round())

      expect(planned).toMatchObject({ count: 0, degraded: true, busy: false })
      expect(scene.logger.messages('warn')).toContain('the album mails could not be planned')
      expect(JSON.stringify(scene.logger.lines)).not.toContain('SECRET')
      expect(scene.logger.lines.at(-1)?.context).toMatchObject({ error: 'TypeError' })
      expect(scene.albumMails.busy(WEDDING)).toBe(false)
      expect(await scene.albumMails.forecast(await eventOf(), null, true)).toEqual({
        audience: 0,
        round: null,
      })
    })

    it('logs an error that is not an Error as unknown, at warn', async () => {
      await reply('Léa')
      scene.rsvps.listByEvent = async () => {
        throw 'down'
      }

      await scene.albumMails.plan(await eventOf(), round())
      await scene.albumMails.forecast(await eventOf(), null, true)

      expect(scene.logger.lines.filter((line) => line.level === 'warn')).toHaveLength(2)
      expect(scene.logger.lines.at(-1)?.context).toMatchObject({ error: 'unknown' })
    })

    it('logs a round that throws something that is not an Error as unknown', async () => {
      await reply('Léa')
      scene.mailLedger.note = async () => {
        throw 'down'
      }
      scene.mailer.failNextWith('rejected')
      const planned = await scene.albumMails.plan(await eventOf(), round())

      planned.start()
      await scene.albumMails.idle()

      expect(scene.logger.lines.at(-1)?.context).toMatchObject({ error: 'unknown' })
      expect(scene.albumMails.busy(WEDDING)).toBe(false)
    })

    it('logs a round that fails by name only, never throws, and gives the place back', async () => {
      await reply('Léa')
      scene.mailLedger.note = async () => {
        throw new Error('db down: léa@example.test')
      }
      scene.mailer.failNextWith('rejected')
      const planned = await scene.albumMails.plan(await eventOf(), round())

      planned.start()
      await scene.albumMails.idle()

      expect(scene.logger.messages('error')).toContain('the album mails failed')
      expect(JSON.stringify(scene.logger.lines)).not.toContain('léa@')
      expect(scene.albumMails.busy(WEDDING)).toBe(false)
    })
  })
})
