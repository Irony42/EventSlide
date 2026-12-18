import { describe, expect, it } from 'vitest'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import {
  GUEST_MAILS_PER_ADDRESS_PER_DAY,
  GUEST_MAILS_PER_EVENT_PER_DAY,
  RECEIPTS_PER_ADDRESS_PER_DAY,
  RECOVERS_PER_ADDRESS_PER_DAY,
  throttleScopeOfAddress,
  throttleScopeOfEvent,
} from '../../../domain/guestMail/guestMailLimits'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import { asEventId, asGuestRsvpId } from '../../../domain/shared/ids'
import { err } from '../../../domain/shared/result'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeGuestContactRepository } from '../../testing/fakeGuestContactRepository'
import { FakeGuestMailLedger } from '../../testing/fakeGuestMailLedger'
import { FakeGuestMailThrottle } from '../../testing/fakeGuestMailThrottle'
import { FakeGuestRsvpRepository } from '../../testing/fakeGuestRsvpRepository'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { FakeMailer } from '../../testing/fakeMailer'
import { mailFailure, type Mailer } from '../../ports/mailer'
import {
  deliverGuestMail,
  type GuestDeliveryOutcome,
  type GuestMailInput,
} from './deliverGuestMail'

/**
 * The order every mail to a guest follows (spec 45, ADR 0030): what is noted, what is counted and what leaves, for
 * each way the send can end.
 */

/** No relay configured: what the composition root wires with no SMTP. */
const nullMailer: Mailer = {
  canDeliver: false,
  send: async () => err(mailFailure('notConfigured')),
}

const EVENT = asEventId('evt-wedding')
const RSVP = asGuestRsvpId('r-1')
const NOW = new Date('2027-05-13T12:00:00.000Z')
const DAY = '2027-05-13'
const EMAIL = 'lea@example.test'
const digest = (text: string): string => `sha:${text}`

const world = (
  options: { mailer?: Mailer; budgetMax?: number | null; guestMax?: number | null } = {},
) => {
  const contacts = new FakeGuestContactRepository()
  const ledger = new FakeGuestMailLedger().withContacts(contacts)
  const rsvps = new FakeGuestRsvpRepository({ contacts, mailLedger: ledger })
  const throttle = new FakeGuestMailThrottle()
  const budget = new FakeMailBudget(options.budgetMax ?? null, options.guestMax ?? null)
  const mailer = new FakeMailer()
  const logger = new CapturingLogger()
  const gateState = { open: true }
  const deps = {
    ledger,
    contacts,
    rsvps,
    throttle,
    budget,
    mailer: options.mailer ?? mailer,
    logger,
    digest,
    gate: async () => gateState.open,
  }

  /** A reply with an address, as `admit` stores both. */
  const reply = async (
    id: string,
    answer: 'yes' | 'maybe' | 'no' | 'waitlist' = 'yes',
    email: string | null = EMAIL,
  ) => {
    const outcome = await rsvps.admit(aRsvp({ id, eventId: EVENT, answer }), {
      capacity: null,
      ...(email === null ? {} : { contact: { email, stopToken: `STOP-${id}` } }),
    })
    ledger.withReplies({ rsvpId: asGuestRsvpId(id), eventId: EVENT })
    return outcome
  }

  const deliver = (over: Partial<GuestMailInput> = {}): Promise<GuestDeliveryOutcome> =>
    deliverGuestMail(deps, {
      eventId: EVENT,
      rsvpId: RSVP,
      kind: 'promoted',
      key: 'p',
      fresh: true,
      quiet: false,
      now: NOW,
      build: (to) => ({ to, subject: 'Une place', text: 'Corps' }),
      ...over,
    })

  return { ...deps, mailerFake: mailer, reply, deliver, gateState }
}

describe('deliverGuestMail', () => {
  describe('a mail that leaves', () => {
    it('sends to the address of the reply, noted before it left, with one place of the guests budget', async () => {
      const w = world()
      await w.reply('r-1')

      const outcome = await w.deliver()

      expect(outcome).toBe('sent')
      expect(w.mailerFake.sent).toEqual([
        expect.objectContaining({ to: EMAIL, subject: 'Une place', text: 'Corps' }),
      ])
      expect(w.ledger.noted).toEqual([{ rsvpId: 'r-1', kind: 'promoted', key: 'p' }])
      expect(await w.budget.usedByGuests(DAY)).toBe(1)
      expect(await w.throttle.used(throttleScopeOfEvent(EVENT), 'all', DAY)).toBe(1)
    })

    it('records the mail as sent only once the relay accepted it', async () => {
      const w = world()
      await w.reply('r-1')

      expect(await w.deliver()).toBe('sent')

      expect(await w.ledger.hasSent(RSVP, 'promoted', 'p')).toBe(true)
    })

    it('does not count a mail the relay refused, nor one that was stale, gone or skipped, as sent', async () => {
      const w = world()
      await w.reply('r-1')
      w.mailerFake.failNextWith('rejected')

      expect(await w.deliver()).toBe('refused')
      expect(await w.deliver({ kind: 'eve', key: 'a', fresh: false })).toBe('stale')
      expect(await w.deliver({ kind: 'maybeNudge', key: 'b' })).toBe('skipped')

      expect(await w.ledger.hasSent(RSVP, 'promoted', 'p')).toBe(false)
      expect(await w.ledger.hasSent(RSVP, 'eve', 'a')).toBe(false)
      expect(await w.ledger.hasSent(RSVP, 'maybeNudge', 'b')).toBe(false)
    })

    it('hands the builder the address, the contact and the reply it read now', async () => {
      const w = world()
      await w.reply('r-1')
      const seen: unknown[] = []

      await w.deliver({
        build: (to, contact, rsvp) => {
          seen.push(to.value, contact.stopToken, rsvp.answer)
          return { to, subject: 's', text: 't' }
        },
      })

      expect(seen).toEqual([EMAIL, 'STOP-r-1', 'yes'])
    })

    it('carries a List-Unsubscribe the builder gave, as the relay will write it', async () => {
      const w = world()
      await w.reply('r-1')

      await w.deliver({
        build: (to) => ({
          to,
          subject: 's',
          text: 't',
          listUnsubscribe: { url: 'https://photos.example.test/api/i/mail-stop/X' },
        }),
      })

      expect(w.mailerFake.sent[0]?.listUnsubscribe).toBe(
        'https://photos.example.test/api/i/mail-stop/X',
      )
    })

    it('sends a mail once: the second call finds it noted and sends nothing', async () => {
      const w = world()
      await w.reply('r-1')

      const first = await w.deliver()
      const second = await w.deliver()

      expect([first, second]).toEqual(['sent', 'lost'])
      expect(w.mailerFake.sent).toHaveLength(1)
    })

    it('does not take a place a caller already took, and still counts the day against the event ceiling', async () => {
      const w = world({ guestMax: 0 })
      await w.reply('r-1')

      const outcome = await w.deliver({ budget: 'held' })

      expect(outcome).toBe('sent')
      expect(await w.budget.usedByGuests(DAY)).toBe(0)
    })
  })

  describe('no relay', () => {
    it('does nothing and notes nothing: the feature does not exist without a relay', async () => {
      const w = world({ mailer: nullMailer })
      await w.reply('r-1')

      expect(await w.deliver()).toBe('noRelay')
      expect(w.ledger.noted).toEqual([])
      expect(await w.budget.usedByGuests(DAY)).toBe(0)
    })
  })

  describe('a mail that is no longer worth sending', () => {
    it('is noted without being sent, so it is not looked at again', async () => {
      const w = world()
      await w.reply('r-1')

      expect(await w.deliver({ fresh: false })).toBe('stale')
      expect(w.mailerFake.sent).toEqual([])
      expect(w.ledger.noted).toHaveLength(1)
      expect(await w.budget.usedByGuests(DAY)).toBe(0)
      expect(await w.deliver()).toBe('lost')
    })
  })

  describe('quiet hours', () => {
    it('waits for the next pass: nothing noted, nothing counted, nothing sent', async () => {
      const w = world()
      await w.reply('r-1')

      expect(await w.deliver({ quiet: true })).toBe('quiet')
      expect(w.ledger.noted).toEqual([])
      expect(await w.budget.usedByGuests(DAY)).toBe(0)
      expect(await w.deliver()).toBe('sent')
    })

    it('lets a stale mail be settled even in the quiet hours? no: stale is judged first, as for the hosts', async () => {
      const w = world()
      await w.reply('r-1')

      expect(await w.deliver({ fresh: false, quiet: true })).toBe('stale')
    })
  })

  describe('the gate', () => {
    it('settles a mail as skipped, and writes to nobody, when the gate is closed', async () => {
      const w = world()
      await w.reply('r-1')
      w.gateState.open = false

      expect(await w.deliver()).toBe('closed')

      expect(w.mailerFake.sent).toEqual([])
      expect(w.ledger.noted).toHaveLength(1)
      expect(await w.ledger.hasSent(RSVP, 'promoted', 'p')).toBe(false)
      expect(await w.budget.usedByGuests(DAY)).toBe(0)
      expect(await w.throttle.used(throttleScopeOfEvent(EVENT), 'all', DAY)).toBe(0)
    })

    it('asks the gate for the event and the kind', async () => {
      const w = world()
      await w.reply('r-1')
      const asked: unknown[] = []

      await deliverGuestMail(
        { ...w, gate: async (eventId, kind) => (asked.push(eventId, kind), true) },
        {
          eventId: EVENT,
          rsvpId: RSVP,
          kind: 'eve',
          key: 'e',
          fresh: true,
          quiet: false,
          now: NOW,
          build: (to) => ({ to, subject: 's', text: 't' }),
        },
      )

      expect(asked).toEqual([EVENT, 'eve'])
    })

    it('is asked before the relay is: a closed gate with no relay says there is no relay', async () => {
      const w = world({ mailer: nullMailer })
      w.gateState.open = false

      expect(await w.deliver()).toBe('noRelay')
    })
  })

  describe('the reply and its address, read again', () => {
    it('settles a mail for a reply that is gone', async () => {
      const w = world()

      expect(await w.deliver()).toBe('gone')
      expect(w.mailerFake.sent).toEqual([])
    })

    it('settles a mail for a reply that has no address (never given, or stopped)', async () => {
      const w = world()
      await w.reply('r-1', 'yes', null)

      expect(await w.deliver()).toBe('skipped')
      expect(w.ledger.noted).toHaveLength(1)
      expect(w.mailerFake.sent).toEqual([])
    })

    it('sends nothing to a guest who stops between the read and the claim', async () => {
      const w = world()
      await w.reply('r-1')
      const racing = {
        ...w,
        contacts: {
          findByRsvp: async (eventId: typeof EVENT, rsvpId: typeof RSVP) => {
            const found = await w.contacts.findByRsvp(eventId, rsvpId)
            await w.contacts.removeByStopToken('STOP-r-1')
            return found
          },
        },
      }

      const outcome = await deliverGuestMail(racing, {
        eventId: EVENT,
        rsvpId: RSVP,
        kind: 'promoted',
        key: 'p',
        fresh: true,
        quiet: false,
        now: NOW,
        build: (to) => ({ to, subject: 's', text: 't' }),
      })

      expect(outcome).toBe('lost')
      expect(w.mailerFake.sent).toEqual([])
    })

    it('settles a mail for a reply whose address was stopped meanwhile', async () => {
      const w = world()
      await w.reply('r-1')
      await w.contacts.removeByStopToken('STOP-r-1')

      expect(await w.deliver()).toBe('skipped')
    })

    it.each([
      ['promoted', 'maybe'],
      ['promoted', 'no'],
      ['eve', 'waitlist'],
      ['maybeNudge', 'yes'],
      ['album', 'waitlist'],
    ] satisfies [GuestMailKind, 'yes' | 'maybe' | 'no' | 'waitlist'][])(
      'writes no %s to a reply that now says %s',
      async (kind, answer) => {
        const w = world()
        await w.reply('r-1', answer)

        expect(await w.deliver({ kind })).toBe('skipped')
        expect(w.mailerFake.sent).toEqual([])
      },
    )

    it('writes a receipt whatever the answer, because the mail is about the reply', async () => {
      const w = world()
      await w.reply('r-1', 'no')

      expect(await w.deliver({ kind: 'receipt', key: 'once' })).toBe('sent')
    })

    it('never writes to a reply the host typed, which has no address anyway', async () => {
      const w = world()
      await w.rsvps.admit(aRsvp({ id: 'h-1', eventId: EVENT, source: 'host' }), {
        capacity: null,
        contact: { email: EMAIL, stopToken: 'STOP-h' },
      })
      w.ledger.withReplies({ rsvpId: asGuestRsvpId('h-1'), eventId: EVENT })

      expect(await w.deliver({ rsvpId: asGuestRsvpId('h-1') })).toBe('skipped')
    })

    it("applies the caller's own condition to the reply as it is now", async () => {
      const w = world()
      await w.reply('r-1')

      expect(await w.deliver({ recheck: () => false })).toBe('skipped')
      expect(w.mailerFake.sent).toEqual([])
      const again = world()
      await again.reply('r-1')
      expect(await again.deliver({ recheck: (rsvp) => rsvp.answer === 'yes' })).toBe('sent')
    })

    it('settles a mail for an address the box would not hold (a row from an older rule)', async () => {
      const w = world()
      await w.reply('r-1', 'yes', 'not an address')

      expect(await w.deliver()).toBe('skipped')
    })
  })

  describe('the counters that do not live with the reply', () => {
    it.each([
      ['receipt', RECEIPTS_PER_ADDRESS_PER_DAY],
      ['recover', RECOVERS_PER_ADDRESS_PER_DAY],
    ] as const)(
      'stops a %s at its per-address ceiling across replies and events, without noting or counting it',
      async (kind, ceiling) => {
        const w = world()
        for (let i = 0; i < ceiling; i += 1) await w.reply(`r-${i}`)
        for (let i = 0; i < ceiling; i += 1) {
          expect(await w.deliver({ rsvpId: asGuestRsvpId(`r-${i}`), kind, key: `k${i}` })).toBe(
            'sent',
          )
        }
        await w.reply('r-more')
        const notedBefore = w.ledger.noted.length

        const outcome = await w.deliver({ rsvpId: asGuestRsvpId('r-more'), kind, key: 'more' })

        expect(outcome).toBe('throttled')
        expect(w.ledger.noted).toHaveLength(notedBefore)
        expect(await w.budget.usedByGuests(DAY)).toBe(ceiling)
        expect(await w.throttle.used(throttleScopeOfAddress(digest(EMAIL)), kind, DAY)).toBe(
          ceiling,
        )
      },
    )

    it('keys the counter by the digest of the normalised address, so a mailbox is one count whatever the case', async () => {
      const w = world()
      await w.reply('r-1', 'yes', 'lea@example.test')
      await w.deliver({ kind: 'receipt', key: 'once' })

      expect(await w.throttle.used(`addr:sha:${EMAIL}`, 'receipt', DAY)).toBe(1)
      expect(JSON.stringify(w.logger.lines)).not.toContain(EMAIL)
    })

    it('does not count a mail kind that has no per-address ceiling against the address', async () => {
      const w = world()
      await w.reply('r-1')
      await w.deliver({ kind: 'promoted' })

      expect(await w.throttle.used(throttleScopeOfAddress(digest(EMAIL)), 'promoted', DAY)).toBe(0)
    })

    it('stops every kind at ten a day to one address across the box, whatever the kinds', async () => {
      const w = world()
      for (let i = 0; i <= GUEST_MAILS_PER_ADDRESS_PER_DAY; i += 1) await w.reply(`r-${i}`)
      for (let i = 0; i < GUEST_MAILS_PER_ADDRESS_PER_DAY; i += 1) {
        expect(await w.deliver({ rsvpId: asGuestRsvpId(`r-${i}`), key: `k${i}` })).toBe('sent')
      }

      const outcome = await w.deliver({
        rsvpId: asGuestRsvpId(`r-${GUEST_MAILS_PER_ADDRESS_PER_DAY}`),
        kind: 'eve',
        key: 'more',
      })

      expect(outcome).toBe('throttled')
      expect(await w.throttle.used(throttleScopeOfAddress(digest(EMAIL)), 'all', DAY)).toBe(
        GUEST_MAILS_PER_ADDRESS_PER_DAY,
      )
      expect(await w.deliver({ now: new Date('2027-05-14T12:00:00.000Z') })).toBe('sent')
    })

    it('gives the places of the address back when the event is full: a mail that does not go costs nothing', async () => {
      const w = world()
      for (let i = 0; i < GUEST_MAILS_PER_EVENT_PER_DAY; i += 1) {
        await w.throttle.take(
          throttleScopeOfEvent(EVENT),
          'all',
          DAY,
          GUEST_MAILS_PER_EVENT_PER_DAY,
        )
      }
      await w.reply('r-1')

      expect(await w.deliver({ kind: 'receipt', key: 'once' })).toBe('throttled')

      const address = throttleScopeOfAddress(digest(EMAIL))
      expect(await w.throttle.used(address, 'receipt', DAY)).toBe(0)
      expect(await w.throttle.used(address, 'all', DAY)).toBe(0)
    })

    it('stops every kind at the per-event ceiling, and lets the next day through', async () => {
      const w = world()
      for (let i = 0; i < GUEST_MAILS_PER_EVENT_PER_DAY; i += 1) {
        await w.throttle.take(
          throttleScopeOfEvent(EVENT),
          'all',
          DAY,
          GUEST_MAILS_PER_EVENT_PER_DAY,
        )
      }
      await w.reply('r-1')

      expect(await w.deliver()).toBe('throttled')
      expect(w.ledger.noted).toEqual([])
      const tomorrow = new Date('2027-05-14T12:00:00.000Z')
      expect(await w.deliver({ now: tomorrow })).toBe('sent')
    })
  })

  describe('the guests budget', () => {
    it('holds a mail back when the guests ceiling is reached: neither noted nor sent, to come back', async () => {
      const w = world({ guestMax: 1 })
      await w.reply('r-1')
      await w.reply('r-2')
      await w.deliver()

      const outcome = await w.deliver({ rsvpId: asGuestRsvpId('r-2') })

      expect(outcome).toBe('budget')
      expect(w.ledger.noted).toHaveLength(1)
      expect(w.mailerFake.sent).toHaveLength(1)
    })

    it('gives every throttle place back when the budget refuses: the mail comes back with its places', async () => {
      const w = world({ guestMax: 0 })
      await w.reply('r-1')

      expect(await w.deliver({ kind: 'receipt', key: 'once' })).toBe('budget')

      const address = throttleScopeOfAddress(digest(EMAIL))
      expect(await w.throttle.used(address, 'receipt', DAY)).toBe(0)
      expect(await w.throttle.used(address, 'all', DAY)).toBe(0)
      expect(await w.throttle.used(throttleScopeOfEvent(EVENT), 'all', DAY)).toBe(0)
    })

    it('holds a mail back when the day is full though the guests ceiling is not', async () => {
      const w = world({ budgetMax: 1, guestMax: 5 })
      await w.reply('r-1')
      await w.budget.count(DAY, 1)

      expect(await w.deliver()).toBe('budget')
    })
  })

  describe('what the relay says', () => {
    it('counts a refusal, logs its code only, and has noted the mail already', async () => {
      const w = world()
      await w.reply('r-1')
      w.mailerFake.failNextWith('transient')

      const outcome = await w.deliver()

      expect(outcome).toBe('refused')
      expect(w.ledger.noted).toHaveLength(1)
      expect(w.logger.lines).toEqual([
        expect.objectContaining({
          level: 'warn',
          message: 'a guest mail was not sent',
          context: expect.objectContaining({
            kind: 'promoted',
            code: mailFailure('transient').code,
          }),
        }),
      ])
      expect(JSON.stringify(w.logger.lines)).not.toContain(EMAIL)
    })

    it('never throws: a store that fails becomes "failed", logged by name only', async () => {
      const w = world()
      await w.reply('r-1')
      const broken: Mailer = {
        canDeliver: true,
        send: async () => {
          throw new Error(`could not reach ${EMAIL} for https://x.example/secret-link`)
        },
      }
      const failing = world({ mailer: broken })
      await failing.reply('r-1')

      expect(await failing.deliver()).toBe('failed')
      expect(failing.logger.lines).toEqual([
        expect.objectContaining({
          level: 'error',
          context: expect.objectContaining({ error: 'Error' }),
        }),
      ])
      expect(JSON.stringify(failing.logger.lines)).not.toContain(EMAIL)
      expect(JSON.stringify(failing.logger.lines)).not.toContain('secret-link')
    })

    it('answers "unclaimed" when a store fails before the claim: the row still waits', async () => {
      const w = world()
      await w.reply('r-1')
      w.throttle.take = async () => {
        throw new TypeError('database is locked')
      }

      expect(await w.deliver()).toBe('unclaimed')
    })

    it('names a thrown thing that is not an Error "unknown"', async () => {
      const throwing: Mailer = {
        canDeliver: true,
        send: async () => {
          throw 'plain text'
        },
      }
      const w = world({ mailer: throwing })
      await w.reply('r-1')

      expect(await w.deliver()).toBe('failed')
      expect(w.logger.lines[0]?.context).toMatchObject({ error: 'unknown' })
    })

    it('is not troubled by a mailer that answers an error result', async () => {
      const refusing: Mailer = {
        canDeliver: true,
        send: async () => err(mailFailure('rejected')),
      }
      const w = world({ mailer: refusing })
      await w.reply('r-1')

      expect(await w.deliver()).toBe('refused')
    })
  })
})
