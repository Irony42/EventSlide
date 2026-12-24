import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { trackedDetails } from '../../../domain/guestMail/trackedDetails'
import { asGuestRsvpId } from '../../../domain/shared/ids'
import { OWNER, PARTY, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'

/**
 * G5, "C'est demain" (spec 45, PR 6): the guests who said yes and gave an address are written to once the day before the
 * party, from 10:00 to 21:00 where it is, never after a recent G4, last in the day's budget.
 *
 * The party is on Sunday 13 December 2026 at 19:00 in Paris (UTC+1): its eve is Saturday the 12th, from 09:00 to 20:00 UTC.
 */

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/** Saturday 12 December, 10:00 in Paris. */
const EVE = new Date('2026-12-12T09:00:00.000Z')
/** Saturday 12 December, 21:00 in Paris. */
const CLOSED = new Date('2026-12-12T20:00:00.000Z')
const ADDRESS = (name: string): string => `${name}@example.test`

describe('G5, the eve of the party (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    await scene.save({
      eventId: WEDDING,
      actorId: OWNER,
      title: 'Fête',
      venueName: 'Salle des fêtes',
      address: '1 rue du Four, Lyon',
      ...PARTY,
    })
    token = await scene.token()
    const settled = await scene.invites.findByEvent(WEDDING)
    await scene.invites.setChangeTracking(WEDDING, {
      mailed: trackedDetails(settled!.content),
      changedAt: null,
    })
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
  const eveMails = () => scene.mailer.sent.filter((mail) => mail.subject.startsWith('C’est demain'))
  const unsent = async () => (await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails
  /** The date has its own save (spec 54); the rest is the invitation's. */
  const edit = async (patch: {
    startsAt?: string | null
    timeZone?: string
    venueName?: string
    address?: string
    message?: string
    title?: string
  }): Promise<void> => {
    const { startsAt, timeZone, ...content } = patch
    if (startsAt !== undefined || timeZone !== undefined) {
      await scene.move({
        ...(startsAt === undefined ? {} : { startsAt }),
        ...(timeZone === undefined ? {} : { timeZone }),
      })
    }
    const saved = await scene.save({ eventId: WEDDING, actorId: OWNER, ...content })
    if (!saved.ok) throw new Error(saved.error.code)
  }

  it('writes to the yes who gave an address, once, and says tomorrow evening, the hour, the venue and the page', async () => {
    await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    await reply('Ines', 'no')
    await reply('Zoe', 'yes', null)
    scene.clock.set(EVE)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 1, failed: 0 })
    const [mail, ...others] = eveMails()
    expect(others).toEqual([])
    expect(mail?.to).toBe(ADDRESS('lea'))
    expect(mail?.subject).toBe('C’est demain soir')
    expect(mail?.text).toContain('Quand : dimanche 13 décembre 2026, 19:00')
    expect(mail?.text).toContain('Salle des fêtes')
    expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)

    scene.clock.advance(HOUR)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(eveMails()).toHaveLength(1)
  })

  it('carries no postal address, no word of the host and nothing a guest typed', async () => {
    await edit({ message: 'Venez nombreux, code ZEBRE' })
    await reply('Lea Dupont', 'yes', ADDRESS('lea'))
    scene.clock.set(EVE)

    await scene.sweepGuestMails()

    const [mail] = eveMails()
    expect(mail?.text).toBeDefined()
    expect(mail?.text).not.toContain('Lyon')
    expect(mail?.text).not.toContain('rue du Four')
    expect(mail?.text).not.toContain('ZEBRE')
    expect(mail?.text).not.toContain('Dupont')
  })

  it('says tomorrow, not tomorrow evening, for a party that starts at noon', async () => {
    await edit({ startsAt: '2026-12-13T11:00:00Z' })
    await scene.invites.setChangeTracking(WEDDING, {
      mailed: trackedDetails((await scene.invites.findByEvent(WEDDING))!.content),
      changedAt: null,
    })
    await reply('Lea', 'yes')
    scene.clock.set(EVE)

    await scene.sweepGuestMails()

    expect(eveMails().map((mail) => mail.subject)).toEqual(['C’est demain'])
  })

  it('writes to a household’s one reply once, like any other', async () => {
    scene.households.seed(
      aHousehold({
        id: 'h-1',
        eventId: WEDDING,
        token: '7QX0M4TZ2KD9WB3H',
        name: 'Famille Martin',
        places: 4,
      }),
    )
    const sent = await scene.submit({
      token,
      householdToken: '7QX0M4TZ2KD9WB3H',
      name: 'Famille Martin',
      answer: 'yes',
      adults: 3,
      email: ADDRESS('famille'),
    })
    expect(sent.ok).toBe(true)
    await scene.guestMail.idle()
    scene.clock.set(EVE)

    await scene.sweepGuestMails()
    await scene.sweepGuestMails()

    expect(eveMails().map((mail) => mail.to)).toEqual([ADDRESS('famille')])
  })

  describe('the day and the hour', () => {
    it('waits for 10:00 in the invitation’s zone, and stops at 21:00', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(new Date(EVE.getTime() - 1))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 0 })

      scene.clock.set(new Date(CLOSED.getTime() - 1))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('does nothing two days before, nor on the day of the party', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(new Date(EVE.getTime() - DAY))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      scene.clock.set(new Date('2026-12-13T09:00:00.000Z'))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(eveMails()).toEqual([])
    })

    it('treats a party at 00:30 as the evening before’s: its eve is a day earlier', async () => {
      await edit({ startsAt: '2026-12-13T23:30:00Z' })
      await scene.invites.setChangeTracking(WEDDING, {
        mailed: trackedDetails((await scene.invites.findByEvent(WEDDING))!.content),
        changedAt: null,
      })
      await reply('Lea', 'yes')
      // 00:30 on Monday the 14th is the Sunday's party: the eve is Saturday, not Sunday.
      scene.clock.set(new Date(EVE.getTime() - 1))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      scene.clock.set(EVE)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(eveMails().map((mail) => mail.subject)).toEqual(['C’est demain soir'])

      scene.clock.set(new Date('2026-12-13T09:00:00.000Z'))
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    })

    it('does not write again when the date moves from A to B and back to A', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.sweepGuestMails()

      await edit({ startsAt: '2026-12-14T19:00:00Z' })
      scene.clock.advance(HOUR)
      await edit({ startsAt: '2026-12-13T18:00:00Z' })
      scene.clock.advance(3 * HOUR)
      await scene.sweepGuestMails()

      expect(eveMails()).toHaveLength(1)
    })

    it('is never sent once the party has started', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(new Date('2026-12-13T18:30:00.000Z'))

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 0 })

      expect(eveMails()).toEqual([])
    })

    it('does not write twice when the start moves by an hour: the key is the reference day', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.sweepGuestMails()

      await edit({ startsAt: '2026-12-13T19:00:00Z' })
      scene.clock.advance(3 * HOUR)
      await scene.sweepGuestMails()

      expect(eveMails()).toHaveLength(1)
    })
  })

  describe('whose reply it is, read again at the send', () => {
    it('writes to nobody whose answer changed to no, maybe or the waiting list since', async () => {
      const lea = await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.hostUpdate({
        eventId: WEDDING,
        actorId: OWNER,
        rsvpId: asGuestRsvpId(lea),
        name: 'Lea',
        answer: 'maybe',
        adults: 1,
      })

      await scene.sweepGuestMails()

      expect(eveMails()).toEqual([])
    })

    it('keeps the guest who stopped the mails from being written to', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      const original = scene.contacts.findByRsvp.bind(scene.contacts)
      scene.contacts.findByRsvp = async () => null
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, failed: 0 })
      scene.contacts.findByRsvp = original

      expect(eveMails()).toEqual([])
    })
  })

  describe('the gate', () => {
    it('writes to nobody while the mails are off, the page is off or the invitation is cancelled, and counts nothing', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.invites.setGuestMails(WEDDING, false)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      await scene.invites.setGuestMails(WEDDING, true)
      await scene.disable({ eventId: WEDDING, actorId: OWNER })
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(eveMails()).toEqual([])

      scene.clock.set(new Date(CLOSED.getTime() + HOUR))
      await scene.invites.setGuestMails(WEDDING, false)
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
      expect(await unsent()).toBe(0)
    })

    it('holds the mail and notes nothing when the gate is closed, then sends when it reopens', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.invites.setGuestMails(WEDDING, false)
      await scene.sweepGuestMails()

      await scene.invites.setGuestMails(WEDDING, true)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('holds the mail when GUEST_MAILS is off on the box', async () => {
      const off = await rsvpScene({ guestMails: false })
      expect(await off.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0 })
    })
  })

  describe('after a G4', () => {
    it('keeps quiet when a change mail left in the last 24 hours: the new hour has just been told', async () => {
      await reply('Lea', 'yes')
      const changedAt = new Date(EVE.getTime() - 3 * HOUR)
      const details = trackedDetails((await scene.invites.findByEvent(WEDDING))!.content)
      await scene.invites.setChangeTracking(WEDDING, { mailed: details, changedAt })
      await scene.invites.markChangeRound(WEDDING, changedAt, new Date(EVE.getTime() - 2 * HOUR))
      await scene.invites.completeChange(WEDDING, changedAt, details, 0)
      scene.clock.set(EVE)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      scene.clock.set(new Date(CLOSED.getTime() + HOUR))
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })

      expect(eveMails()).toEqual([])
      expect(await unsent()).toBe(0)
    })
  })

  describe('the budget', () => {
    const twelve = async (): Promise<void> => {
      for (let n = 1; n <= 12; n += 1) await reply(`guest${n}`, 'yes')
    }
    const limit = (perDay: number): { calls: number[] } => {
      const used = new Map<string, number>()
      const calls: number[] = []
      scene.mailBudget.take = async (day, n) => {
        calls.push(n)
        const spent = used.get(day) ?? 0
        if (spent + n > perDay) return false
        used.set(day, spent + n)
        return true
      }
      return { calls }
    }

    it('takes its places by batches of ten, and sends what fits when ten do not', async () => {
      await twelve()
      const { calls } = limit(5)
      scene.clock.set(EVE)

      const report = await scene.sweepGuestMails()

      expect(calls).toEqual([10, 1, 1, 1, 1, 1, 1])
      expect(report).toMatchObject({ sent: 5, skippedBudget: 7 })
      expect(eveMails()).toHaveLength(5)
    })

    it('goes on at the next pass with the guests not yet written to, paying for nobody twice', async () => {
      await twelve()
      limit(5)
      scene.clock.set(EVE)
      await scene.sweepGuestMails()
      scene.mailBudget.take = async () => true

      scene.clock.advance(HOUR)
      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 7 })
      expect(new Set(eveMails().map((mail) => mail.to)).size).toBe(12)
      expect(await unsent()).toBe(0)
    })

    it('is served last: once the day’s budget ran out for the maybe, the eve is not even tried', async () => {
      await scene.saveForm({
        eventId: WEDDING,
        actorId: OWNER,
        enabled: true,
        deadline: '2026-12-13',
      })
      await reply('Lea', 'yes')
      await reply('Hugo', 'maybe')
      await reply('Paul', 'maybe')
      limit(1)
      scene.clock.set(EVE)

      const report = await scene.sweepGuestMails()

      // The nudges went first and used the day's only place; the second nudge was refused (1 held) and nobody asked for more.
      expect(
        scene.mailer.sent.filter((mail) => mail.subject.startsWith('Pouvez-vous')),
      ).toHaveLength(1)
      expect(report).toMatchObject({ sent: 1, skippedBudget: 1 })
      expect(eveMails()).toEqual([])
    })

    it('counts, once, the guests the day’s limit kept from being written to when the window closes', async () => {
      await twelve()
      limit(5)
      scene.clock.set(EVE)
      await scene.sweepGuestMails()

      scene.clock.set(new Date(CLOSED.getTime() + HOUR))
      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, stale: 7 })
      expect(await unsent()).toBe(7)
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
      expect(await unsent()).toBe(7)

      // Past the window nothing is sent any more, even when the budget is back.
      scene.mailBudget.take = async () => true
      scene.clock.advance(HOUR)
      await scene.sweepGuestMails()
      expect(eveMails()).toHaveLength(5)
    })

    it('does not count a reply given after the window closed: it was never held back', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      scene.mailBudget.take = async () => false
      await scene.sweepGuestMails()
      scene.clock.set(new Date(CLOSED.getTime() + HOUR))
      await reply('Paul', 'yes')

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 1 })

      expect(await unsent()).toBe(1)
    })

    it('counts nobody when every guest was written to', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.sweepGuestMails()
      scene.clock.set(new Date(CLOSED.getTime() + HOUR))

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })

      expect(await unsent()).toBe(0)
    })
  })

  describe('the closing pass counts only what was tried and held', () => {
    const refuseAll = (): void => {
      scene.mailBudget.take = async () => false
    }
    const afterWindow = (): void => void scene.clock.set(new Date(CLOSED.getTime() + HOUR))
    /** The invitation as it stands is the baseline: no G4 pending. */
    const settleChanges = async (): Promise<void> =>
      scene.invites.setChangeTracking(WEDDING, {
        mailed: trackedDetails((await scene.invites.findByEvent(WEDDING))!.content),
        changedAt: null,
      })

    it('counts the replies the budget held inside the window', async () => {
      await reply('Lea', 'yes')
      await reply('Hugo', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      afterWindow()

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 2 })

      expect(await unsent()).toBe(2)
    })

    it('counts nobody when the sweep never ran inside the window, and settles them', async () => {
      await reply('Lea', 'yes')
      refuseAll()
      afterWindow()

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0, sent: 0 })
      scene.mailBudget.take = async () => true
      scene.clock.advance(HOUR)
      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
      expect(eveMails()).toEqual([])
    })

    it('counts nobody when the mails were switched on only after the window', async () => {
      await reply('Lea', 'yes')
      await scene.invites.setGuestMails(WEDDING, false)
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      afterWindow()
      await scene.invites.setGuestMails(WEDDING, true)

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
    })

    it('counts nobody when the gate is closed at the close, and they never count afterwards', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      afterWindow()
      await scene.invites.setGuestMails(WEDDING, false)
      await scene.sweepGuestMails()
      await scene.invites.setGuestMails(WEDDING, true)

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
    })

    it('counts nobody when an earlier part spent the budget, so G5 was never tried', async () => {
      await scene.saveForm({
        eventId: WEDDING,
        actorId: OWNER,
        enabled: true,
        deadline: '2026-12-13',
      })
      await reply('Lea', 'yes')
      await reply('Hugo', 'maybe')
      await reply('Paul', 'maybe')
      const used = new Set<string>()
      scene.mailBudget.take = async (day, n) => {
        if (used.has(day) || n > 1) return false
        used.add(day)
        return true
      }
      scene.clock.set(EVE)
      await scene.sweepGuestMails()
      afterWindow()

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
    })

    it('counts a reply given inside the window and held at a later pass, with the first', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      scene.clock.advance(HOUR)
      await reply('Paul', 'yes')
      scene.clock.set(new Date(CLOSED.getTime() - 1))
      await scene.sweepGuestMails()
      afterWindow()
      await scene.sweepGuestMails()
      expect(await unsent()).toBe(2)
    })

    it('does not count a reply that came between the last pass and the close', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      scene.clock.set(new Date(CLOSED.getTime() - 1000))
      await reply('Paul', 'yes')
      afterWindow()

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(1)
    })

    it('counts nobody when the start moved to a date whose window had closed', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      // 05:00 in Paris on the 13th: a start before 06:00 belongs to the 12th, whose eve is the 11th: long closed.
      await edit({ startsAt: '2026-12-13T04:00:00Z' })
      await settleChanges()
      scene.clock.advance(HOUR)

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
    })

    it('does not count again once settled', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      refuseAll()
      await scene.sweepGuestMails()
      afterWindow()
      await scene.sweepGuestMails()

      scene.clock.advance(HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })

      expect(await unsent()).toBe(1)
    })
  })

  describe('a G4 of the same event in the way', () => {
    it('waits, notes nothing and sends once the change is told or put back', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(30 * 60 * 1000)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(eveMails()).toEqual([])

      await edit({ venueName: 'Salle des fêtes' })
      scene.clock.advance(30 * 60 * 1000)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(eveMails()).toHaveLength(1)
    })

    it('counts nobody when the window closes while G5 waits for the change', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      scene.mailBudget.take = async () => false
      await scene.sweepGuestMails()
      scene.clock.set(new Date(CLOSED.getTime() - 30 * 60 * 1000))
      await edit({ venueName: 'Le Moulin' })
      scene.clock.set(new Date(CLOSED.getTime() + HOUR))

      await scene.sweepGuestMails()

      expect(await unsent()).toBe(0)
    })

    it('keeps quiet while a change round is half sent, whatever the date of its first mail', async () => {
      await reply('Lea', 'yes')
      const roundAt = new Date(EVE.getTime() - 3 * DAY)
      await scene.invites.markChangeRound(WEDDING, roundAt, roundAt)
      scene.clock.set(EVE)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      expect(eveMails()).toEqual([])
    })

    it('keeps quiet after a round half sent that then settled, for 24 hours from its first mail', async () => {
      await reply('Lea', 'yes')
      const details = trackedDetails((await scene.invites.findByEvent(WEDDING))!.content)
      const changedAt = new Date(EVE.getTime() - 5 * HOUR)
      await scene.invites.setChangeTracking(WEDDING, { mailed: details, changedAt })
      await scene.invites.markChangeRound(WEDDING, changedAt, new Date(EVE.getTime() - 4 * HOUR))
      scene.clock.set(EVE)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      await scene.invites.completeChange(WEDDING, changedAt, details, 0)
      scene.clock.advance(HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(eveMails()).toEqual([])
    })
  })

  describe('an early exit once everyone is settled', () => {
    it('reads no address and asks no gate on later passes', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.sweepGuestMails()
      expect(eveMails()).toHaveLength(1)
      let addressReads = 0
      const read = scene.contacts.findByRsvps.bind(scene.contacts)
      scene.contacts.findByRsvps = async (...args) => {
        addressReads += 1
        return read(...args)
      }
      const state = vi.spyOn(scene.invites, 'findChangeState')

      scene.clock.advance(HOUR)
      await scene.sweepGuestMails()

      expect(addressReads).toBe(0)
      expect(state).not.toHaveBeenCalled()
    })
  })

  describe('what it cannot examine', () => {
    it('does not look at an invitation with no start, which a race with the host can bring up', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      await scene.disable({ eventId: WEDDING, actorId: OWNER })
      await edit({ startsAt: null })
      await scene.enable({ eventId: WEDDING, actorId: OWNER })
      scene.invites.eventsStartingBetween = async () => [WEDDING]

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, failed: 0 })

      expect(eveMails()).toEqual([])
    })

    it('falls back to the default zone when the invitation names none', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      const find = scene.invites.findByEvent.bind(scene.invites)
      scene.invites.findByEvent = async (eventId) => {
        const held = await find(eventId)
        return held === null
          ? null
          : GuestInvite.restore({ ...held.toProps(), content: { ...held.content, timeZone: null } })
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 0 })
    })

    it('counts the candidates it cannot read as failed and goes on', async () => {
      scene.clock.set(EVE)
      scene.invites.eventsStartingBetween = async () => {
        throw new Error('disk')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
    })

    it('counts an event whose part throws as failed', async () => {
      await reply('Lea', 'yes')
      scene.clock.set(EVE)
      scene.invites.findChangeState = async () => {
        throw new Error('disk')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
    })
  })
})
