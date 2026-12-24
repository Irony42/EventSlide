import { beforeEach, describe, expect, it } from 'vitest'
import { trackedDetails } from '../../../domain/guestMail/trackedDetails'
import { asEventId, asGuestRsvpId } from '../../../domain/shared/ids'
import {
  GALA,
  OWNER,
  PARTY,
  STRANGER,
  WEDDING,
  rsvpScene,
  type RsvpScene,
} from '../../testing/rsvpScene'

/**
 * G4, "L'invitation a changé", and the sweep that sends it (spec 45, PR 5): the day, the hour, the venue's name or the
 * address changed after replies, the guests are told once, two hours after the last correction.
 */

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const ADDRESS = (name: string): string => `${name}@example.test`

describe('G4, the invitation changed (spec 45)', () => {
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
    // The invitation as it stood before the guests: what a sweep would have settled, nothing pending.
    const settled = await scene.invites.findByEvent(WEDDING)
    await scene.invites.setChangeTracking(WEDDING, {
      mailed: trackedDetails(settled!.content),
      changedAt: null,
    })
  })

  /** A reply with an address, given at the scene's clock. Its id. */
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
  /** The date has its own save (spec 54); the rest is the invitation's. */
  const edit = async (patch: {
    startsAt?: string | null
    timeZone?: string
    venueName?: string | null
    address?: string | null
    addressAfterReply?: boolean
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
  const changeMails = () =>
    scene.mailer.sent.filter((mail) => mail.subject.startsWith('L’invitation'))
  const state = async () => await scene.invites.findChangeState(WEDDING)
  const unsent = async () => (await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails
  const toldTo = () => changeMails().map((mail) => mail.to)
  /** From the scene's 23:00 to 09:00 of the next morning, Paris. */
  const morning = (): void => void scene.clock.advance(10 * HOUR)

  it('tells the yes, the maybe and the waiting list once, the others never, and says what changed', async () => {
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true, form: { capacity: 1 } })
    await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    await reply('Ines', 'no')
    await reply('Paul', 'yes')
    await reply('Zoe', 'yes', null)
    morning()
    await edit({ startsAt: '2026-12-13T19:30:00Z', venueName: 'Le Moulin' })
    scene.clock.advance(2 * HOUR)

    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 3, failed: 0 })
    expect(toldTo().sort()).toEqual([ADDRESS('hugo'), ADDRESS('lea'), ADDRESS('paul')])
    const [mail] = changeMails()
    expect(mail?.text).toContain('Nouvelle date et nouvelle heure')
    expect(mail?.text).toContain('20:30')
    expect(mail?.text).toContain('Nouveau lieu')
    expect(mail?.text).toContain('Le Moulin')
    expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
    expect(mail?.text).not.toContain('Salle des fêtes')
    expect(mail?.text).not.toContain('Lyon')
    expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(changeMails()).toHaveLength(3)
  })

  describe('the day and hour', () => {
    it('a day-only evening moved to another day names no hour', async () => {
      const dayOnly = async (startsAt: string): Promise<void> => {
        const set = await scene.setDate({
          eventId: WEDDING,
          actorId: OWNER,
          startsAt,
          startTimeKnown: false,
          timeZone: 'Europe/Paris',
          endsAt: null,
        })
        if (!set.ok) throw new Error(set.error.code)
      }
      await dayOnly('2026-12-13T11:00:00Z')
      const settled = await scene.invites.findByEvent(WEDDING)
      await scene.invites.setChangeTracking(WEDDING, {
        mailed: trackedDetails(settled!.content),
        changedAt: null,
      })
      await reply('Lea', 'yes')
      morning()
      await dayOnly('2026-12-20T11:00:00Z')
      scene.clock.advance(2 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })

      expect(changeMails()[0]?.text).toContain('Nouvelle date')
      expect(changeMails()[0]?.text).not.toContain('nouvelle heure')
      expect(changeMails()[0]?.text).not.toContain('12:00')
    })

    it('19:00 in Paris made 19:00 in Tokyo is a change: another instant that reads the same', async () => {
      await reply('Lea', 'yes')
      morning()
      await edit({ startsAt: '2026-12-13T10:00:00Z', timeZone: 'Asia/Tokyo' })
      scene.clock.advance(2 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })

      expect(changeMails()[0]?.text).toContain('Nouvelle date et nouvelle heure')
      expect(changeMails()[0]?.text).toContain('19:00')
    })

    it('a zone fixed so that the hour shown moves is a change too', async () => {
      await reply('Lea', 'yes')
      morning()
      await edit({ timeZone: 'Asia/Tokyo' })
      scene.clock.advance(2 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })

      expect(changeMails()[0]?.text).toContain('Nouvelle date et nouvelle heure')
      expect(changeMails()[0]?.text).toContain('lundi 14 décembre 2026, 03:00')
    })

    it('the same instant read the same way mails nothing, and daylight saving decides what "the same way" is', async () => {
      await reply('Lea', 'yes')
      morning()
      // December: Tunis and Paris are both UTC+1, the hour shown is the same.
      await edit({ timeZone: 'Africa/Tunis' })
      scene.clock.advance(3 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      expect(changeMails()).toEqual([])
      expect(await state()).toMatchObject({ detailsChangedAt: null })
    })
  })

  describe('the hour taken away, then given again', () => {
    const hour = async (startsAt: string, startTimeKnown: boolean): Promise<void> => {
      const set = await scene.setDate({
        eventId: WEDDING,
        actorId: OWNER,
        startsAt,
        startTimeKnown,
        timeZone: PARTY.timeZone,
        endsAt: null,
      })
      if (!set.ok) throw new Error(set.error.code)
    }
    const sweepLater = async () => {
      scene.clock.advance(2 * HOUR)
      return scene.sweepGuestMails()
    }

    /** The invitation as the guests read it, with its hour. */
    let told: NonNullable<Awaited<ReturnType<typeof scene.invites.findByEvent>>>

    beforeEach(async () => {
      told = (await scene.invites.findByEvent(WEDDING))!
      await reply('Lea', 'yes')
      morning()
      await hour(PARTY.startsAt, false)
    })

    it('mails nothing when it is the hour the guests were told', async () => {
      await hour(PARTY.startsAt, true)

      expect(await sweepLater()).toMatchObject({ sent: 0 })
      expect(await state()).toMatchObject({ detailsChangedAt: null })
    })

    it('mails nothing either after a mail about the venue left in between', async () => {
      await edit({ venueName: 'Le Moulin' })
      expect(await sweepLater()).toMatchObject({ sent: 1 })

      await hour(PARTY.startsAt, true)
      scene.clock.advance(DAY)

      expect(await sweepLater()).toMatchObject({ sent: 0 })
      expect(changeMails()).toHaveLength(1)
    })

    const toldStill = () => ({
      mailedDetails: { ...trackedDetails(told.content), venueName: 'Le Moulin' },
    })

    it('keeps the hour told when a pending change goes stale', async () => {
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(200 * DAY)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })

      expect(await state()).toMatchObject(toldStill())
    })

    it('keeps the hour told when the cap of three lets a change pass', async () => {
      // Three rounds of mail about the venue, then a fourth change that only moves the state on.
      for (const venueName of ['A', 'B', 'C']) {
        await edit({ venueName })
        await sweepLater()
        scene.clock.advance(DAY)
      }
      await edit({ venueName: 'Le Moulin' })

      expect(await sweepLater()).toMatchObject({ sent: 0 })

      expect(changeMails()).toHaveLength(3)
      expect(await state()).toMatchObject({ detailsChangedAt: null, ...toldStill() })
    })

    it('mails another hour than the one they were told', async () => {
      await hour(new Date(Date.parse(PARTY.startsAt) + HOUR).toISOString(), true)

      expect(await sweepLater()).toMatchObject({ sent: 1 })
      expect(changeMails()[0]?.text).toContain('Nouvelle date et nouvelle heure')
    })
  })

  it('says only that the address changed, never what it is', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ address: '99 avenue Secrète, Paris' })
    scene.clock.advance(2 * HOUR)

    await scene.sweepGuestMails()

    const [mail] = changeMails()
    expect(mail?.text).toContain('L’adresse a changé, ouvrez votre invitation pour la voir.')
    expect(mail?.text).not.toContain('Secrète')
    expect(mail?.text).not.toContain('Nouvelle date')
    expect(mail?.text).not.toContain('Nouveau lieu')
  })

  it('says a cleared venue and a cleared address are no longer announced', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: null, address: null })
    scene.clock.advance(2 * HOUR)

    await scene.sweepGuestMails()

    const [mail] = changeMails()
    expect(mail?.text).toContain('Le lieu n’est plus annoncé.')
    expect(mail?.text).toContain('L’adresse n’est plus annoncée.')
    expect(mail?.text).not.toContain('sur la page')
  })

  describe('the address kept for those who come', () => {
    beforeEach(async () => {
      await scene.saveForm({
        eventId: WEDDING,
        actorId: OWNER,
        enabled: true,
        form: { capacity: 1 },
      })
      await edit({ addressAfterReply: true })
      await scene.invites.setChangeTracking(WEDDING, {
        mailed: trackedDetails((await scene.invites.findByEvent(WEDDING))!.content),
        changedAt: null,
      })
      await reply('Lea', 'yes')
      await reply('Hugo', 'yes')
      morning()
    })

    it('writes nothing about the address to a waiting-list reply, and so nothing at all when only the address changed', async () => {
      await edit({ address: '99 avenue Secrète, Paris' })
      scene.clock.advance(2 * HOUR)

      await scene.sweepGuestMails()

      expect(toldTo()).toEqual([ADDRESS('lea')])
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })
    })

    it('tells the waiting list the rest, without the address line', async () => {
      await edit({ address: '99 avenue Secrète, Paris', venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)

      await scene.sweepGuestMails()

      const byGuest = (name: string) => changeMails().find((mail) => mail.to === ADDRESS(name))
      expect(byGuest('lea')?.text).toContain('L’adresse a changé')
      expect(byGuest('hugo')?.text).toContain('Le Moulin')
      expect(byGuest('hugo')?.text).not.toContain('adresse')
    })

    it('tells everyone once the replies are closed: the page shows the address to all', async () => {
      await scene.close({ eventId: WEDDING, actorId: OWNER })
      await edit({ address: '99 avenue Secrète, Paris' })
      scene.clock.advance(2 * HOUR)

      await scene.sweepGuestMails()

      expect(toldTo().sort()).toEqual([ADDRESS('hugo'), ADDRESS('lea')])
    })
  })

  it('repeats a venue name only through the safe line', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: 'Chez nous sur www.exemple.fr' })
    scene.clock.advance(2 * HOUR)

    await scene.sweepGuestMails()

    const [mail] = changeMails()
    expect(mail?.text).toContain('Le lieu a changé')
    expect(mail?.text).not.toContain('exemple.fr')
  })

  it('waits two hours after the LAST change: three corrections, one mail', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(HOUR)
    await edit({ address: '2 rue Neuve' })
    scene.clock.advance(HOUR)
    await edit({ startsAt: '2026-12-13T19:00:00Z' })
    scene.clock.advance(2 * HOUR - 1)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    scene.clock.advance(1)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })

    expect(changeMails()).toHaveLength(1)
    const [mail] = changeMails()
    expect(mail?.text).toContain('Nouvelle date')
    expect(mail?.text).toContain('Nouveau lieu')
    expect(mail?.text).toContain('L’adresse a changé')
  })

  it('sends nothing for a change put back before the mail left', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Salle des fêtes' })
    scene.clock.advance(3 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0 })

    expect(changeMails()).toEqual([])
    expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 0 })
  })

  it('moves the state on without a mail when the sweep finds the details back where they were', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: 'Le Moulin' })
    // A write that bypassed the save (so left the trace): the sweep still settles it, and counts no mail.
    const held = (await scene.invites.findByEvent(WEDDING))!
    const reverted = held.withContent({ venueName: 'Salle des fêtes' }, scene.clock.now())
    if (!reverted.ok) throw new Error('not reverted')
    await scene.invites.saveContent(reverted.value)
    scene.clock.advance(3 * HOUR)

    await scene.sweepGuestMails()

    expect(changeMails()).toEqual([])
    expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 0 })
  })

  it('does not write to a reply its guest changed since the change, nor to one given after it', async () => {
    await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    const own = await scene.submit({
      token,
      name: 'Paul',
      answer: 'yes',
      adults: 1,
      email: ADDRESS('paul'),
    })
    if (!own.ok) throw new Error('no reply made')
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(HOUR)
    const changed = await scene.updateOwn({
      token,
      editToken: own.value.editToken ?? '',
      name: 'Paul',
      answer: 'yes',
      adults: 2,
    })
    if (!changed.ok) throw new Error('not changed')
    await reply('Zoe', 'yes')
    scene.clock.advance(HOUR)

    await scene.sweepGuestMails()

    expect(toldTo().sort()).toEqual([ADDRESS('hugo'), ADDRESS('lea')])
  })

  it('still tells a guest whose reply the host edited after the change (the host edit is not the guest replying)', async () => {
    const lea = await reply('Lea', 'yes')
    await reply('Hugo', 'maybe')
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(HOUR)
    await scene.hostUpdate({
      eventId: WEDDING,
      actorId: OWNER,
      rsvpId: asGuestRsvpId(lea),
      name: 'Lea',
      answer: 'yes',
      adults: 2,
    })
    scene.clock.advance(HOUR)

    await scene.sweepGuestMails()

    expect(toldTo().sort()).toEqual([ADDRESS('hugo'), ADDRESS('lea')])
  })

  it('writes to nobody a reply the host typed, and to nobody when no one gave an address', async () => {
    await reply('Zoe', 'yes', null)
    await scene.hostAdd({
      eventId: WEDDING,
      actorId: OWNER,
      name: 'Marc',
      answer: 'yes',
      adults: 1,
    })
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(2 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0, failed: 0 })

    expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 0 })
    expect(await unsent()).toBe(0)
  })

  it('leaves an invitation from before the feature alone: no baseline, no false change', async () => {
    const legacy = await rsvpScene()
    await legacy.enable({ eventId: WEDDING, actorId: OWNER })
    await legacy.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    const sent = await legacy.submit({
      token: await legacy.token(),
      name: 'Lea',
      answer: 'yes',
      adults: 1,
      email: ADDRESS('lea'),
    })
    await legacy.guestMail.idle()
    legacy.clock.advance(10 * HOUR)

    expect(sent.ok).toBe(true)
    expect(await legacy.invites.findChangeState(WEDDING)).toMatchObject({
      mailedDetails: null,
      detailsChangedAt: null,
    })
    expect(await legacy.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0 })
    expect(legacy.mailer.sent.filter((mail) => mail.subject.startsWith('L’invitation'))).toEqual([])
  })

  it('sends one change mail a day: a second round waits for the day to pass', async () => {
    await reply('Lea', 'yes')
    morning()
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(2 * HOUR)
    await scene.sweepGuestMails()
    await edit({ venueName: 'La Ferme' })
    scene.clock.advance(2 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(changeMails()).toHaveLength(1)

    scene.clock.advance(DAY)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    expect(changeMails()).toHaveLength(2)
    expect(changeMails()[1]?.text).toContain('La Ferme')
  })

  it('sends at most three per party: the fourth round moves the state on with no mail', async () => {
    await reply('Lea', 'yes')
    morning()
    for (const venue of ['A', 'B', 'C']) {
      await edit({ venueName: venue })
      scene.clock.advance(2 * HOUR)
      await scene.sweepGuestMails()
      scene.clock.advance(DAY)
    }
    expect(changeMails()).toHaveLength(3)

    await edit({ venueName: 'D' })
    scene.clock.advance(2 * HOUR)
    const report = await scene.sweepGuestMails()

    expect(report).toMatchObject({ sent: 0 })
    expect(changeMails()).toHaveLength(3)
    expect(await state()).toMatchObject({
      detailsChangedAt: null,
      changeMailsSent: 3,
      mailedDetails: { venueName: 'D' },
    })
    expect(await unsent()).toBe(0)
  })

  it('waits for the morning when the two hours end at night in the invitation’s zone', async () => {
    await reply('Lea', 'yes')
    // 20:00 in Paris: the two hours end at 22:00.
    scene.clock.advance(21 * HOUR)
    await edit({ venueName: 'Le Moulin' })
    scene.clock.advance(2 * HOUR)

    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
    expect(await state()).toMatchObject({ changeMailsSent: 0 })
    expect((await state())?.detailsChangedAt).not.toBeNull()

    scene.clock.advance(10 * HOUR)
    expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
  })

  describe('a round that waits when the party begins', () => {
    it('is closed and counted when the daily gap is what kept it waiting', async () => {
      await reply('Lea', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      scene.clock.advance(HOUR)
      await edit({ venueName: 'La Ferme' })
      scene.clock.advance(2 * HOUR)
      // The day's gap: the second round waits.
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 0 })
      expect((await state())?.detailsChangedAt).not.toBeNull()

      scene.clock.set(new Date('2026-12-13T18:30:00.000Z'))
      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, stale: 1 })
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })
      expect(await unsent()).toBe(1)
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
      expect(await unsent()).toBe(1)
    })

    it('is closed when the two hours were what kept it waiting, and the guests it did not tell are counted', async () => {
      await reply('Lea', 'yes')
      await reply('Hugo', 'maybe')
      scene.clock.set(new Date('2026-12-13T17:00:00.000Z'))
      await edit({ venueName: 'Le Moulin' })
      scene.clock.set(new Date('2026-12-13T18:30:00.000Z'))

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })

      expect(await state()).toMatchObject({ detailsChangedAt: null })
      expect(await unsent()).toBe(2)
    })
  })

  describe('what stops it', () => {
    beforeEach(async () => {
      await reply('Lea', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
    })

    it('does nothing and notes nothing without a relay', async () => {
      const bare = await rsvpScene()
      expect(await bare.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0, failed: 0 })
    })

    it('holds the mail while the invitation’s switch is off, and sends it when it is back', async () => {
      await scene.invites.setGuestMails(WEDDING, false)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect((await state())?.detailsChangedAt).not.toBeNull()

      await scene.invites.setGuestMails(WEDDING, true)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('holds the mail for an event the operator took down', async () => {
      await scene.events.setTakenDown(WEDDING, scene.clock.now())

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      expect(changeMails()).toEqual([])
    })

    it('holds the mail while the page is switched off', async () => {
      await scene.disable({ eventId: WEDDING, actorId: OWNER })

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })

      expect(changeMails()).toEqual([])
    })

    it('holds the mail when GUEST_MAILS is off on the box', async () => {
      const off = await rsvpScene({ guestMails: false })
      expect(await off.sweepGuestMails()).toMatchObject({ sent: 0, noticed: 0 })
    })

    it('is over once the party starts: the round is closed with no mail', async () => {
      scene.clock.set(new Date('2026-12-13T17:00:00.000Z'))
      scene.clock.advance(HOUR)

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, stale: 1 })
      expect(changeMails()).toEqual([])
      expect(await state()).toMatchObject({ detailsChangedAt: null })
    })

    it('keeps the guest who stopped since from being written to', async () => {
      const original = scene.contacts.findByRsvp.bind(scene.contacts)
      let reads = 0
      scene.contacts.findByRsvp = async (...args) => {
        reads += 1
        if (reads > 0) return null
        return original(...args)
      }

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, failed: 0 })
      expect(changeMails()).toEqual([])
    })
  })

  describe('the budget', () => {
    /** Twelve guests with an address: more than a batch of ten. */
    const twelve = async (): Promise<void> => {
      for (let n = 1; n <= 12; n += 1) await reply(`guest${n}`, 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
    }
    /** A guests' budget of `perDay` mails a day, all or nothing as the adapter's. */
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

      const report = await scene.sweepGuestMails()

      expect(calls).toEqual([10, 1, 1, 1, 1, 1, 1])
      expect(report).toMatchObject({ sent: 5, skippedBudget: 7 })
      expect(changeMails()).toHaveLength(5)
      expect((await state())?.detailsChangedAt).not.toBeNull()
    })

    it('goes on the next day with the guests not yet told, and counts one change mail for the round', async () => {
      await twelve()
      limit(5)
      await scene.sweepGuestMails()
      scene.clock.advance(DAY)
      await scene.sweepGuestMails()
      scene.clock.advance(DAY)

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 2, skippedBudget: 0 })
      expect(new Set(toldTo()).size).toBe(12)
      expect(changeMails()).toHaveLength(12)
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })
      expect(await unsent()).toBe(0)
    })

    it('does not send again to a guest the relay refused, when the pass comes back for the held ones', async () => {
      await reply('guest1', 'yes')
      await reply('guest2', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
      limit(1)
      scene.mailer.failNextWith('rejected')

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, unsent: 1, skippedBudget: 1 })
      scene.clock.advance(DAY)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1, unsent: 0 })

      expect(toldTo()).toHaveLength(1)
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })
    })

    it('takes ten places once for a full batch and sends the ten', async () => {
      await twelve()
      const { calls } = limit(100)

      const report = await scene.sweepGuestMails()

      expect(calls).toEqual([10, 2])
      expect(report).toMatchObject({ sent: 12 })
    })

    it('counts the guests the limit kept from being told, once the party has started', async () => {
      await twelve()
      limit(5)
      await scene.sweepGuestMails()
      scene.clock.set(new Date('2026-12-13T19:00:00.000Z'))

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, stale: 1 })
      expect(await unsent()).toBe(7)
      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
      expect(await unsent()).toBe(7)
    })

    it('counts a round once as soon as one mail left, and a save after a partial round continues it: nobody is told twice', async () => {
      await twelve()
      limit(5)
      await scene.sweepGuestMails()
      expect(await state()).toMatchObject({ changeMailsSent: 1 })
      expect((await state())?.lastChangeMailAt).not.toBeNull()
      expect((await state())?.changeRoundAt).not.toBeNull()
      expect((await state())?.detailsChangedAt).not.toBeNull()
      const told = new Set(toldTo())

      scene.clock.advance(DAY)
      await edit({ venueName: 'La Ferme' })
      scene.clock.advance(2 * HOUR)
      // The round goes on: neither the day's gap nor the cap of three stand in its way, nor a second count.
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 5 })
      expect(await state()).toMatchObject({ changeMailsSent: 1 })
      for (const address of toldTo().slice(5)) expect(told.has(address)).toBe(false)
      scene.clock.advance(DAY)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 2 })

      expect(changeMails()).toHaveLength(12)
      expect(new Set(toldTo()).size).toBe(12)
      expect(await state()).toMatchObject({
        detailsChangedAt: null,
        changeMailsSent: 1,
        changeRoundAt: null,
      })
      expect(changeMails().at(-1)?.text).toContain('La Ferme')
    })

    it('does not let a partial round be followed by a second one the same day', async () => {
      await twelve()
      limit(5)
      await scene.sweepGuestMails()
      // The partial round stands for the day's change mail: it was counted when the first guest was told.
      expect((await state())?.lastChangeMailAt).toEqual(scene.clock.now())
      expect(await state()).toMatchObject({ changeMailsSent: 1 })
    })

    it('serves the event whose change is the oldest first when the budget is short, not the lowest id', async () => {
      // The wedding sorts after the gala by id, and its change is the older one.
      await scene.save({
        eventId: GALA,
        actorId: STRANGER,
        title: 'Gala',
        venueName: 'Salle',
        ...PARTY,
      })
      await scene.enable({ eventId: GALA, actorId: STRANGER })
      await scene.saveForm({ eventId: GALA, actorId: STRANGER, enabled: true })
      await scene.invites.setChangeTracking(GALA, {
        mailed: trackedDetails((await scene.invites.findByEvent(GALA))!.content),
        changedAt: null,
      })
      const sent = await scene.submit({
        token: (await scene.invites.findByEvent(GALA))!.token.value,
        name: 'Gala guest',
        answer: 'yes',
        adults: 1,
        email: ADDRESS('gala'),
      })
      expect(sent.ok ? 'ok' : sent.error.code).toBe('ok')
      await scene.guestMail.idle()
      await reply('Lea', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(HOUR)
      await scene.save({ eventId: GALA, actorId: STRANGER, venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
      limit(1)

      await scene.sweepGuestMails()

      expect(toldTo()).toEqual([ADDRESS('lea')])
      expect((await scene.invites.findChangeState(GALA))?.detailsChangedAt).not.toBeNull()
    })

    it('tells the host how many mails could not leave until the party has begun, and nothing after it', async () => {
      await scene.invites.addUnsentGuestMails(WEDDING, 2)
      const said = async () => {
        const listed = await scene.list({ eventId: WEDDING, actorId: OWNER })
        return listed.ok ? listed.value.unsentGuestMails : -1
      }

      expect(await said()).toBe(2)
      scene.clock.set(new Date('2026-12-13T17:59:59.000Z'))
      expect(await said()).toBe(2)
      scene.clock.set(new Date('2026-12-13T18:00:00.000Z'))
      expect(await said()).toBe(0)
      expect(await unsent()).toBe(2)
    })

    it('stops the other parts of the sweep when the budget is spent', async () => {
      await twelve()
      limit(0)

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 0, skippedBudget: 12 })
    })
  })

  describe('what changes under the sweep', () => {
    beforeEach(async () => {
      await reply('Lea', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
    })

    it('goes past an event whose change was settled since it was listed', async () => {
      scene.invites.eventsWithPendingChange = async () => [WEDDING, asEventId('evt-gala')]
      await scene.invites.setChangeTracking(WEDDING, {
        mailed: trackedDetails((await scene.invites.findByEvent(WEDDING))!.content),
        changedAt: null,
      })

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, failed: 0 })
    })

    it('closes a round of a party with no start, with no mail and no count', async () => {
      await scene.disable({ eventId: WEDDING, actorId: OWNER })
      await edit({ startsAt: null })
      scene.clock.advance(2 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1, failed: 0 })

      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 0 })
      expect(await unsent()).toBe(0)
    })

    it('does not count a round as closed when a newer change took its place', async () => {
      scene.clock.set(new Date('2026-12-13T17:00:00.000Z'))
      scene.clock.advance(HOUR)
      scene.invites.completeChange = async () => false

      expect(await scene.sweepGuestMails()).toMatchObject({ stale: 0 })
    })
  })

  describe('what cannot be settled', () => {
    beforeEach(async () => {
      await reply('Lea', 'yes')
      await reply('Hugo', 'yes')
      morning()
      await edit({ venueName: 'Le Moulin' })
      scene.clock.advance(2 * HOUR)
    })

    it('settles a relay refusal and tells the others, without trying the refused one again', async () => {
      scene.mailer.failNextWith('rejected')

      const report = await scene.sweepGuestMails()

      expect(report).toMatchObject({ sent: 1, unsent: 1, noticed: 2 })
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 1 })
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, unsent: 0 })
    })

    it('counts no change mail when every one was refused', async () => {
      scene.mailer.failNextWith('rejected').failNextWith('rejected')

      await scene.sweepGuestMails()

      expect(changeMails()).toEqual([])
      expect(await state()).toMatchObject({ detailsChangedAt: null, changeMailsSent: 0 })
    })

    it('holds a guest whose address could not be read, and sends it on the next pass', async () => {
      const original = scene.contacts.findByRsvp.bind(scene.contacts)
      let failures = 1
      scene.contacts.findByRsvp = async (...args) => {
        if (failures > 0) {
          failures -= 1
          throw new Error('disk')
        }
        return original(...args)
      }

      const first = await scene.sweepGuestMails()

      expect(first).toMatchObject({ sent: 1, skippedBudget: 1 })
      expect((await state())?.detailsChangedAt).not.toBeNull()
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(new Set(toldTo()).size).toBe(2)
    })

    it('keeps a newer change a host saved while the mail was leaving', async () => {
      const complete = scene.invites.completeChange.bind(scene.invites)
      scene.invites.completeChange = async (...args) => {
        scene.clock.advance(1000)
        await edit({ venueName: 'La Ferme' })
        return complete(...args)
      }

      await scene.sweepGuestMails()

      // The mail left for both guests and was counted once, whatever was saved meanwhile.
      expect(await state()).toMatchObject({ changeMailsSent: 1 })
      expect((await state())?.detailsChangedAt).not.toBeNull()
      expect(changeMails()).toHaveLength(2)
      scene.invites.completeChange = complete

      // The newer change continues the round: the guests already told are settled, nobody is written to twice.
      scene.clock.advance(2 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      expect(changeMails()).toHaveLength(2)
      expect(await state()).toMatchObject({
        detailsChangedAt: null,
        changeMailsSent: 1,
        changeRoundAt: null,
      })
    })

    it('counts a sweep that cannot read its events as failed, and goes on', async () => {
      scene.invites.eventsWithPendingChange = async () => {
        throw new Error('disk')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
    })

    it('counts an event it cannot read as failed and does not stop for it', async () => {
      scene.events.findById = async () => {
        throw new Error('disk')
      }

      expect(await scene.sweepGuestMails()).toMatchObject({ failed: 1 })
    })
  })
})
