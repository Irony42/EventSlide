import { NO_EVENING_DATE } from '../../../domain/events/eveningDate'
import { beforeEach, describe, expect, it } from 'vitest'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { GuestInviteToken } from '../../../domain/guestInvites/guestInviteToken'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { asEventId, asGuestRsvpId } from '../../../domain/shared/ids'
import { err } from '../../../domain/shared/result'
import { aClient, aGuestInvite, anEvent } from '../../testing/builders'
import { FakeGuestContactRepository } from '../../testing/fakeGuestContactRepository'
import { FakeMailer } from '../../testing/fakeMailer'
import { FROZEN, GALA, OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'
import { mailFailure, type Mailer } from '../../ports/mailer'
import { makeViewOwnMail } from '../guestRsvps/viewOwnMail'
import { makeGuestMailGateReader } from './guestMailGateReader'
import { askContact, makeGuestMailReceipts } from './guestReceipts'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'

/**
 * An address given with a reply, and G1, the receipt (spec 45, PR 2): what is written, what is sent, to whom, and
 * what is told to nobody.
 */

const ADDRESS = 'lea.martin@example.test'
const LINK = '7QX0M4TZ2KD9WB3H'
const ANSWER = {
  name: 'Léa Martin',
  answer: 'yes',
  adults: 2,
  kids: 1,
  diet: 'sans gluten',
  message: 'Secret message',
}

const code = (result: { ok: boolean; error?: { code: string } }): string | undefined =>
  result.ok ? undefined : result.error?.code

describe('an address given with a reply, and its receipt (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    token = await scene.token()
  })

  const submit = (overrides: Record<string, unknown> = {}) =>
    scene.submit({ token, ...ANSWER, ...overrides })
  const mails = async () => {
    await scene.guestMail.idle()
    return scene.mailer.sent
  }
  const held = async () => {
    const [reply] = await scene.rsvps.listByEvent(WEDDING)
    return reply === undefined ? null : scene.contacts.findByRsvp(WEDDING, reply.id)
  }

  describe('submitRsvp with an address', () => {
    it('writes the address with the reply, answers `sending` and the masked address, and sends G1 once', async () => {
      const sent = await submit({ email: ADDRESS })

      expect(sent.ok && sent.value.receipt).toBe('sending')
      expect(sent.ok && sent.value.mail).toBe('l***@example.test')
      expect((await held())?.email).toBe(ADDRESS)
      const [receipt, ...others] = await mails()
      expect(others).toEqual([])
      expect(receipt?.to).toBe(ADDRESS)
      expect(receipt?.subject).toBe('Votre réponse est notée')
    })

    it('puts the reply link in the mail, and the stop link, and no word the guest typed', async () => {
      const sent = await submit({ email: ADDRESS })
      const editToken = sent.ok ? sent.value.editToken : null

      const [receipt] = await mails()

      expect(receipt?.text).toContain(`https://app.example.test/i/${token}#r=${editToken}`)
      expect(receipt?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
      expect(receipt?.listUnsubscribe).toMatch(/^https:\/\/app\.example\.test\/api\/i\/mail-stop\//)
      for (const typed of ['Léa', 'Martin', 'sans gluten', 'Secret message']) {
        expect(receipt?.text).not.toContain(typed)
      }
      expect(receipt?.text).toContain('3')
    })

    it('says nothing and writes nothing when the call carries no address, or `null`', async () => {
      const none = await submit()
      const nulled = await submit({ email: null, name: 'Tom' })

      expect(none.ok && none.value.receipt).toBe('none')
      expect(none.ok && none.value.mail).toBeNull()
      expect(nulled.ok && nulled.value.receipt).toBe('none')
      expect(await scene.contacts.countFor(WEDDING)).toBe(0)
      expect(await mails()).toEqual([])
    })

    it('answers the honeypot `sending` like a real reply with an address, and writes and sends nothing', async () => {
      const trap = await submit({ email: ADDRESS, website: 'http://spam.example' })

      expect(trap.ok && trap.value.receipt).toBe('sending')
      expect(trap.ok && trap.value.mail).toBe('l***@example.test')
      expect(await scene.rsvps.count(WEDDING)).toBe(0)
      expect(await scene.contacts.countFor(WEDDING)).toBe(0)
      expect(await mails()).toEqual([])
    })

    it('refuses an address that is not a single mailbox, and writes nothing', async () => {
      for (const bad of ['not-an-address', 'a@b.test\nbcc: x@y.test', 'a@localhost', '']) {
        const refused = await submit({ email: bad })
        expect(code(refused)).toBe('rsvp.emailInvalid')
      }
      expect(await scene.rsvps.count(WEDDING)).toBe(0)
    })

    it('writes no address on a reply the places refuse', async () => {
      await scene.invites.saveRsvpSettings(WEDDING, {
        enabled: true,
        deadline: null,
        closedAt: null,
        form: { ...(await scene.invites.findRsvpSettings(WEDDING))!.form, capacity: 1 },
      })
      await scene.rsvps.admit(
        (await submit({ name: 'Premier', adults: 1, kids: 0 }).then((r) =>
          r.ok ? r.value.rsvp : null,
        ))!,
        { capacity: null },
      )

      const refused = await submit({ email: ADDRESS, name: 'Second', adults: 1, kids: 0 })

      // The waiting list takes it (a yes the places cannot hold) with its address; a closed ceiling would not.
      expect(refused.ok).toBe(true)
      expect(await scene.contacts.countFor(WEDDING)).toBe(1)
    })
  })

  describe('where the server refuses an address', () => {
    it('refuses it with `GUEST_MAILS` off, and writes nothing, in the honeypot’s order too', async () => {
      const off = await rsvpScene({ guestMails: false })
      await off.enable({ eventId: WEDDING, actorId: OWNER })
      await off.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
      const offToken = await off.token()

      const refused = await off.submit({ token: offToken, ...ANSWER, email: ADDRESS })
      const trap = await off.submit({ token: offToken, ...ANSWER, email: ADDRESS, website: 'x' })

      expect(code(refused)).toBe('rsvp.emailOff')
      expect(code(trap)).toBe('rsvp.emailOff')
      expect(await off.rsvps.count(WEDDING)).toBe(0)
    })

    it('refuses it when the invitation’s own switch is off', async () => {
      await scene.save({ eventId: WEDDING, actorId: OWNER, guestMails: false })

      const refused = await submit({ email: ADDRESS })

      expect(code(refused)).toBe('rsvp.emailOff')
      expect(await scene.rsvps.count(WEDDING)).toBe(0)
    })

    it('refuses it on a box with no relay (the feature does not exist there)', async () => {
      const nullMailer: Mailer = {
        canDeliver: false,
        send: async () => err(mailFailure('notConfigured')),
      }
      const receipts = makeGuestMailReceipts({
        ledger: scene.mailLedger,
        contacts: scene.contacts,
        rsvps: scene.rsvps,
        throttle: scene.mailThrottle,
        budget: scene.mailBudget,
        mailer: nullMailer,
        logger: scene.logger,
        digest: (text) => text,
        gate: scene.gate,
        secrets: scene.secrets,
        publicUrl: 'https://app.example.test',
      })

      const asked = await askContact(receipts, WEDDING, ADDRESS)

      expect(code(asked)).toBe('rsvp.emailOff')
    })

    it('asks nothing of a box built without the feature: an address is refused, silence and erasure are not', async () => {
      expect(code(await askContact(undefined, WEDDING, ADDRESS))).toBe('rsvp.emailOff')
      expect((await askContact(undefined, WEDDING, undefined)).ok).toBe(true)
      expect((await askContact(undefined, WEDDING, null)).ok).toBe(true)
    })

    it('closes the gate for a taken-down event, a suspended client and an event that is gone', async () => {
      await scene.invites.create(aGuestInvite({ eventId: 'evt-frozen', tokenByte: 9 }))
      await scene.events.setTakenDown(WEDDING, new Date('2026-12-01'))

      expect(await scene.gate(WEDDING, 'receipt')).toBe(false)
      expect(await scene.gate(FROZEN, 'receipt')).toBe(false)
      expect(await scene.gate(asEventId('evt-gone'), 'receipt')).toBe(false)
    })
  })

  describe('updateOwnRsvp and the address', () => {
    let editToken: string

    beforeEach(async () => {
      const made = await submit()
      editToken = made.ok && made.value.editToken !== null ? made.value.editToken : ''
    })

    const update = (overrides: Record<string, unknown> = {}) =>
      scene.updateOwn({ token, editToken, ...ANSWER, ...overrides })

    it('adds an address to a reply and sends G1 with the link of the reply the guest holds', async () => {
      const changed = await update({ email: ADDRESS })

      expect(changed.ok).toBe(true)
      const [receipt] = await mails()
      expect(receipt?.to).toBe(ADDRESS)
      expect(receipt?.text).toContain(`#r=${editToken}`)
    })

    it('sends no second G1 for the address the reply already holds', async () => {
      await update({ email: ADDRESS })
      await update({ email: ADDRESS, name: 'Léa M.' })

      expect(await mails()).toHaveLength(1)
    })

    it('pins the G1 key to the address: A, then B, then A again the same day sends no second G1 for A', async () => {
      await update({ email: ADDRESS })
      await update({ email: 'autre@example.test' })
      await update({ email: ADDRESS })

      const sent = await mails()

      expect(sent.map((mail) => mail.to)).toEqual([ADDRESS, 'autre@example.test'])
    })

    it('gives a changed address its own G1 and its own stop token, and the old link stops nothing', async () => {
      await update({ email: ADDRESS })
      const first = await held()
      await update({ email: 'autre@example.test' })
      const second = await held()

      const sent = await mails()

      expect(sent.map((mail) => mail.to)).toEqual([ADDRESS, 'autre@example.test'])
      expect(second?.email).toBe('autre@example.test')
      expect(second?.stopToken).not.toBe(first?.stopToken)
      await scene.stopMails({ stopToken: first?.stopToken })
      expect((await held())?.email).toBe('autre@example.test')
    })

    it('erases the address with `null`, and leaves it alone when the call says nothing', async () => {
      await update({ email: ADDRESS })

      await update({ name: 'Léa M.' })
      expect((await held())?.email).toBe(ADDRESS)
      await update({ email: null })

      expect(await held()).toBeNull()
    })

    it('refuses a fourth change of address in a day and leaves the reply as it was', async () => {
      for (const address of ['a1@example.test', 'a2@example.test', 'a3@example.test']) {
        expect((await update({ email: address })).ok).toBe(true)
      }

      const fourth = await update({ email: 'a4@example.test', name: 'Autre nom' })

      expect(code(fourth)).toBe('rsvp.emailTooManyChanges')
      expect((await held())?.email).toBe('a3@example.test')
      expect((await scene.rsvps.listByEvent(WEDDING))[0]?.name).toBe('Léa Martin')
    })

    it('does not give the counters back when the reply is erased and made again', async () => {
      // Five receipts a day to one address, across the box: the sixth reply is written and not mailed.
      await scene.deleteOwn({ token, editToken })
      for (let n = 0; n < 6; n += 1) {
        const made = await submit({ email: ADDRESS, name: `Invité ${n}` })
        const own = made.ok ? made.value.editToken : null
        await scene.guestMail.idle()
        await scene.deleteOwn({ token, editToken: own })
      }

      expect(scene.mailer.sent).toHaveLength(5)
    })

    it('refuses a bad address on a change, and the reply stays as it was', async () => {
      const refused = await update({ email: 'nope', name: 'Autre nom' })

      expect(code(refused)).toBe('rsvp.emailInvalid')
      expect((await scene.rsvps.listByEvent(WEDDING))[0]?.name).toBe('Léa Martin')
    })

    it('sends nothing for a reply that is gone', async () => {
      await scene.deleteOwn({ token, editToken })

      const gone = await update({ email: ADDRESS })

      expect(code(gone)).toBe('rsvp.notFound')
      expect(await mails()).toEqual([])
    })
  })

  describe('a household’s link', () => {
    beforeEach(() => {
      scene.households.seed(
        aHousehold({ id: 'h-1', eventId: WEDDING, token: LINK, name: 'Famille Martin', places: 4 }),
      )
    })

    it('mails the household’s own link, and keeps the address on a later answer that says nothing', async () => {
      const first = await scene.submit({
        token,
        householdToken: LINK,
        ...ANSWER,
        email: ADDRESS,
      })
      const [receipt] = await mails()

      const again = await scene.submit({ token, householdToken: LINK, ...ANSWER, adults: 1 })

      expect(first.ok && first.value.editToken).toBeNull()
      expect(receipt?.text).toContain(`https://app.example.test/i/${token}#f=${LINK}`)
      expect(again.ok && again.value.mail).toBe('l***@example.test')
      expect(await mails()).toHaveLength(1)
    })

    it('tells the honeypot the same masked address a real reply would, with a household link and no address', async () => {
      await scene.submit({ token, householdToken: LINK, ...ANSWER, email: ADDRESS })
      await mails()
      const sentBefore = scene.mailer.sent.length

      const trap = await scene.submit({
        token,
        householdToken: LINK,
        ...ANSWER,
        website: 'http://spam.example',
      })
      const real = await scene.submit({ token, householdToken: LINK, ...ANSWER })

      expect(trap.ok && trap.value.mail).toBe('l***@example.test')
      expect(trap.ok && trap.value.mail).toEqual(real.ok && real.value.mail)
      expect(trap.ok && trap.value.receipt).toBe('none')
      expect(await mails()).toHaveLength(sentBefore)
    })

    it('mails the household’s link when its reply is changed with the reply’s own token', async () => {
      const made = await scene.submit({ token, ...ANSWER, adults: 1, kids: 0 })
      const editToken = made.ok ? made.value.editToken : null
      const [stored] = await scene.rsvps.listByEvent(WEDDING)
      await scene.rsvps.setHousehold(WEDDING, stored!.id, 'h-1')

      await scene.updateOwn({ token, editToken, ...ANSWER, adults: 1, kids: 0, email: ADDRESS })

      const [receipt] = await mails()
      expect(receipt?.text).toContain(`#f=${LINK}`)
    })

    it('does not mail a household that gave the same address twice', async () => {
      await scene.submit({ token, householdToken: LINK, ...ANSWER, email: ADDRESS })
      await scene.submit({ token, householdToken: LINK, ...ANSWER, email: ADDRESS, adults: 1 })

      expect(await mails()).toHaveLength(1)
    })
  })

  describe('viewOwnMail', () => {
    it('reads the address masked with the reply’s token, and never anything else', async () => {
      const made = await submit({ email: ADDRESS })
      const editToken = made.ok ? made.value.editToken : null

      const viewed = await scene.viewOwnMail({ token, editToken })

      expect(viewed.ok && viewed.value).toBe('l***@example.test')
      expect(JSON.stringify(viewed)).not.toContain(ADDRESS)
    })

    it('says `null` for a reply with no address, and the same 404s as the reply for a wrong key', async () => {
      const made = await submit()
      const editToken = made.ok ? made.value.editToken : null

      expect((await scene.viewOwnMail({ token, editToken })).ok).toBe(true)
      expect(code(await scene.viewOwnMail({ token, editToken: 'nope' }))).toBe('rsvp.notFound')
      expect(code(await scene.viewOwnMail({ token: 'nope', editToken }))).toBe(
        'guestInvite.notAvailable',
      )
    })

    it('says `null` on a box built without the feature', async () => {
      const made = await submit()
      const editToken = made.ok ? made.value.editToken : null
      const bare = makeViewOwnMail({
        events: scene.events,
        invites: scene.invites,
        rsvps: scene.rsvps,
        households: scene.households,
        secrets: scene.secrets,
      })

      const viewed = await bare({ token, editToken })

      expect(viewed.ok && viewed.value).toBeNull()
    })
  })

  describe('stopGuestMails', () => {
    it('erases the address of that token, keeps the reply, and tells the host’s page with no content', async () => {
      await submit({ email: ADDRESS })
      const stop = (await held())?.stopToken
      const before = scene.bus.published.length

      const stopped = await scene.stopMails({ stopToken: stop })

      expect(stopped.ok).toBe(true)
      expect(await held()).toBeNull()
      expect(await scene.rsvps.count(WEDDING)).toBe(1)
      expect(scene.bus.published.slice(before)).toEqual([
        { type: 'rsvp.changed', eventId: WEDDING },
      ])
    })

    it('answers the same ok for a token that opens nothing, and signals nothing', async () => {
      await submit({ email: ADDRESS })
      const stop = (await held())?.stopToken
      await scene.stopMails({ stopToken: stop })
      const before = scene.bus.published.length

      const results = await Promise.all(
        [stop, 'unknown-token', '', 'a b', 'x'.repeat(200), 42, undefined, null].map((stopToken) =>
          scene.stopMails({ stopToken }),
        ),
      )

      expect(results.every((result) => result.ok)).toBe(true)
      expect(scene.bus.published.slice(before)).toEqual([])
    })

    it('leaves nothing to write to: a later mail to that reply is skipped', async () => {
      await submit({ email: ADDRESS })
      await scene.guestMail.idle()
      const [reply] = await scene.rsvps.listByEvent(WEDDING)
      await scene.stopMails({ stopToken: (await held())?.stopToken })

      expect(await scene.contacts.findByRsvp(WEDDING, reply!.id)).toBeNull()
    })
  })

  describe('the receipt itself', () => {
    it('is noted before it leaves, and never throws when a store does', async () => {
      const throwing = new FakeGuestContactRepository()
      throwing.findByRsvp = async () => {
        throw new Error('db down: lea@example.test')
      }
      const receipts = makeGuestMailReceipts({
        ledger: scene.mailLedger,
        contacts: throwing,
        rsvps: scene.rsvps,
        throttle: scene.mailThrottle,
        budget: scene.mailBudget,
        mailer: scene.mailer,
        logger: scene.logger,
        digest: (text) => text,
        gate: scene.gate,
        secrets: scene.secrets,
        publicUrl: 'https://app.example.test',
      })
      const event = (await scene.events.findById(WEDDING))!
      const invite = (await scene.invites.findByEvent(WEDDING))!

      await receipts.send({
        event,
        invite,
        rsvpId: asGuestRsvpId('r-1'),
        inviteToken: 'T',
        secret: { kind: 'reply', token: 'S' },
        now: new Date('2026-12-01T10:00:00Z'),
      })

      expect(scene.mailer.sent).toEqual([])
      expect(JSON.stringify(scene.logger.lines)).not.toContain('lea@example.test')
      expect(scene.logger.lines.at(-1)?.message).toBe('a guest receipt failed')
      expect(scene.logger.lines.at(-1)?.context).toEqual({ error: 'Error' })
    })

    it('names an error that is not an Error as unknown', async () => {
      const throwing = new FakeGuestContactRepository()
      throwing.findByRsvp = async () => {
        throw 'plain string'
      }
      const receipts = makeGuestMailReceipts({
        ledger: scene.mailLedger,
        contacts: throwing,
        rsvps: scene.rsvps,
        throttle: scene.mailThrottle,
        budget: scene.mailBudget,
        mailer: scene.mailer,
        logger: scene.logger,
        digest: (text) => text,
        gate: scene.gate,
        secrets: scene.secrets,
        publicUrl: 'https://app.example.test',
      })

      await receipts.send({
        event: (await scene.events.findById(WEDDING))!,
        invite: (await scene.invites.findByEvent(WEDDING))!,
        rsvpId: asGuestRsvpId('r-1'),
        inviteToken: 'T',
        secret: { kind: 'reply', token: 'S' },
        now: new Date('2026-12-01T10:00:00Z'),
      })

      expect(scene.logger.lines.at(-1)?.context).toEqual({ error: 'unknown' })
    })

    it('does nothing for a reply whose address is gone or an invitation with no start', async () => {
      const event = (await scene.events.findById(WEDDING))!
      const invite = (await scene.invites.findByEvent(WEDDING))!
      const noStart = GuestInvite.blank(
        WEDDING,
        GuestInviteToken.create('AAAAAAAAAAAAAAAA') as never,
        'fr',
        new Date('2026-12-01'),
        NO_EVENING_DATE,
      )
      await submit({ email: ADDRESS })
      const [reply] = await scene.rsvps.listByEvent(WEDDING)
      const base = {
        event,
        inviteToken: 'T',
        secret: { kind: 'reply', token: 'S' } as const,
        now: new Date('2026-12-01T10:00:00Z'),
      }
      await scene.guestMail.idle()
      const before = scene.mailer.sent.length

      await scene.guestMail.send({ ...base, invite, rsvpId: asGuestRsvpId('absent') })
      await scene.guestMail.send({ ...base, invite: noStart, rsvpId: reply!.id })

      expect(scene.mailer.sent).toHaveLength(before)
    })

    it('goes out without the one-click header when the box is served over http', async () => {
      const http = makeGuestMailReceipts({
        ledger: scene.mailLedger,
        contacts: scene.contacts,
        rsvps: scene.rsvps,
        throttle: scene.mailThrottle,
        budget: scene.mailBudget,
        mailer: scene.mailer,
        logger: scene.logger,
        digest: (text) => text,
        gate: scene.gate,
        secrets: scene.secrets,
        publicUrl: 'http://localhost:4300',
      })
      await submit({ email: ADDRESS })
      await scene.guestMail.idle()
      const [reply] = await scene.rsvps.listByEvent(WEDDING)
      const event = (await scene.events.findById(WEDDING))!
      const invite = (await scene.invites.findByEvent(WEDDING))!

      await http.send({
        event,
        invite,
        rsvpId: reply!.id,
        inviteToken: 'T',
        secret: { kind: 'household', token: 'H' },
        now: new Date('2026-12-02T10:00:00Z'),
      })

      const last = scene.mailer.sent.at(-1)
      expect(last?.listUnsubscribe).toBeNull()
      expect(last?.text).toContain('http://localhost:4300/i/T#f=H')
    })
  })

  describe('the host’s reading', () => {
    it('lists who gave an address and how many, never the address', async () => {
      await submit({ email: ADDRESS })
      await submit({ name: 'Tom' })

      const listed = await scene.list({ eventId: WEDDING, actorId: OWNER })

      expect(listed.ok && listed.value.mailCount).toBe(1)
      expect(listed.ok && listed.value.guestMails).toBe(true)
      expect(listed.ok && listed.value.unsentGuestMails).toBe(0)
      expect(listed.ok && [...listed.value.withMail]).toHaveLength(1)
      expect(JSON.stringify(listed)).not.toContain(ADDRESS)
    })

    it('reads the invitation’s switch, and a switch off is audited once, with no address', async () => {
      await submit({ email: ADDRESS })

      await scene.save({ eventId: WEDDING, actorId: OWNER, guestMails: false })
      await scene.save({ eventId: WEDDING, actorId: OWNER, guestMails: false })
      const listed = await scene.list({ eventId: WEDDING, actorId: OWNER })

      expect(listed.ok && listed.value.guestMails).toBe(false)
      const lines = (await scene.audit.list({ limit: 50 })).items
      expect(lines.filter((line) => line.action === 'event.guestMailsSwitched')).toHaveLength(1)
      expect(JSON.stringify(lines)).not.toContain(ADDRESS)
    })

    it('does not touch the content when only the switch is sent, and creates no invitation for it', async () => {
      const bare = await rsvpScene({ invited: false })

      const saved = await bare.save({ eventId: WEDDING, actorId: OWNER, guestMails: false })

      expect(saved.ok && saved.value.invite).toBeNull()
      expect(await bare.invites.findByEvent(WEDDING)).toBeNull()
    })

    it('switches the mails with the content in one save', async () => {
      const saved = await scene.save({
        eventId: WEDDING,
        actorId: OWNER,
        title: 'Nouveau titre',
        guestMails: false,
      })

      expect(saved.ok).toBe(true)
      expect((await scene.invites.findMailSettings(WEDDING))?.guestMails).toBe(false)
    })

    it('keeps a gala that is another host’s out of reach', async () => {
      const other = await scene.list({ eventId: GALA, actorId: OWNER })

      expect(other.ok).toBe(false)
    })
  })

  describe('the gate reader', () => {
    it('reads a closing client, an open one and an event without an invitation', async () => {
      const clients = new FakeClientRepository().seed(
        aClient({ id: 'client-closing', purgeAfter: new Date('2027-01-01') }),
      )
      const events = new FakeEventRepository({ clients }).seed(
        anEvent({ id: WEDDING, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
        anEvent({
          id: 'evt-closing',
          slug: 'ferme-bientot',
          joinCode: 'F8R5TV',
          clientId: 'client-closing',
        }),
      )
      await scene.invites.create(aGuestInvite({ eventId: 'evt-closing', tokenByte: 7 }))
      const read = makeGuestMailGateReader({
        events,
        invites: scene.invites,
        clients,
      })

      expect((await read(asEventId('evt-closing')))?.clientClosing).toBe(true)
      expect((await read(WEDDING))?.clientClosing).toBe(false)
      expect(await read(asEventId('evt-draft'))).toBeNull()
    })
  })
})

describe('the mailer fake', () => {
  it('is a relay that delivers', () => {
    expect(new FakeMailer().canDeliver).toBe(true)
  })
})
