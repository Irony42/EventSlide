import { beforeEach, describe, expect, it } from 'vitest'
import { asGuestRsvpId } from '../../../domain/shared/ids'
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
})
