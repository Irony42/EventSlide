import { beforeEach, describe, expect, it } from 'vitest'
import { asGuestRsvpId } from '../../../domain/shared/ids'
import type { PromotionTimer } from './promoteGuestMail'
import { aGuestInvite } from '../../testing/builders'
import { OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'

/**
 * G3, "Place confirmée" and the queue that carries it (spec 45, PR 4): the host moves a reply from the waiting list to `yes`,
 * the guest who gave an address is told, and what the budget refused is replayed by the sweep while it is valid.
 */

const ADDRESS = 'hugo.durand@example.test'
const HOUR = 60 * 60 * 1000
const START = new Date('2026-12-13T18:00:00.000Z')

describe('G3, the promotion from the waiting list (spec 45)', () => {
  let scene: RsvpScene
  let token: string
  let waiting: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({
      eventId: WEDDING,
      actorId: OWNER,
      enabled: true,
      form: { capacity: 1 },
    })
    token = await scene.token()
    await scene.submit({ token, name: 'Léa Martin', answer: 'yes', adults: 1 })
    waiting = await reply('Hugo Durand', ADDRESS)
  })

  /** A reply that lands on the waiting list (the one place is taken). Its id. */
  const reply = async (name: string, email: string | undefined): Promise<string> => {
    const sent = await scene.submit({
      token,
      name,
      answer: 'yes',
      adults: 1,
      ...(email === undefined ? {} : { email }),
    })
    if (!sent.ok) throw new Error('no reply made')
    await scene.guestMail.idle()
    return sent.value.rsvp.id
  }
  const send = (id: string, answer: string) =>
    scene.hostUpdate({
      eventId: WEDDING,
      actorId: OWNER,
      rsvpId: asGuestRsvpId(id),
      name: 'Hugo Durand',
      answer,
      adults: 1,
    })
  const promote = (id = waiting) => send(id, 'yes')
  const placeMails = () => scene.mailer.sent.filter((mail) => mail.subject.startsWith('Une place'))
  const keyOf = async (id: string): Promise<string> =>
    `promoted@${(await scene.rsvps.findById(WEDDING, asGuestRsvpId(id)))?.updatedAt.toISOString()}`

  it('mails the promoted guest once, with the page and the stop links and nothing the guest typed', async () => {
    const promoted = await promote()

    expect(promoted.ok && promoted.value.guestMail).toBe('sent')
    expect(promoted.ok && promoted.value.rsvp.answer).toBe('yes')
    const [mail, ...others] = placeMails()
    expect(others).toEqual([])
    expect(mail?.to).toBe(ADDRESS)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
    expect(mail?.text).not.toContain('Hugo')
    expect(
      await scene.mailLedger.hasSent(asGuestRsvpId(waiting), 'promoted', await keyOf(waiting)),
    ).toBe(true)
  })

  it('writes to the promoted guest only: not the guest who was already in', async () => {
    await promote()

    expect(placeMails().map((mail) => mail.to)).toEqual([ADDRESS])
  })

  it('says nothing for a reply without an address', async () => {
    const quiet = await reply('Inès Bernard', undefined)

    const promoted = await promote(quiet)

    expect(promoted.ok && promoted.value.guestMail).toBe('none')
    expect(promoted.ok && 'guestMail' in promoted.value).toBe(true)
    expect(placeMails()).toEqual([])
  })

  it('mails on waitlist to yes only: not a reply kept on the list, not a yes corrected', async () => {
    const kept = await send(waiting, 'waitlist')
    expect(kept.ok && kept.value.guestMail).toBe('none')

    await promote()
    expect(placeMails()).toHaveLength(1)
    scene.clock.advance(1000)
    const corrected = await promote()
    expect(corrected.ok && corrected.value.guestMail).toBe('none')
    expect(placeMails()).toHaveLength(1)
  })

  it('holds the mail when the day budget refuses it, and the sweep sends it once the budget lets it', async () => {
    const take = scene.mailBudget.take.bind(scene.mailBudget)
    scene.mailBudget.take = async () => false

    const promoted = await promote()

    expect(promoted.ok && promoted.value.guestMail).toBe('held')
    expect(placeMails()).toEqual([])
    // Held, not lost: by day the budget still refuses, and the row stays.
    scene.clock.advance(9 * HOUR)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, skippedBudget: 1 })

    scene.mailBudget.take = take
    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ noticed: 1, sent: 1, skippedBudget: 0 })
    expect(placeMails()).toHaveLength(1)
    expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    expect(placeMails()).toHaveLength(1)
  })

  it('does not replay in the quiet hours of the invitation, and does from 08:00 its time', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    // The scene's clock stands at 23:00 in Paris.
    expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    expect(placeMails()).toEqual([])

    scene.clock.advance(9 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
  })

  it('stops being worth sending 72 hours after the promotion', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(72 * HOUR + 1)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 0, stale: 1 })
    expect(placeMails()).toEqual([])
    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
  })

  it('counts the promotion mail the budget held until it went stale, for the host, once', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.clock.advance(72 * HOUR + 1)

    await scene.sweepGuestMails()

    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
    await scene.sweepGuestMails()
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
  })

  it('is not worth sending at the very instant the 72 hours end', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(72 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
    expect(placeMails()).toEqual([])
  })

  it('is not sent once the host moved the start of the party before now, whatever the deadline queued', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(9 * HOUR)
    const held = await scene.invites.findByEvent(WEDDING)
    if (held === null) throw new Error('no invitation')
    const moved = held.withContent({ startsAt: '2026-06-20T20:00:00Z' }, scene.clock.now())
    if (!moved.ok) throw new Error('not moved')
    await scene.invites.saveContent(moved.value)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
    expect(placeMails()).toEqual([])
  })

  it('is never worth sending after the start of the party', async () => {
    scene.clock.set(new Date(START.getTime() - 2 * HOUR))
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(3 * HOUR)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 0, stale: 1 })
    expect(placeMails()).toEqual([])
  })

  it('counts a held mail the start of the party made stale, once, as an expired one is', async () => {
    scene.clock.set(new Date(START.getTime() - 2 * HOUR))
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(3 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
    await scene.sweepGuestMails()
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
  })

  it('counts nothing for a mail that expired while the mails were switched off, or whose guest stopped them', async () => {
    const other = await reply('Paula', 'paula@example.test')
    scene.mailBudget.take = async () => false
    await promote()
    await promote(other)
    await scene.invites.setGuestMails(WEDDING, false)
    scene.clock.advance(72 * HOUR + 1)

    expect(await scene.sweepGuestMails()).toMatchObject({ stale: 2 })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)

    // Switched on again, a guest who stopped the mails: the row went stale, there is nobody to tell.
    await scene.invites.setGuestMails(WEDDING, true)
    scene.clock.set(new Date(START.getTime() - 2 * HOUR))
    const third = await reply('Zoe', 'zoe@example.test')
    await promote(third)
    await scene.contacts.remove(WEDDING, asGuestRsvpId(third))
    scene.clock.advance(3 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
  })

  describe('a held mail the sweep finds no longer worth sending before its deadline', () => {
    /** The host moves the start before now: the queued mail is stale, its deadline not yet reached. */
    const startMovedBack = async (): Promise<void> => {
      scene.clock.advance(9 * HOUR)
      const held = await scene.invites.findByEvent(WEDDING)
      if (held === null) throw new Error('no invitation')
      const moved = held.withContent({ startsAt: '2026-06-20T20:00:00Z' }, scene.clock.now())
      if (!moved.ok) throw new Error('not moved')
      await scene.invites.saveContent(moved.value)
    }
    const unsent = async () => (await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails

    it('is counted when it was wanted', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      await startMovedBack()

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })

      expect(await unsent()).toBe(1)
    })

    it('is not counted when the guest stopped the mails since', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      await scene.contacts.remove(WEDDING, asGuestRsvpId(waiting))
      await startMovedBack()

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })

      expect(await unsent()).toBe(0)
    })

    it('is counted when the page lost its start date and the mails are on', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      await scene.invites.saveContent(aGuestInvite({ eventId: WEDDING }))

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })

      expect(await unsent()).toBe(1)
    })

    it('is not counted when the page lost its start date and the mails are switched off', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      await scene.invites.setGuestMails(WEDDING, false)
      await scene.invites.saveContent(aGuestInvite({ eventId: WEDDING }))

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })

      expect(await unsent()).toBe(0)
    })
  })

  it('goes on replaying the queue when the expired mails of an event cannot be settled', async () => {
    scene.clock.set(new Date('2026-12-05T22:00:00.000Z'))
    scene.mailBudget.take = async () => false
    await promote()
    scene.clock.advance(81 * HOUR)
    const fresh = await reply('Paula', 'paula@example.test')
    await promote(fresh)
    scene.mailBudget.take = async () => true
    const settle = scene.mailLedger.settleSkipped.bind(scene.mailLedger)
    let failures = 1
    scene.mailLedger.settleSkipped = async (...args) => {
      if (failures-- > 0) throw new Error('disk')
      return settle(...args)
    }

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ failed: 1, sent: 1 })
    expect(placeMails()).toHaveLength(1)
    // Back on the next pass: the expired mail is settled and counted.
    expect(await scene.sweepGuestMails()).toMatchObject({ failed: 0, stale: 1 })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
  })

  it('does not send a mail the start of the party made stale between the sweep and the send', async () => {
    scene.clock.set(new Date(START.getTime() - 1000))
    // A mail queued with a deadline the party's start is beyond: the start still ends it.
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(1000)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(placeMails()).toEqual([])
  })

  it('answers unsent when the relay refuses, and does not retry it', async () => {
    scene.mailer.failNextWith('rejected')

    const promoted = await promote()

    expect(promoted.ok && promoted.value.guestMail).toBe('unsent')
    scene.clock.advance(9 * HOUR)
    expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    expect(placeMails()).toEqual([])
  })

  it('writes nothing, and says nothing, when the invitation does not mail any more', async () => {
    await scene.invites.setGuestMails(WEDDING, false)

    const promoted = await promote()

    expect(promoted.ok && promoted.value.guestMail).toBe('none')
    expect(placeMails()).toEqual([])
  })

  it('writes nothing for a guest who stopped between the promotion and the sweep', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    await scene.contacts.remove(WEDDING, asGuestRsvpId(waiting))
    scene.clock.advance(9 * HOUR)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 0 })
    expect(placeMails()).toEqual([])
  })

  it('writes nothing for a reply that went back to a no before the sweep', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    await send(waiting, 'no')
    scene.clock.advance(9 * HOUR)

    await scene.sweepGuestMails()

    expect(placeMails()).toEqual([])
  })

  it('is sent once whoever gets there first: the request and a sweep that overlap', async () => {
    scene.mailBudget.take = async () => false
    await promote()
    scene.mailBudget.take = async () => true
    scene.clock.advance(9 * HOUR)

    await Promise.all([scene.sweepGuestMails(), scene.sweepGuestMails()])

    expect(placeMails()).toHaveLength(1)
  })

  it('is not queued without a relay: nothing is noted, no row waits for the day one is set', async () => {
    const bare = await rsvpScene()
    expect(bare.mailer.canDeliver).toBe(true)
    // A box that never had a relay has no address to write to: the sweep has nothing to replay.
    expect(await bare.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, failed: 0 })
  })

  describe('a promotion, a demotion and a promotion again', () => {
    /** A guest who changes their reply and no longer fits goes back to the list: the host cannot do it. */
    const demote = async (): Promise<void> => {
      const held = await scene.rsvps.findById(WEDDING, asGuestRsvpId(waiting))
      if (held === null) throw new Error('no reply')
      await scene.rsvps.update(
        held.withReply(
          {
            name: held.name,
            answer: 'waitlist',
            adults: held.adults,
            kids: held.kids,
            diet: held.diet,
            message: held.message,
            extras: held.details,
          },
          scene.clock.now(),
        ),
      )
    }

    it('settles the mail still waiting for the first round: one "place confirmed" per reply', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      await demote()
      scene.clock.advance(1000)
      await promote()
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(placeMails()).toHaveLength(1)
    })

    it('queues no second mail once one was sent for this reply', async () => {
      await promote()
      await demote()
      scene.clock.advance(1000)

      const again = await promote()

      expect(again.ok && again.value.guestMail).toBe('none')
      expect(placeMails()).toHaveLength(1)
      scene.clock.advance(9 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    })
  })

  describe('a store that fails before the claim', () => {
    it('answers held, not unsent, and the sweep sends the mail once', async () => {
      const take = scene.mailThrottle.take.bind(scene.mailThrottle)
      let thrown = false
      scene.mailThrottle.take = async (...args: Parameters<typeof take>) => {
        if (!thrown) {
          thrown = true
          throw new TypeError('database is locked')
        }
        return take(...args)
      }

      const promoted = await promote()

      expect(promoted.ok && promoted.value.guestMail).toBe('held')
      expect(placeMails()).toEqual([])
      scene.clock.advance(9 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(placeMails()).toHaveLength(1)
    })

    it('counts it as failed in the sweep and keeps the row queued', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)
      const take = scene.mailThrottle.take.bind(scene.mailThrottle)
      scene.mailThrottle.take = async () => {
        throw new TypeError('database is locked')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1, sent: 0, noticed: 0 })
      scene.mailThrottle.take = take
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })
  })

  describe('a queue longer than a page', () => {
    it('sends a mail that stands behind a hundred rows that cannot go', async () => {
      scene.mailBudget.take = async () => false
      await promote()
      scene.mailBudget.take = async () => true
      // A hundred rows of a kind the queue cannot write yet, due before the promotion's 72 hours: they stay at the head of every
      // page, and the promotion stands behind them.
      const base = scene.clock.now().getTime() + 20 * HOUR
      for (let i = 0; i < 100; i += 1) {
        await scene.mailLedger.enqueue(
          asGuestRsvpId(waiting),
          WEDDING,
          'changed',
          `changed@${i}`,
          new Date(base + i * 1000),
        )
      }
      scene.clock.advance(9 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1, failed: 0 })
      expect(placeMails()).toHaveLength(1)
    })
  })

  describe('the queue and its failures', () => {
    const hold = async (): Promise<void> => {
      scene.mailBudget.take = async () => false
      await promote()
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)
    }

    it('counts a refusal of the relay as unsent and does not try again', async () => {
      await hold()
      scene.mailer.failNextWith('rejected')

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 1, sent: 0, unsent: 1 })
      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, unsent: 0 })
    })

    it('settles, without a mail, a queued mail whose invitation stopped mailing', async () => {
      await hold()
      await scene.invites.setGuestMails(WEDDING, false)

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 1, sent: 0, unsent: 0 })
      await scene.invites.setGuestMails(WEDDING, true)
      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
      expect(placeMails()).toEqual([])
    })

    it('does nothing, and notes nothing, without a relay', async () => {
      await hold()
      Object.defineProperty(scene.mailer, 'canDeliver', { value: false })

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, stale: 0 })
      Object.defineProperty(scene.mailer, 'canDeliver', { value: true })
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('does not queue a promotion without a relay, nor for a party with no start', async () => {
      Object.defineProperty(scene.mailer, 'canDeliver', { value: false })
      const bare = await promote()
      expect(bare.ok && bare.value.guestMail).toBe('none')
      Object.defineProperty(scene.mailer, 'canDeliver', { value: true })

      const second = await reply('Inès Bernard', 'ines@example.test')
      await scene.invites.saveContent(aGuestInvite({ eventId: WEDDING }))
      const noStart = await promote(second)

      expect(noStart.ok && noStart.value.guestMail).toBe('none')
      expect(placeMails()).toEqual([])
    })

    it('leaves alone a queued mail of a kind it cannot write yet', async () => {
      await scene.mailLedger.enqueue(
        asGuestRsvpId(waiting),
        WEDDING,
        'changed',
        'changed@x',
        new Date(START.getTime()),
      )

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, failed: 0 })
      expect(placeMails()).toEqual([])
    })

    it('holds a mail the guest ceilings refuse, like the budget, and keeps it queued', async () => {
      await hold()
      scene.mailThrottle.take = async () => false

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, skippedBudget: 1 })
      scene.mailThrottle.take = async () => true
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('stops asking at the first refusal of the day budget: the next mails would meet it', async () => {
      const second = await reply('Inès Bernard', 'ines@example.test')
      scene.mailBudget.take = async () => false
      await promote()
      await promote(second)
      scene.clock.advance(9 * HOUR)
      let asked = 0
      scene.mailBudget.take = async () => {
        asked += 1
        return false
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ skippedBudget: 1 })
      expect(asked).toBe(1)
    })

    it('does not mail a party that lost its start date: the page is not served any more', async () => {
      await hold()
      await scene.invites.saveContent(aGuestInvite({ eventId: WEDDING }))

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
      expect(placeMails()).toEqual([])
    })

    it('skips a queued mail whose event is gone', async () => {
      await hold()
      await scene.events.delete(WEDDING)

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, failed: 0 })
    })

    it('skips a queued mail whose invitation is gone', async () => {
      await hold()
      scene.invites.findByEvent = async () => null

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, failed: 0 })
    })

    it('counts a mail it could not examine and goes on, and never throws', async () => {
      await hold()
      scene.events.findById = async () => {
        throw new TypeError('hote@example.test')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1, sent: 0 })
    })

    it('counts a queue it could not read, and never throws', async () => {
      scene.mailLedger.pending = async () => {
        throw new TypeError('database is locked')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1, sent: 0 })
    })

    it('answers unsent, and logs the error name and nothing else, when a store throws during the promotion', async () => {
      scene.mailLedger.enqueue = async () => {
        throw new TypeError('hote@example.test')
      }

      const promoted = await promote()

      expect(promoted.ok && promoted.value.guestMail).toBe('unsent')
      expect(promoted.ok && promoted.value.rsvp.answer).toBe('yes')
      expect(
        scene.logger.lines.filter((line) => line.message === 'a promotion mail failed'),
      ).toEqual([
        { level: 'error', message: 'a promotion mail failed', context: { error: 'TypeError' } },
      ])
      expect(JSON.stringify(scene.logger.lines)).not.toContain('hote@')
    })

    it('logs unknown for a thrown value that is not an Error', async () => {
      scene.mailLedger.enqueue = async () => {
        throw 'plain'
      }

      await promote()

      expect(
        scene.logger.lines.find((l) => l.message === 'a promotion mail failed')?.context,
      ).toEqual({
        error: 'unknown',
      })
    })
  })
})

describe('the host is not held by a slow relay', () => {
  const ADDRESS = 'hugo.durand@example.test'

  /** A timer that fires only when the test says so. */
  const manualTimer = () => {
    const pending: { fire: () => void; cancelled: boolean }[] = []
    const timer: PromotionTimer = (_ms, fire) => {
      const entry = { fire, cancelled: false }
      pending.push(entry)
      return () => {
        entry.cancelled = true
      }
    }
    return {
      timer,
      elapse: () => pending.filter((entry) => !entry.cancelled).forEach((entry) => entry.fire()),
    }
  }

  const arrange = async (timer: PromotionTimer) => {
    const scene = await rsvpScene({ promotionTimer: timer })
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true, form: { capacity: 1 } })
    const token = await scene.token()
    await scene.submit({ token, name: 'Léa Martin', answer: 'yes', adults: 1 })
    const sent = await scene.submit({
      token,
      name: 'Hugo Durand',
      answer: 'yes',
      adults: 1,
      email: ADDRESS,
    })
    if (!sent.ok) throw new Error('no reply made')
    await scene.guestMail.idle()
    const promote = () =>
      scene.hostUpdate({
        eventId: WEDDING,
        actorId: OWNER,
        rsvpId: asGuestRsvpId(sent.value.rsvp.id),
        name: 'Hugo Durand',
        answer: 'yes',
        adults: 1,
      })
    return { scene, promote }
  }

  it('answers held after the wait, and the delivery goes on and settles the row once', async () => {
    const clock = manualTimer()
    const { scene, promote } = await arrange(clock.timer)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const send = scene.mailer.send.bind(scene.mailer)
    scene.mailer.send = async (mail) => {
      await gate
      return send(mail)
    }

    const answered = promote()
    await Promise.resolve()
    await new Promise((resolve) => setImmediate(resolve))
    clock.elapse()
    const promoted = await answered

    expect(promoted.ok && promoted.value.guestMail).toBe('held')
    expect(scene.mailer.sent.filter((m) => m.subject.startsWith('Une place'))).toEqual([])
    release()
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
    expect(scene.mailer.sent.filter((m) => m.subject.startsWith('Une place'))).toHaveLength(1)
    scene.clock.advance(9 * HOUR)
    expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    expect(scene.mailer.sent.filter((m) => m.subject.startsWith('Une place'))).toHaveLength(1)
  })

  it('answers held, not unsent, when something fails once the mail is queued', async () => {
    const { scene, promote } = await arrange(() => {
      throw new TypeError('no timer')
    })

    const promoted = await promote()

    expect(promoted.ok && promoted.value.guestMail).toBe('held')
    // The attempt had started: it goes on and the one mail leaves, once.
    await new Promise((resolve) => setImmediate(resolve))
    scene.clock.advance(9 * HOUR)
    await scene.sweepGuestMails()
    expect(scene.mailer.sent.filter((m) => m.subject.startsWith('Une place'))).toHaveLength(1)
  })

  it('cancels the wait when the relay answers in time', async () => {
    const clock = manualTimer()
    const { promote } = await arrange(clock.timer)

    const promoted = await promote()
    clock.elapse()

    expect(promoted.ok && promoted.value.guestMail).toBe('sent')
  })
})

describe('what the button may promise (canAnnounce and the list)', () => {
  const ADDRESS = 'hugo.durand@example.test'
  let scene: RsvpScene
  let id: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    const token = await scene.token()
    const sent = await scene.submit({
      token,
      name: 'Hugo Durand',
      answer: 'yes',
      adults: 1,
      email: ADDRESS,
    })
    if (!sent.ok) throw new Error('no reply made')
    id = sent.value.rsvp.id
    await scene.guestMail.idle()
  })

  const says = async (): Promise<boolean | undefined> => {
    const listed = await scene.list({ eventId: WEDDING, actorId: OWNER })
    if (!listed.ok) throw new Error('not listed')
    return listed.value.mailOnPromote.has(asGuestRsvpId(id))
  }

  it('is true when a mail would leave', async () => {
    expect(await says()).toBe(true)
  })

  it('is false for a reply without an address', async () => {
    const token = await scene.token()
    const bare = await scene.submit({ token, name: 'Inès Bernard', answer: 'yes', adults: 1 })
    if (!bare.ok) throw new Error('no reply made')
    const listed = await scene.list({ eventId: WEDDING, actorId: OWNER })
    expect(listed.ok && listed.value.mailOnPromote.has(asGuestRsvpId(bare.value.rsvp.id))).toBe(
      false,
    )
  })

  it('is false when the invitation does not mail, there is no relay, or the guest stopped', async () => {
    await scene.invites.setGuestMails(WEDDING, false)
    expect(await says()).toBe(false)
    await scene.invites.setGuestMails(WEDDING, true)

    Object.defineProperty(scene.mailer, 'canDeliver', { value: false })
    expect(await says()).toBe(false)
    Object.defineProperty(scene.mailer, 'canDeliver', { value: true })

    await scene.contacts.remove(WEDDING, asGuestRsvpId(id))
    expect(await says()).toBe(false)
  })

  it('is false for a party with no start date: the page is not served', async () => {
    await scene.invites.saveContent(aGuestInvite({ eventId: WEDDING }))
    expect(await says()).toBe(false)
  })

  it('is false, and never throws, when what it reads fails', async () => {
    Object.defineProperty(scene.mailer, 'canDeliver', {
      get: () => {
        throw new TypeError('relay unreachable')
      },
    })

    expect(await says()).toBe(false)
  })
})
