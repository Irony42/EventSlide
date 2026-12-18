import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_RSVPS_PER_EVENT } from '../../../domain/guestRsvps/rsvpLimits'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import {
  asEventId,
  asGuestRsvpId,
  type EventId,
  type GuestRsvpId,
} from '../../../domain/shared/ids'
import type { GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestMailLedger } from '../../ports/guestMailLedger'
import type { GuestMailThrottle } from '../../ports/guestMailThrottle'
import type {
  GuestContactChange,
  GuestRsvpAdmission,
  GuestRsvpRepository,
} from '../../ports/guestRsvpRepository'

/**
 * The behaviour of the three stores of spec 45 (the address of a reply, the ledger of the mails to guests, the throttle
 * counters) and of `admit`'s `contact` option, run against the fake **and** SQLite. The replies live in the same subject:
 * the address and the ledger hang on them (`ON DELETE CASCADE`).
 */

/** Rows the SQLite harness must create before the contract runs; the fake ignores them. */
export const GUEST_MAIL_CONTRACT_FIXTURES = {
  eventIds: ['evt-wedding', 'evt-gala'],
  userIds: ['user-host'],
} as const

export interface GuestMailStoresSubject {
  readonly rsvps: GuestRsvpRepository
  readonly contacts: GuestContactRepository
  readonly ledger: GuestMailLedger
  readonly throttle: GuestMailThrottle
  /** What the foreign keys know in SQLite and a fake has to be told: a reply exists. */
  readonly onReply: (eventId: EventId, rsvpId: GuestRsvpId) => void
  /** The invitation's count of mails that could not leave (`unsentGuestMails`), which `settleSkipped` writes. */
  readonly unsent: (eventId: EventId) => Promise<number>
  /** Erases the event as the database does, with everything that hangs on it. Only SQLite can. */
  readonly deleteEvent?: (eventId: EventId) => Promise<void>
  readonly dispose?: () => Promise<void>
}

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const NONE = { capacity: null } as const
const T0 = new Date('2027-05-01T10:00:00.000Z')
const NEXT_DAY = new Date('2027-05-02T10:00:00.000Z')
const DAY = '2027-05-01'
const rid = asGuestRsvpId

export const guestMailStoresContract = (
  name: string,
  makeSubject: () => Promise<GuestMailStoresSubject>,
): void => {
  describe(`Guest mail stores contract: ${name}`, () => {
    let subject: GuestMailStoresSubject

    beforeEach(async () => {
      if (subject?.dispose !== undefined) await subject.dispose()
      subject = await makeSubject()
    })

    /** Admits a reply of the wedding (or another event), with what it says about its address. */
    const admit = async (
      id: string,
      contact?: GuestContactChange,
      at: Date = T0,
      eventId: string = 'evt-wedding',
    ): Promise<GuestRsvpAdmission> => {
      const outcome = await subject.rsvps.admit(
        aRsvp({ id, eventId, createdAt: at, updatedAt: at }),
        contact === undefined ? NONE : { ...NONE, contact },
      )
      if (outcome.kind === 'added') subject.onReply(asEventId(eventId), rid(id))
      return outcome
    }
    const give = (id: string, email: string, stopToken: string, at: Date = T0) =>
      admit(id, { email, stopToken }, at)

    describe('the address of a reply, written by admit', () => {
      it('stores the address with the reply, and reads it back to the letter', async () => {
        await give('r-1', 'lea@example.test', 'STOP-A')

        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toEqual({
          rsvpId: 'r-1',
          eventId: 'evt-wedding',
          email: 'lea@example.test',
          stopToken: 'STOP-A',
          createdAt: T0,
        })
      })

      it('stores none for a reply that gave none, and leaves an address alone when a change says nothing', async () => {
        await admit('r-1')
        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toBeNull()
        await give('r-2', 'a@example.test', 'STOP-2')

        await subject.rsvps.admit(
          aRsvp({ id: 'r-2', eventId: 'evt-wedding', name: 'Changé' }),
          NONE,
        )

        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-2'))).toMatchObject({
          email: 'a@example.test',
        })
      })

      it('finds an address only in its own event', async () => {
        await give('r-1', 'lea@example.test', 'STOP-A')

        expect(await subject.contacts.findByRsvp(GALA, rid('r-1'))).toBeNull()
        expect(await subject.contacts.findByEmail(GALA, 'lea@example.test')).toEqual([])
        expect(await subject.contacts.countFor(GALA)).toBe(0)
        expect((await subject.contacts.findByRsvps(GALA, [rid('r-1')])).size).toBe(0)
        expect(await subject.contacts.remove(GALA, rid('r-1'))).toBe(false)
        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).not.toBeNull()
      })

      it('keeps the stop token when the same address comes again, and takes a new one for another address', async () => {
        await give('r-1', 'a@example.test', 'STOP-1')
        await give('r-1', 'a@example.test', 'STOP-2')
        expect((await subject.contacts.findByRsvp(WEDDING, rid('r-1')))?.stopToken).toBe('STOP-1')

        await give('r-1', 'b@example.test', 'STOP-3')

        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toMatchObject({
          email: 'b@example.test',
          stopToken: 'STOP-3',
        })
        expect(await subject.contacts.removeByStopToken('STOP-1')).toBeNull()
      })

      it('refuses a fourth address in a day, writing nothing: not the address, not the reply', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-1', 'b@example.test', 'S-2')
        await give('r-1', 'c@example.test', 'S-3')

        const refused = await subject.rsvps.admit(
          aRsvp({ id: 'r-1', eventId: 'evt-wedding', name: 'Refusé', updatedAt: T0 }),
          { ...NONE, contact: { email: 'd@example.test', stopToken: 'S-4' } },
        )

        expect(refused).toEqual({ kind: 'addressRefused' })
        expect((await subject.contacts.findByRsvp(WEDDING, rid('r-1')))?.email).toBe(
          'c@example.test',
        )
        expect((await subject.rsvps.findById(WEDDING, rid('r-1')))?.name).not.toBe('Refusé')
      })

      it('counts the same address for nothing, so a guest who saves again is never refused', async () => {
        for (let i = 0; i < 6; i += 1) {
          const outcome = await give('r-1', 'a@example.test', `S-${i}`)
          expect(['added', 'updated']).toContain(outcome.kind)
        }
      })

      it('starts the count again the next day', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-1', 'b@example.test', 'S-2')
        await give('r-1', 'c@example.test', 'S-3')

        const next = await give('r-1', 'd@example.test', 'S-4', NEXT_DAY)

        expect(next.kind).toBe('updated')
      })

      it('counts per reply: another reply has its own three', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-1', 'b@example.test', 'S-2')
        await give('r-1', 'c@example.test', 'S-3')

        expect((await give('r-2', 'a@example.test', 'S-4')).kind).toBe('added')
      })

      it('erases the address on request and keeps the reply, at no cost', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-1', 'b@example.test', 'S-2')
        await give('r-1', 'c@example.test', 'S-3')

        const removed = await admit('r-1', { remove: true })
        const none = await admit('r-9', { remove: true })

        expect(removed.kind).toBe('updated')
        expect(none.kind).toBe('added')
        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toBeNull()
        expect(await subject.rsvps.findById(WEDDING, rid('r-1'))).not.toBeNull()
      })

      it('does not start the count again when the address is erased: remove, add, remove, add is the third change, a fourth is refused', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await admit('r-1', { remove: true })
        await give('r-1', 'b@example.test', 'S-2')
        await admit('r-1', { remove: true })
        await give('r-1', 'c@example.test', 'S-3')
        await admit('r-1', { remove: true })

        const refused = await give('r-1', 'd@example.test', 'S-4')

        expect(refused).toEqual({ kind: 'addressRefused' })
        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toBeNull()
      })

      it('writes no address for an admission that is refused (a thousand replies) or gone (a change to nothing)', async () => {
        for (let i = 0; i < MAX_RSVPS_PER_EVENT; i += 1) {
          await subject.rsvps.admit(
            aRsvp({ id: `fill-${i}`, eventId: 'evt-wedding', answer: 'no' }),
            NONE,
          )
        }

        const over = await give('over', 'a@example.test', 'S-1')
        const gone = await subject.rsvps.admit(aRsvp({ id: 'nobody', eventId: 'evt-gala' }), {
          ...NONE,
          changeOnly: true,
          contact: { email: 'b@example.test', stopToken: 'S-2' },
        })

        expect(over).toEqual({ kind: 'refused', refusal: 'tooMany' })
        expect(gone).toEqual({ kind: 'gone' })
        expect(await subject.contacts.countFor(WEDDING)).toBe(0)
        expect(await subject.contacts.countFor(GALA)).toBe(0)
      })

      it('shares one address between replies, oldest first: a couple, a family', async () => {
        await give('r-1', 'a@example.test', 'S-1', new Date('2027-05-01T10:00:00.000Z'))
        await give('r-2', 'a@example.test', 'S-2', new Date('2027-05-01T11:00:00.000Z'))
        await give('r-3', 'z@example.test', 'S-3')

        const same = await subject.contacts.findByEmail(WEDDING, 'a@example.test')

        expect(same.map((c) => c.rsvpId)).toEqual(['r-1', 'r-2'])
        expect(await subject.contacts.countFor(WEDDING)).toBe(3)
      })

      it('reads many at once, and says which replies have an address without saying it', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await admit('r-2')
        await give('r-3', 'c@example.test', 'S-3')
        const ids = [rid('r-1'), rid('r-2'), rid('r-3')]

        const found = await subject.contacts.findByRsvps(WEDDING, ids)
        const withContact = await subject.contacts.withContact(WEDDING, ids)

        expect([...found.keys()].sort()).toEqual(['r-1', 'r-3'])
        expect([...withContact].sort()).toEqual(['r-1', 'r-3'])
        expect((await subject.contacts.findByRsvps(WEDDING, [])).size).toBe(0)
      })

      it('erases an address alone with remove, and says whether there was one', async () => {
        await give('r-1', 'a@example.test', 'S-1')

        expect(await subject.contacts.remove(WEDDING, rid('r-1'))).toBe(true)
        expect(await subject.contacts.remove(WEDDING, rid('r-1'))).toBe(false)
        expect(await subject.rsvps.findById(WEDDING, rid('r-1'))).not.toBeNull()
      })

      it('goes with its reply: deleting the reply erases the address', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-2', 'b@example.test', 'S-2')

        await subject.rsvps.delete(WEDDING, rid('r-1'))

        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toBeNull()
        expect(await subject.contacts.countFor(WEDDING)).toBe(1)
      })

      it('goes with its event when the event is erased', async () => {
        if (subject.deleteEvent === undefined) return
        await give('r-1', 'a@example.test', 'S-1')

        await subject.deleteEvent(WEDDING)

        expect(await subject.contacts.countFor(WEDDING)).toBe(0)
      })
    })

    describe('stopping, whatever the event', () => {
      it('erases the address whose stop token this is, says whose it was, and keeps the reply', async () => {
        await give('r-1', 'a@example.test', 'STOP-X')

        expect(await subject.contacts.removeByStopToken('STOP-X')).toEqual({
          eventId: 'evt-wedding',
          rsvpId: 'r-1',
        })
        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-1'))).toBeNull()
        expect(await subject.rsvps.findById(WEDDING, rid('r-1'))).not.toBeNull()
      })

      it('answers nothing for a token already used or never given, so a second click is harmless', async () => {
        await give('r-1', 'a@example.test', 'STOP-X')
        await subject.contacts.removeByStopToken('STOP-X')

        expect(await subject.contacts.removeByStopToken('STOP-X')).toBeNull()
        expect(await subject.contacts.removeByStopToken('NEVER')).toBeNull()
      })

      it('erases only the one address, not the other replies of the same mailbox', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-2', 'a@example.test', 'S-2')

        await subject.contacts.removeByStopToken('S-1')

        expect(await subject.contacts.findByRsvp(WEDDING, rid('r-2'))).not.toBeNull()
      })
    })

    describe('the recovery links', () => {
      const EXPIRES = new Date('2027-05-01T11:00:00.000Z')
      const arm = (id: string, hash: string, expires: Date = EXPIRES, now: Date = T0) =>
        subject.contacts.armRecover(WEDDING, rid(id), hash, expires, now)
      /** Opens a link: consumed and the reply's edit token replaced by one derived from the digest. */
      const open = (hash: string, now: Date = T0, eventId: EventId = WEDDING) =>
        subject.rsvps.consumeRecoverAndRotate(eventId, hash, now, `NEW-${hash}`)

      it('arms a link and opens it once, in its event, before it expires, replacing the reply token', async () => {
        await give('r-1', 'a@example.test', 'S-1')

        expect(await arm('r-1', 'HASH-1')).toBe(true)

        expect(await open('HASH-1', T0, GALA)).toBeNull()
        expect(await open('HASH-1')).toBe('r-1')
        expect((await subject.rsvps.findByEditTokenHash(WEDDING, 'NEW-HASH-1'))?.id).toBe('r-1')
        expect(await open('HASH-1')).toBeNull()
      })

      it("changes nothing but the token: not the reply's updatedAt", async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')

        await open('HASH-1')

        const found = await subject.rsvps.findByEditTokenHash(WEDDING, 'NEW-HASH-1')
        expect(found?.updatedAt).toEqual(T0)
      })

      it('refuses a link at its expiry and after, and a digest nobody armed, and consumes nothing', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')

        expect(await open('HASH-1', EXPIRES)).toBeNull()
        expect(await open('HASH-1', new Date('2027-05-02T00:00:00.000Z'))).toBeNull()
        expect(await open('OTHER')).toBeNull()
        expect(await open('HASH-1')).toBe('r-1')
      })

      it('keeps an earlier link valid when another is armed: a new request never kills one', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')
        await arm('r-1', 'HASH-2')

        expect(await open('HASH-1')).toBe('r-1')
        expect(await open('HASH-2')).toBe('r-1')
      })

      it('holds at most three live links per reply: the oldest is dropped, other replies are not touched', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-2', 'b@example.test', 'S-2')
        await arm('r-2', 'OTHER-REPLY')
        for (const hash of ['H-1', 'H-2', 'H-3', 'H-4']) await arm('r-1', hash)

        expect(await open('H-1')).toBeNull()
        expect(await open('H-2')).toBe('r-1')
        expect(await open('H-3')).toBe('r-1')
        expect(await open('H-4')).toBe('r-1')
        expect(await open('OTHER-REPLY')).toBe('r-2')
      })

      it('drops the expired links of a reply when arming another, and counts only live ones against the three', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        const soon = new Date('2027-05-01T10:30:00.000Z')
        await arm('r-1', 'OLD-1', soon)
        await arm('r-1', 'OLD-2', soon)
        await arm('r-1', 'LIVE-1')
        const later = new Date('2027-05-01T10:45:00.000Z')

        await arm('r-1', 'LIVE-2', EXPIRES, later)
        await arm('r-1', 'LIVE-3', EXPIRES, later)

        expect(await open('LIVE-1', later)).toBe('r-1')
        expect(await open('LIVE-2', later)).toBe('r-1')
        expect(await open('LIVE-3', later)).toBe('r-1')
      })

      it('takes back one link and leaves the others', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')
        await arm('r-1', 'HASH-2')

        await subject.contacts.disarmRecover(GALA, 'HASH-2')
        await subject.contacts.disarmRecover(WEDDING, 'HASH-2')

        expect(await open('HASH-2')).toBeNull()
        expect(await open('HASH-1')).toBe('r-1')
      })

      it("arms nothing for a reply that has no address, or another event's", async () => {
        await admit('r-1')
        await give('r-2', 'a@example.test', 'S-2')

        expect(await arm('r-1', 'H')).toBe(false)
        expect(await subject.contacts.armRecover(GALA, rid('r-2'), 'H', EXPIRES, T0)).toBe(false)
        expect(await arm('nobody', 'H')).toBe(false)
      })

      it('lets only one of two concurrent openings win, and rotates the token once', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')

        const results = await Promise.all([
          subject.rsvps.consumeRecoverAndRotate(WEDDING, 'HASH-1', T0, 'TOKEN-A'),
          subject.rsvps.consumeRecoverAndRotate(WEDDING, 'HASH-1', T0, 'TOKEN-B'),
        ])

        expect(results.filter((id) => id !== null)).toHaveLength(1)
        const winner = results[0] !== null ? 'TOKEN-A' : 'TOKEN-B'
        const loser = winner === 'TOKEN-A' ? 'TOKEN-B' : 'TOKEN-A'
        expect((await subject.rsvps.findByEditTokenHash(WEDDING, winner))?.id).toBe('r-1')
        expect(await subject.rsvps.findByEditTokenHash(WEDDING, loser)).toBeNull()
      })

      it('disarms every link of a reply whose address was changed, erased or stopped', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'CHANGED')
        await give('r-1', 'b@example.test', 'S-2')
        expect(await open('CHANGED')).toBeNull()

        await arm('r-1', 'ERASED')
        await admit('r-1', { remove: true })
        await give('r-1', 'c@example.test', 'S-3')
        expect(await open('ERASED')).toBeNull()

        await arm('r-1', 'STOPPED')
        await subject.contacts.removeByStopToken('S-3')
        await give('r-1', 'd@example.test', 'S-4')
        expect(await open('STOPPED')).toBeNull()

        await arm('r-1', 'REMOVED')
        await subject.contacts.remove(WEDDING, rid('r-1'))
        await give('r-1', 'e@example.test', 'S-5')
        expect(await open('REMOVED')).toBeNull()
      })

      it('goes with its reply: a link of an erased reply opens nothing', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await arm('r-1', 'HASH-1')

        await subject.rsvps.delete(WEDDING, rid('r-1'))

        expect(await open('HASH-1')).toBeNull()
      })
    })

    describe('the ledger of the mails to guests', () => {
      const AT = new Date('2027-05-01T12:00:00.000Z')
      const DUE = new Date('2027-05-02T12:00:00.000Z')

      it('notes a mail once, to the one call that placed it', async () => {
        await admit('r-1')

        expect(await subject.ledger.note(rid('r-1'), WEDDING, 'receipt', 'once', AT, 'sent')).toBe(
          true,
        )
        expect(await subject.ledger.note(rid('r-1'), WEDDING, 'receipt', 'once', AT, 'sent')).toBe(
          false,
        )
        expect(await subject.ledger.hasSent(rid('r-1'), 'receipt', 'once')).toBe(true)
      })

      it('keeps a mail per reply, kind and key', async () => {
        await admit('r-1')
        await admit('r-2')

        expect(
          await subject.ledger.note(rid('r-1'), WEDDING, 'eve', 'eve@2027-05-13', AT, 'sent'),
        ).toBe(true)
        expect(
          await subject.ledger.note(rid('r-1'), WEDDING, 'eve', 'eve@2027-05-14', AT, 'sent'),
        ).toBe(true)
        expect(
          await subject.ledger.note(rid('r-1'), WEDDING, 'album', 'eve@2027-05-13', AT, 'sent'),
        ).toBe(true)
        expect(
          await subject.ledger.note(rid('r-2'), WEDDING, 'eve', 'eve@2027-05-13', AT, 'sent'),
        ).toBe(true)
        expect(await subject.ledger.hasSent(rid('r-2'), 'album', 'eve@2027-05-13')).toBe(false)
      })

      it("records nothing for a reply that does not exist, or another event's", async () => {
        await admit('r-1')

        expect(
          await subject.ledger.note(rid('nobody'), WEDDING, 'receipt', 'once', AT, 'sent'),
        ).toBe(false)
        expect(await subject.ledger.note(rid('r-1'), GALA, 'receipt', 'once', AT, 'sent')).toBe(
          false,
        )
        expect(await subject.ledger.enqueue(rid('nobody'), WEDDING, 'promoted', 'k', DUE)).toBe(
          false,
        )
        expect(await subject.ledger.hasSent(rid('r-1'), 'receipt', 'once')).toBe(false)
      })

      it('refuses a kind the domain does not know, which the table has no CHECK for', async () => {
        await admit('r-1')

        await expect(
          subject.ledger.note(rid('r-1'), WEDDING, 'carrierPigeon' as never, 'k', AT, 'sent'),
        ).rejects.toThrow(/unknown guest mail kind/)
        await expect(
          subject.ledger.enqueue(rid('r-1'), WEDDING, 'carrierPigeon' as never, 'k', DUE),
        ).rejects.toThrow(/unknown guest mail kind/)
      })

      it('queues a mail once, and lets the note that sends it settle it, once', async () => {
        await admit('r-1')

        expect(await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'p', DUE)).toBe(true)
        expect(await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'p', DUE)).toBe(false)
        expect(await subject.ledger.hasSent(rid('r-1'), 'promoted', 'p')).toBe(false)
        expect(await subject.ledger.note(rid('r-1'), WEDDING, 'promoted', 'p', AT, 'sent')).toBe(
          true,
        )
        expect(await subject.ledger.note(rid('r-1'), WEDDING, 'promoted', 'p', AT, 'sent')).toBe(
          false,
        )
        expect(await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'p', DUE)).toBe(false)
        expect(await subject.ledger.hasSent(rid('r-1'), 'promoted', 'p')).toBe(true)
      })

      it('lists what waits and is still worth sending, the nearest deadline first, within the limit', async () => {
        await admit('r-1')
        await admit('r-2')
        const queue = (
          id: string,
          kind: 'promoted' | 'cancelled' | 'restored',
          key: string,
          due: string,
        ) => subject.ledger.enqueue(rid(id), WEDDING, kind, key, new Date(due))
        await queue('r-1', 'promoted', 'late', '2027-05-03T00:00:00.000Z')
        await queue('r-2', 'cancelled', 'soon', '2027-05-02T00:00:00.000Z')
        await queue('r-2', 'restored', 'gone-by', '2027-04-30T00:00:00.000Z')
        await queue('r-1', 'cancelled', 'done', '2027-05-02T12:00:00.000Z')
        await subject.ledger.note(rid('r-1'), WEDDING, 'cancelled', 'done', AT, 'sent')

        const all = await subject.ledger.pending(T0, 10)
        const one = await subject.ledger.pending(T0, 1)

        expect(all.map((m) => m.key)).toEqual(['soon', 'late'])
        expect(all[0]).toEqual({
          rsvpId: 'r-2',
          eventId: 'evt-wedding',
          kind: 'cancelled',
          key: 'soon',
          dueUntil: new Date('2027-05-02T00:00:00.000Z'),
        })
        expect(one.map((m) => m.key)).toEqual(['soon'])
        expect(await subject.ledger.pending(T0, 0)).toEqual([])
      })

      it('skips the first rows of the queue with an offset', async () => {
        await admit('r-1')
        for (const [i, key] of ['a', 'b', 'c'].entries()) {
          await subject.ledger.enqueue(
            rid('r-1'),
            WEDDING,
            'promoted',
            key,
            new Date(Date.UTC(2027, 4, 2 + i)),
          )
        }

        expect((await subject.ledger.pending(T0, 2, 1)).map((m) => m.key)).toEqual(['b', 'c'])
        expect((await subject.ledger.pending(T0, 5, 2)).map((m) => m.key)).toEqual(['c'])
        expect(await subject.ledger.pending(T0, 5, 3)).toEqual([])
      })

      it('settles the other queued rounds of a kind by key prefix, and says whether one was sent', async () => {
        await admit('r-1')
        await admit('r-2')
        const queue = (id: string, kind: 'promoted' | 'cancelled', key: string) =>
          subject.ledger.enqueue(rid(id), WEDDING, kind, key, DUE)
        await queue('r-1', 'promoted', 'promoted@1')
        await queue('r-1', 'promoted', 'promoted@2')
        await queue('r-1', 'promoted', 'other')
        await queue('r-1', 'cancelled', 'promoted@x')
        await queue('r-2', 'promoted', 'promoted@3')

        expect(await subject.ledger.hasSentWithPrefix(rid('r-1'), 'promoted', 'promoted@')).toBe(
          false,
        )
        expect(
          await subject.ledger.settleQueued(rid('r-1'), 'promoted', 'promoted@', 'promoted@2', AT),
        ).toBe(1)
        expect(
          (await subject.ledger.pending(T0, 10))
            .map((m) => `${m.rsvpId}/${m.kind}/${m.key}`)
            .sort(),
        ).toEqual([
          'r-1/cancelled/promoted@x',
          'r-1/promoted/other',
          'r-1/promoted/promoted@2',
          'r-2/promoted/promoted@3',
        ])
        // Settled, a row is not enqueued again, and a sent round is seen by its prefix.
        expect(
          await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'promoted@1', DUE),
        ).toBe(false)
        await subject.ledger.note(rid('r-1'), WEDDING, 'promoted', 'promoted@2', AT, 'sent')
        expect(await subject.ledger.hasSentWithPrefix(rid('r-1'), 'promoted', 'promoted@')).toBe(
          true,
        )
        expect(await subject.ledger.hasSentWithPrefix(rid('r-2'), 'promoted', 'promoted@')).toBe(
          false,
        )
        expect(await subject.ledger.hasSentWithPrefix(rid('r-1'), 'cancelled', 'promoted@')).toBe(
          false,
        )
        expect(await subject.ledger.hasSentWithPrefix(rid('r-1'), 'promoted', 'other')).toBe(false)
      })

      it('counts, for one event kind and exact key, the mails sent and the ones settled without', async () => {
        await admit('r-1')
        await admit('r-2')
        await admit('r-3')
        await subject.ledger.note(rid('r-1'), WEDDING, 'album', 'album@d', AT, 'sent')
        await subject.ledger.note(rid('r-2'), WEDDING, 'album', 'album@d', AT, 'skipped')
        await subject.ledger.enqueue(rid('r-3'), WEDDING, 'album', 'album@d', DUE)
        await subject.ledger.note(rid('r-1'), WEDDING, 'album', 'album@other', AT, 'sent')

        expect(await subject.ledger.countByKey(WEDDING, 'album', 'album@d')).toEqual({
          sent: 1,
          skipped: 1,
        })
        expect(await subject.ledger.countByKey(WEDDING, 'album', 'none')).toEqual({
          sent: 0,
          skipped: 0,
        })
        expect(await subject.ledger.countByKey(WEDDING, 'eve', 'album@d')).toEqual({
          sent: 0,
          skipped: 0,
        })
      })

      it('lists, in one read, the replies a kind and exact key was settled for, and not the queued ones', async () => {
        await admit('r-1')
        await admit('r-2')
        await admit('r-3')
        await subject.ledger.note(rid('r-1'), WEDDING, 'album', 'album@d', AT, 'sent')
        await subject.ledger.note(rid('r-2'), WEDDING, 'album', 'album@d', AT, 'skipped')
        await subject.ledger.enqueue(rid('r-3'), WEDDING, 'album', 'album@d', DUE)
        await subject.ledger.note(rid('r-3'), WEDDING, 'album', 'album@other', AT, 'sent')

        expect(
          [...(await subject.ledger.settledRsvps(WEDDING, 'album', 'album@d'))].sort(),
        ).toEqual([rid('r-1'), rid('r-2')])
        expect((await subject.ledger.settledRsvps(WEDDING, 'album', 'none')).size).toBe(0)
        expect((await subject.ledger.settledRsvps(WEDDING, 'eve', 'album@d')).size).toBe(0)
      })

      it('lists a mail whose deadline is this very instant, and settles unsent those whose deadline went by', async () => {
        await admit('r-1')
        await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'edge', T0)
        await subject.ledger.enqueue(
          rid('r-1'),
          WEDDING,
          'cancelled',
          'old',
          new Date('2027-04-30T00:00:00.000Z'),
        )

        expect((await subject.ledger.pending(T0, 10)).map((m) => m.key)).toEqual(['edge'])
        const [edge] = await subject.ledger.expired(T0, 10)
        expect(edge).toEqual({
          rsvpId: rid('r-1'),
          eventId: WEDDING,
          kind: 'cancelled',
          key: 'old',
        })
        expect(await subject.ledger.settleSkipped([{ ...edge!, counted: false }], T0)).toBe(1)
        expect(await subject.ledger.expired(T0, 10)).toEqual([])
        expect(await subject.ledger.hasSent(rid('r-1'), 'cancelled', 'old')).toBe(false)
        expect(await subject.ledger.note(rid('r-1'), WEDDING, 'cancelled', 'old', AT, 'sent')).toBe(
          false,
        )
        expect((await subject.ledger.pending(T0, 10)).map((m) => m.key)).toEqual(['edge'])
      })

      it('counts a mail as sent only when the relay accepted it: a skipped or merely claimed row is not', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await admit('r-2')

        expect(
          await subject.ledger.note(rid('r-2'), WEDDING, 'receipt', 'once', AT, 'skipped'),
        ).toBe(true)
        expect(await subject.ledger.hasSent(rid('r-2'), 'receipt', 'once')).toBe(false)
        expect(await subject.ledger.claim(rid('r-1'), WEDDING, 'receipt', 'once', AT)).toBe(true)
        expect(await subject.ledger.hasSent(rid('r-1'), 'receipt', 'once')).toBe(false)
        expect(await subject.ledger.confirmSent(rid('r-1'), 'receipt', 'once')).toBe(true)
        expect(await subject.ledger.hasSent(rid('r-1'), 'receipt', 'once')).toBe(true)
        expect(await subject.ledger.confirmSent(rid('r-1'), 'receipt', 'once')).toBe(false)
      })

      it('claims a mail once, and not at all for a reply that stopped between the read and the claim', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await give('r-2', 'b@example.test', 'S-2')
        await admit('r-3')
        await subject.contacts.removeByStopToken('S-2')

        expect(await subject.ledger.claim(rid('r-1'), WEDDING, 'eve', 'e', AT)).toBe(true)
        expect(await subject.ledger.claim(rid('r-1'), WEDDING, 'eve', 'e', AT)).toBe(false)
        expect(await subject.ledger.claim(rid('r-2'), WEDDING, 'eve', 'e', AT)).toBe(false)
        expect(await subject.ledger.claim(rid('r-3'), WEDDING, 'eve', 'e', AT)).toBe(false)
        expect(await subject.ledger.claim(rid('r-1'), GALA, 'eve', 'g', AT)).toBe(false)
        // Nothing was written for the one that stopped: it can still be settled, without a mail.
        expect(await subject.ledger.note(rid('r-2'), WEDDING, 'eve', 'e', AT, 'skipped')).toBe(true)
      })

      it('lists the expired queued mails, the oldest first and bounded, with their event', async () => {
        await admit('r-1')
        await admit('r-2')
        await admit('r-3', undefined, T0, 'evt-gala')
        await subject.ledger.enqueue(
          rid('r-1'),
          WEDDING,
          'promoted',
          'a',
          new Date('2027-04-30T00:00:00.000Z'),
        )
        await subject.ledger.enqueue(
          rid('r-2'),
          WEDDING,
          'promoted',
          'b',
          new Date('2027-04-29T00:00:00.000Z'),
        )
        await subject.ledger.enqueue(
          rid('r-3'),
          GALA,
          'promoted',
          'c',
          new Date('2027-06-01T00:00:00.000Z'),
        )

        expect((await subject.ledger.expired(T0, 10)).map((m) => [m.eventId, m.key])).toEqual([
          [WEDDING, 'b'],
          [WEDDING, 'a'],
        ])
        expect(await subject.ledger.expired(T0, 1)).toHaveLength(1)
      })

      it('settles mails as skipped and counts, in the same step, only those that were wanted and newly settled', async () => {
        await admit('r-1')
        await admit('r-2')
        await admit('r-3', undefined, T0, 'evt-gala')
        await subject.ledger.enqueue(
          rid('r-1'),
          WEDDING,
          'promoted',
          'a',
          new Date('2027-04-30T00:00:00.000Z'),
        )
        await subject.ledger.note(rid('r-2'), WEDDING, 'maybeNudge', 'nudge', T0, 'sent')

        const settled = await subject.ledger.settleSkipped(
          [
            { rsvpId: rid('r-1'), eventId: WEDDING, kind: 'promoted', key: 'a', counted: true },
            // Never noted before: noted settled. Counted for the other event.
            {
              rsvpId: rid('r-1'),
              eventId: WEDDING,
              kind: 'maybeNudge',
              key: 'nudge',
              counted: false,
            },
            { rsvpId: rid('r-3'), eventId: GALA, kind: 'maybeNudge', key: 'nudge', counted: true },
            // Already sent: left alone, not counted.
            {
              rsvpId: rid('r-2'),
              eventId: WEDDING,
              kind: 'maybeNudge',
              key: 'nudge',
              counted: true,
            },
          ],
          T0,
        )

        expect(settled).toBe(3)
        expect(await subject.unsent(WEDDING)).toBe(1)
        expect(await subject.unsent(GALA)).toBe(1)
        expect(await subject.ledger.hasSent(rid('r-2'), 'maybeNudge', 'nudge')).toBe(true)
        expect(await subject.ledger.hasSent(rid('r-1'), 'promoted', 'a')).toBe(false)
        expect(await subject.ledger.isSettled(rid('r-1'), 'promoted', 'a')).toBe(true)
        expect(await subject.ledger.isSettled(rid('r-1'), 'maybeNudge', 'nudge')).toBe(true)
        // A second time: nothing new, nothing counted again.
        expect(
          await subject.ledger.settleSkipped(
            [{ rsvpId: rid('r-1'), eventId: WEDDING, kind: 'promoted', key: 'a', counted: true }],
            T0,
          ),
        ).toBe(0)
        expect(await subject.unsent(WEDDING)).toBe(1)
        // A reply that does not exist is refused: nothing noted, nothing counted.
        expect(
          await subject.ledger.settleSkipped(
            [
              {
                rsvpId: rid('ghost'),
                eventId: WEDDING,
                kind: 'maybeNudge',
                key: 'nudge',
                counted: true,
              },
            ],
            T0,
          ),
        ).toBe(0)
        expect(await subject.unsent(WEDDING)).toBe(1)
      })

      it('refuses a kind it does not know, before writing anything', async () => {
        await admit('r-1')

        await expect(
          subject.ledger.settleSkipped(
            [
              {
                rsvpId: rid('r-1'),
                eventId: WEDDING,
                kind: 'nope' as never,
                key: 'k',
                counted: true,
              },
            ],
            T0,
          ),
        ).rejects.toThrow(/unknown guest mail kind/)
        expect(await subject.unsent(WEDDING)).toBe(0)
      })

      it('says a mail is settled once it was sent, refused or skipped, and not while it is queued or unknown', async () => {
        await admit('r-1')
        await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'queued', NEXT_DAY)
        await subject.ledger.note(rid('r-1'), WEDDING, 'changed', 'skipped', T0, 'skipped')
        await subject.ledger.note(rid('r-1'), WEDDING, 'changed', 'sent', T0, 'sent')

        expect(await subject.ledger.isSettled(rid('r-1'), 'promoted', 'queued')).toBe(false)
        expect(await subject.ledger.isSettled(rid('r-1'), 'changed', 'skipped')).toBe(true)
        expect(await subject.ledger.isSettled(rid('r-1'), 'changed', 'sent')).toBe(true)
        expect(await subject.ledger.isSettled(rid('r-1'), 'changed', 'never')).toBe(false)
        expect(await subject.ledger.isSettled(rid('r-1'), 'maybeNudge', 'sent')).toBe(false)
      })

      it('settles an expired queued mail as skipped, never as sent', async () => {
        await admit('r-1')
        await subject.ledger.enqueue(
          rid('r-1'),
          WEDDING,
          'cancelled',
          'old',
          new Date('2027-04-30T00:00:00.000Z'),
        )

        const mails = await subject.ledger.expired(T0, 10)
        await subject.ledger.settleSkipped(
          mails.map((mail) => ({ ...mail, counted: false })),
          T0,
        )

        expect(await subject.ledger.hasSent(rid('r-1'), 'cancelled', 'old')).toBe(false)
      })

      it('keeps the event of the reply on every row it writes: a contact, a settled mail and a queued one', async () => {
        await give('r-1', 'a@example.test', 'S-1')
        await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'p', DUE)

        expect((await subject.contacts.findByRsvp(WEDDING, rid('r-1')))?.eventId).toBe(
          'evt-wedding',
        )
        expect((await subject.ledger.pending(T0, 10))[0]?.eventId).toBe('evt-wedding')
        expect(await subject.ledger.enqueue(rid('r-1'), GALA, 'promoted', 'g', DUE)).toBe(false)
        expect(await subject.ledger.claim(rid('r-1'), GALA, 'promoted', 'g', AT)).toBe(false)
        expect(await subject.ledger.note(rid('r-1'), GALA, 'promoted', 'g', AT, 'skipped')).toBe(
          false,
        )
        expect(await subject.ledger.pending(T0, 10)).toHaveLength(1)
      })

      it('goes with its reply: a deleted reply leaves no row', async () => {
        await admit('r-1')
        await subject.ledger.note(rid('r-1'), WEDDING, 'receipt', 'once', AT, 'sent')
        await subject.ledger.enqueue(rid('r-1'), WEDDING, 'promoted', 'p', DUE)

        await subject.rsvps.delete(WEDDING, rid('r-1'))

        expect(await subject.ledger.hasSent(rid('r-1'), 'receipt', 'once')).toBe(false)
        expect(await subject.ledger.pending(T0, 10)).toEqual([])
      })
    })

    describe('the throttle counters', () => {
      it('takes places up to the maximum, and then refuses without moving', async () => {
        const t = subject.throttle

        expect(await t.take('addr:abc', 'receipt', DAY, 2)).toBe(true)
        expect(await t.take('addr:abc', 'receipt', DAY, 2)).toBe(true)
        expect(await t.take('addr:abc', 'receipt', DAY, 2)).toBe(false)
        expect(await t.used('addr:abc', 'receipt', DAY)).toBe(2)
      })

      it('gives a place back, never below zero', async () => {
        const t = subject.throttle
        await t.take('addr:abc', 'all', DAY, 1)

        await t.release('addr:abc', 'all', DAY)
        await t.release('addr:abc', 'all', DAY)
        await t.release('addr:none', 'all', DAY)

        expect(await t.used('addr:abc', 'all', DAY)).toBe(0)
        expect(await t.take('addr:abc', 'all', DAY, 1)).toBe(true)
      })

      it('counts per scope, kind and day', async () => {
        const t = subject.throttle
        await t.take('addr:abc', 'receipt', DAY, 1)

        expect(await t.take('addr:other', 'receipt', DAY, 1)).toBe(true)
        expect(await t.take('addr:abc', 'recover', DAY, 1)).toBe(true)
        expect(await t.take('addr:abc', 'receipt', '2027-05-02', 1)).toBe(true)
        expect(await t.used('addr:abc', 'receipt', DAY)).toBe(1)
        expect(await t.used('addr:nobody', 'receipt', DAY)).toBe(0)
      })

      it.each([0, -1])('takes nothing when the maximum is %i', async (max) => {
        expect(await subject.throttle.take('addr:abc', 'receipt', DAY, max)).toBe(false)
        expect(await subject.throttle.used('addr:abc', 'receipt', DAY)).toBe(0)
      })

      it('gives the last place to one of two callers who race for it', async () => {
        const results = await Promise.all([
          subject.throttle.take('event:e', 'all', DAY, 1),
          subject.throttle.take('event:e', 'all', DAY, 1),
        ])

        expect(results.filter(Boolean)).toHaveLength(1)
      })

      it('depends on no reply: erasing a reply and giving it again resets nothing', async () => {
        await admit('r-1')
        await subject.throttle.take('addr:abc', 'receipt', DAY, 1)

        await subject.rsvps.delete(WEDDING, rid('r-1'))

        expect(await subject.throttle.take('addr:abc', 'receipt', DAY, 1)).toBe(false)
      })

      it('erases the days before the one given, and only those', async () => {
        const t = subject.throttle
        await t.take('a', 'k', '2027-04-29', 1)
        await t.take('b', 'k', '2027-04-30', 1)
        await t.take('a', 'k', '2027-05-01', 1)

        expect(await t.deleteBefore('2027-05-01')).toBe(2)
        expect(await t.used('a', 'k', '2027-04-29')).toBe(0)
        expect(await t.used('a', 'k', '2027-05-01')).toBe(1)
        expect(await t.deleteBefore('2027-05-01')).toBe(0)
      })
    })
  })
}
