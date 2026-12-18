import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { GuestInviteToken } from '../../../domain/guestInvites/guestInviteToken'
import { asEventId } from '../../../domain/shared/ids'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { TrackedDetails } from '../../../domain/guestMail/trackedDetails'
import { AT, aGuestInvite } from '../builders'

/**
 * The behaviour every `GuestInviteRepository` must have, run against the fake **and** SQLite:
 * one invitation per event, found by event or by token, replaced by a save, and a token that two
 * events never share. A fake that answered another event's invitation would make every ring-2
 * test about the public page prove the opposite of what production does.
 */

/** Rows the SQLite harness must create before the contract runs; the fake ignores them. */
export const GUEST_INVITE_CONTRACT_FIXTURES = {
  eventIds: ['evt-wedding', 'evt-gala'],
  userIds: ['user-host'],
} as const

export interface GuestInviteRepositorySubject {
  readonly repo: GuestInviteRepository
  readonly dispose?: () => Promise<void>
}

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')

const LATER = new Date('2026-11-22T10:00:00Z')

const tokenOf = (byte: number): GuestInviteToken => {
  const made = GuestInviteToken.fromBytes(new Uint8Array(16).fill(byte))
  if (!made.ok) throw new Error('token')
  return made.value
}

export const guestInviteRepositoryContract = (
  name: string,
  makeSubject: () => Promise<GuestInviteRepositorySubject>,
): void => {
  describe(`GuestInviteRepository contract: ${name}`, () => {
    let subject: GuestInviteRepositorySubject
    let repo: GuestInviteRepository

    beforeEach(async () => {
      if (subject?.dispose !== undefined) await subject.dispose()
      subject = await makeSubject()
      repo = subject.repo
    })

    it('has no invitation until one is created', async () => {
      expect(await repo.findByEvent(WEDDING)).toBeNull()
      expect(await repo.findByToken(tokenOf(1))).toBeNull()
    })

    it('keeps everything a creation wrote, to the letter', async () => {
      const invite = aGuestInvite({
        eventId: 'evt-wedding',
        enabled: true,
        title: 'Léa fête ses 40 ans',
        startsAt: '2026-12-13T18:00:00Z',
        endsAt: '2026-12-14T02:00:00Z',
        timeZone: 'Europe/Paris',
        venueName: 'Salle des fêtes',
        address: '1 rue de la Gare\n22100 Plouër',
        message: 'Venez comme vous êtes.\nOn mange à 20 h.',
        language: 'de',
        practicalInfo: [
          { kind: 'dress', text: 'Chic' },
          { kind: 'gifts', text: 'Une cagnotte', url: 'https://www.leetchi.com/c/lea' },
          { kind: 'other', title: 'Photos', text: 'Le mur ouvre à 20 h' },
        ],
        addressAfterReply: true,
      })

      await repo.create(invite)
      const read = await repo.findByEvent(WEDDING)

      expect(read?.enabled).toBe(true)
      expect(read?.token.value).toBe(invite.token.value)
      expect(read?.content).toEqual(invite.content)
      expect(read?.updatedAt.toISOString()).toBe(invite.updatedAt.toISOString())
    })

    it('keeps a blank, switched-off invitation with its nulls', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))

      const read = await repo.findByEvent(WEDDING)

      expect(read?.enabled).toBe(false)
      expect(read?.content).toMatchObject({
        title: null,
        startsAt: null,
        endsAt: null,
        timeZone: null,
        venueName: null,
        address: null,
        message: null,
        language: 'fr',
        practicalInfo: [],
        addressAfterReply: false,
      })
    })

    it('saves the practical blocks and the address switch with the rest of the text', async () => {
      const blank = aGuestInvite({ eventId: 'evt-wedding' })
      await repo.create(blank)
      const edited = blank.withContent(
        { practicalInfo: [{ kind: 'stay', text: 'Hôtel du port' }], addressAfterReply: true },
        LATER,
      )
      if (!edited.ok) throw new Error('the fixture is refused')
      await repo.saveContent(edited.value)
      expect((await repo.findByEvent(WEDDING))?.content).toMatchObject({
        practicalInfo: [{ kind: 'stay', title: null, text: 'Hôtel du port', url: null }],
        addressAfterReply: true,
      })

      const cleared = edited.value.withContent(
        { practicalInfo: [], addressAfterReply: false },
        LATER,
      )
      if (!cleared.ok) throw new Error('the fixture is refused')
      await repo.saveContent(cleared.value)
      expect((await repo.findByEvent(WEDDING))?.content).toMatchObject({
        practicalInfo: [],
        addressAfterReply: false,
      })
    })

    it('finds an invitation by its token, switched on or not', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 7 }))

      const read = await repo.findByToken(tokenOf(7))

      expect(read?.eventId).toBe(WEDDING)
      expect(await repo.findByToken(tokenOf(8))).toBeNull()
    })

    it('never answers the invitation of another event', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1, title: 'Mariage' }))
      await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2, title: 'Gala' }))

      expect((await repo.findByEvent(WEDDING))?.content.title).toBe('Mariage')
      expect((await repo.findByEvent(GALA))?.content.title).toBe('Gala')
      expect((await repo.findByToken(tokenOf(2)))?.eventId).toBe(GALA)
    })

    it('refuses a second invitation for the same event', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1 }))

      await expect(
        repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 2 })),
      ).rejects.toThrow(/UNIQUE/)

      expect((await repo.findByEvent(WEDDING))?.token.value).toBe(tokenOf(1).value)
    })

    it('refuses a token another event already holds, on creation and on rotation', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1 }))

      await expect(
        repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 1 })),
      ).rejects.toThrow(/UNIQUE/)
      expect(await repo.findByEvent(GALA)).toBeNull()

      await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))
      await expect(repo.rotateToken(GALA, tokenOf(1), AT)).rejects.toThrow(/UNIQUE/)
      expect((await repo.findByEvent(GALA))?.token.value).toBe(tokenOf(2).value)
      expect((await repo.findByToken(tokenOf(1)))?.eventId).toBe(WEDDING)
    })

    it('rotates the token: the old one stops answering and the rest is untouched', async () => {
      await repo.create(
        aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1, title: 'Avant', enabled: true }),
      )

      await repo.rotateToken(WEDDING, tokenOf(2), LATER)

      expect(await repo.findByToken(tokenOf(1))).toBeNull()
      const read = await repo.findByToken(tokenOf(2))
      expect(read?.eventId).toBe(WEDDING)
      expect(read?.content.title).toBe('Avant')
      expect(read?.enabled).toBe(true)
      expect(read?.updatedAt.toISOString()).toBe(LATER.toISOString())
    })

    it('switches the link on and off without touching the text or the token', async () => {
      await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1, title: 'Avant' }))

      await repo.setEnabled(WEDDING, true, LATER)
      expect((await repo.findByEvent(WEDDING))?.enabled).toBe(true)
      await repo.setEnabled(WEDDING, false, LATER)

      const read = await repo.findByEvent(WEDDING)
      expect(read?.enabled).toBe(false)
      expect(read?.content.title).toBe('Avant')
      expect(read?.token.value).toBe(tokenOf(1).value)
    })

    it('saves the content and only the content, whatever the invitation it is given had read', async () => {
      const stale = aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1, title: 'Avant' })
      await repo.create(stale)
      // Somebody switches the link on and changes it after `stale` was read.
      await repo.setEnabled(WEDDING, true, LATER)
      await repo.rotateToken(WEDDING, tokenOf(2), LATER)

      const edited = stale.withContent({ title: 'Après', message: 'Venez' }, LATER)
      if (!edited.ok) throw new Error('edit')
      await repo.saveContent(edited.value)

      const read = await repo.findByEvent(WEDDING)
      expect(read?.content).toMatchObject({ title: 'Après', message: 'Venez' })
      expect(read?.enabled).toBe(true)
      expect(read?.token.value).toBe(tokenOf(2).value)
      expect(read?.updatedAt.toISOString()).toBe(LATER.toISOString())
    })

    describe('the replies settings (spec 30)', () => {
      const SETTINGS = {
        enabled: true,
        deadline: '2026-12-05',
        closedAt: null,
        form: { ...DEFAULT_RSVP_FORM, maybe: false, partySize: { enabled: true, max: 7 } },
      } as const

      it('has none for an event with no invitation, and the defaults for one that saved none', async () => {
        expect(await repo.findRsvpSettings(WEDDING)).toBeNull()

        await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))

        expect(await repo.findRsvpSettings(WEDDING)).toEqual(DEFAULT_RSVP_SETTINGS)
      })

      it('keeps the switch, the deadline and the form to the letter', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))

        await repo.saveRsvpSettings(WEDDING, SETTINGS)

        expect(await repo.findRsvpSettings(WEDDING)).toEqual(SETTINGS)
      })

      it('names the events with a deadline in a range of days, asked and not closed by hand (R3, R4 candidates)', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
        await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))
        await repo.saveRsvpSettings(WEDDING, SETTINGS)

        expect(await repo.eventsWithRsvpDeadlineBetween('2026-12-05', '2026-12-05')).toEqual([
          WEDDING,
        ])
        expect(await repo.eventsWithRsvpDeadlineBetween('2026-12-01', '2026-12-04')).toEqual([])
        expect(await repo.eventsWithRsvpDeadlineBetween('2026-12-06', '2026-12-09')).toEqual([])

        // Replies switched off, or closed by hand: not a candidate.
        await repo.setRsvpClosedAt(WEDDING, LATER)
        expect(await repo.eventsWithRsvpDeadlineBetween('2026-12-01', '2026-12-09')).toEqual([])
        await repo.setRsvpClosedAt(WEDDING, null)
        await repo.saveRsvpSettings(WEDDING, { ...SETTINGS, enabled: false })
        expect(await repo.eventsWithRsvpDeadlineBetween('2026-12-01', '2026-12-09')).toEqual([])
      })

      it('names the events whose form limits the places and whose party has not started, asked and not closed by hand (R5 candidates)', async () => {
        const before = new Date('2026-12-01T00:00:00.000Z')
        await repo.create(
          aGuestInvite({
            eventId: 'evt-wedding',
            startsAt: '2026-12-13T18:00:00.000Z',
            timeZone: 'Europe/Paris',
          }),
        )
        await repo.create(
          aGuestInvite({
            eventId: 'evt-gala',
            tokenByte: 2,
            startsAt: '2026-12-13T18:00:00.000Z',
            timeZone: 'Europe/Paris',
          }),
        )

        expect(await repo.eventsWithRsvpCapacity(before)).toEqual([])

        await repo.saveRsvpSettings(WEDDING, {
          ...SETTINGS,
          form: { ...SETTINGS.form, capacity: 120 },
        })
        await repo.saveRsvpSettings(GALA, SETTINGS)
        expect(await repo.eventsWithRsvpCapacity(before)).toEqual([WEDDING])

        // The party has started: nothing left to fill.
        expect(await repo.eventsWithRsvpCapacity(new Date('2026-12-13T18:00:00.000Z'))).toEqual([])

        await repo.setRsvpClosedAt(WEDDING, LATER)
        expect(await repo.eventsWithRsvpCapacity(before)).toEqual([])
      })

      it('leaves out an invitation with no start from the capacity candidates', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
        await repo.saveRsvpSettings(WEDDING, {
          ...SETTINGS,
          form: { ...SETTINGS.form, capacity: 120 },
        })

        expect(await repo.eventsWithRsvpCapacity(new Date('2020-01-01T00:00:00.000Z'))).toEqual([])
      })

      it('reads and writes the switch of the mails to guests, on by default, and nothing else', async () => {
        expect(await repo.findMailSettings(WEDDING)).toBeNull()
        await repo.setGuestMails(WEDDING, false)
        expect(await repo.findMailSettings(WEDDING)).toBeNull()

        const invite = aGuestInvite({ eventId: 'evt-wedding' })
        await repo.create(invite)
        expect(await repo.findMailSettings(WEDDING)).toEqual({
          guestMails: true,
          cancelled: false,
          unsentGuestMails: 0,
        })

        await repo.setGuestMails(WEDDING, false)
        expect(await repo.findMailSettings(WEDDING)).toEqual({
          guestMails: false,
          cancelled: false,
          unsentGuestMails: 0,
        })
        expect((await repo.findByEvent(WEDDING))?.updatedAt).toEqual(invite.updatedAt)

        await repo.setGuestMails(WEDDING, true)
        expect((await repo.findMailSettings(WEDDING))?.guestMails).toBe(true)
      })

      describe('cancelling the party (spec 45, G8)', () => {
        const T = new Date('2026-12-02T09:00:00Z')

        it('sets cancelled_at and closes the replies in one act, and touches nothing else', async () => {
          const invite = aGuestInvite({ eventId: 'evt-wedding' })
          await repo.create(invite)
          await repo.saveRsvpSettings(WEDDING, SETTINGS)

          expect(await repo.cancel(WEDDING, T)).toBe(true)

          expect((await repo.findByEvent(WEDDING))?.cancelledAt).toEqual(T)
          expect((await repo.findByToken(invite.token))?.cancelledAt).toEqual(T)
          expect((await repo.findRsvpSettings(WEDDING))?.closedAt).toEqual(T)
          expect((await repo.findMailSettings(WEDDING))?.cancelled).toBe(true)
          const kept = await repo.findByEvent(WEDDING)
          expect(kept?.updatedAt).toEqual(invite.updatedAt)
          expect(kept?.enabled).toBe(invite.enabled)
          expect(kept?.content).toEqual(invite.content)
        })

        it('answers true to the one call that cancelled, and keeps a closing that was already there', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.saveRsvpSettings(WEDDING, SETTINGS)
          await repo.setRsvpClosedAt(WEDDING, LATER)

          expect(await repo.cancel(WEDDING, T)).toBe(true)
          expect(await repo.cancel(WEDDING, new Date('2026-12-03T09:00:00Z'))).toBe(false)

          expect((await repo.findByEvent(WEDDING))?.cancelledAt).toEqual(T)
          expect((await repo.findRsvpSettings(WEDDING))?.closedAt).toEqual(LATER)
        })

        it('restores: answers the instant it lifted, clears it, and leaves the replies closed', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.saveRsvpSettings(WEDDING, SETTINGS)
          await repo.cancel(WEDDING, T)

          expect(await repo.restore(WEDDING)).toEqual(T)
          expect(await repo.restore(WEDDING)).toBeNull()

          expect((await repo.findByEvent(WEDDING))?.cancelledAt).toBeNull()
          expect((await repo.findMailSettings(WEDDING))?.cancelled).toBe(false)
          expect((await repo.findRsvpSettings(WEDDING))?.closedAt).toEqual(T)
        })

        it('is a no-op for an event without an invitation, and does not reach another event', async () => {
          expect(await repo.cancel(WEDDING, T)).toBe(false)
          expect(await repo.restore(WEDDING)).toBeNull()
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 7 }))

          await repo.cancel(WEDDING, T)

          expect((await repo.findByEvent(GALA))?.cancelledAt).toBeNull()
        })
      })

      describe('change tracking (spec 45, G4)', () => {
        const MAILED: TrackedDetails = {
          startsAt: '2026-12-13T18:00:00.000Z',
          startsLocal: '2026-12-13T19:00',
          venueName: 'Salle',
          address: null,
        }
        const NOW: TrackedDetails = { ...MAILED, venueName: 'Moulin' }
        const T1 = new Date('2026-12-01T10:00:00Z')
        const T2 = new Date('2026-12-01T10:30:00Z')

        it('knows nothing of an event without an invitation, and writes nothing to it', async () => {
          expect(await repo.findChangeState(WEDDING)).toBeNull()
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T1 })
          expect(await repo.completeChange(WEDDING, T1, MAILED, 3)).toBe(false)
          expect(await repo.markChangeRound(WEDDING, T1, T2)).toBe(false)
          await repo.saveContent(aGuestInvite({ eventId: 'evt-wedding' }), () => ({
            mailed: MAILED,
            changedAt: T1,
          }))
          await repo.addUnsentGuestMails(WEDDING, 2)
          expect(await repo.findChangeState(WEDDING)).toBeNull()
          expect(await repo.eventsWithPendingChange()).toEqual([])
        })

        it('names the events whose invitation starts in a range of instants, the lower end excluded and the upper included (G5 candidates)', async () => {
          const at = (iso: string): Date => new Date(iso)
          await repo.create(
            aGuestInvite({
              eventId: 'evt-wedding',
              startsAt: '2026-12-13T18:00:00.000Z',
              timeZone: 'Europe/Paris',
            }),
          )
          // An invitation with no start is never a candidate.
          await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))

          expect(
            await repo.eventsStartingBetween(
              at('2026-12-01T00:00:00.000Z'),
              at('2026-12-31T00:00:00.000Z'),
            ),
          ).toEqual([WEDDING])
          expect(
            await repo.eventsStartingBetween(
              at('2026-12-13T17:59:59.999Z'),
              at('2026-12-13T18:00:00.000Z'),
            ),
          ).toEqual([WEDDING])
          expect(
            await repo.eventsStartingBetween(
              at('2026-12-13T18:00:00.000Z'),
              at('2026-12-31T00:00:00.000Z'),
            ),
          ).toEqual([])
          expect(
            await repo.eventsStartingBetween(
              at('2026-12-01T00:00:00.000Z'),
              at('2026-12-13T17:59:59.999Z'),
            ),
          ).toEqual([])
        })

        it('lists the soonest start first, then by id (G5 candidates, the budget goes to the most pressed)', async () => {
          const start = (iso: string, id: string, byte: number) =>
            repo.create(
              aGuestInvite({
                eventId: id,
                startsAt: iso,
                timeZone: 'Europe/Paris',
                tokenByte: byte,
              }),
            )
          await start('2026-12-13T20:00:00.000Z', 'evt-wedding', 1)
          await start('2026-12-13T08:00:00.000Z', 'evt-gala', 2)

          expect(
            await repo.eventsStartingBetween(
              new Date('2026-12-01T00:00:00.000Z'),
              new Date('2026-12-31T00:00:00.000Z'),
            ),
          ).toEqual([GALA, WEDDING])
        })

        it('compares the bounds as instants across day, month and year ends (ISO text order is time order)', async () => {
          const at = (iso: string): Date => new Date(iso)
          await repo.create(
            aGuestInvite({
              eventId: 'evt-wedding',
              startsAt: '2026-12-31T23:59:59.999Z',
              timeZone: 'Europe/Paris',
            }),
          )
          await repo.create(
            aGuestInvite({
              eventId: 'evt-gala',
              startsAt: '2027-01-01T00:00:00.000Z',
              timeZone: 'Europe/Paris',
              tokenByte: 2,
            }),
          )

          const between = (from: string, to: string) => repo.eventsStartingBetween(at(from), at(to))
          expect(await between('2026-12-31T23:59:59.998Z', '2026-12-31T23:59:59.999Z')).toEqual([
            WEDDING,
          ])
          expect(await between('2026-12-31T23:59:59.999Z', '2027-01-01T00:00:00.000Z')).toEqual([
            GALA,
          ])
          expect(await between('2026-12-09T09:59:59.999Z', '2026-12-10T00:00:00.000Z')).toEqual([])
          expect(await between('2026-12-31T23:59:59.999Z', '2027-01-01T00:00:00.001Z')).toEqual([
            GALA,
          ])
          expect(await between('2026-01-01T00:00:00.000Z', '2027-12-31T00:00:00.000Z')).toEqual([
            WEDDING,
            GALA,
          ])
        })

        it('starts with no baseline, no change and nothing mailed', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))

          expect(await repo.findChangeState(WEDDING)).toEqual({
            mailedDetails: null,
            detailsChangedAt: null,
            changeMailsSent: 0,
            lastChangeMailAt: null,
            changeRoundAt: null,
          })
          expect(await repo.eventsWithPendingChange()).toEqual([])
        })

        it('writes the baseline and the date of the last change, and lists the event while one is pending', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))

          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T1 })

          expect(await repo.findChangeState(WEDDING)).toMatchObject({
            mailedDetails: MAILED,
            detailsChangedAt: T1,
          })
          expect(await repo.eventsWithPendingChange()).toEqual([WEDDING])
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: null })
          expect(await repo.eventsWithPendingChange()).toEqual([])
        })

        it('settles the round it read and no other: a newer change stays, and nothing is counted for it', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T2 })

          expect(await repo.completeChange(WEDDING, T1, NOW, 4)).toBe(false)
          expect(await repo.findChangeState(WEDDING)).toMatchObject({
            mailedDetails: MAILED,
            detailsChangedAt: T2,
            changeMailsSent: 0,
          })
          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)

          expect(await repo.completeChange(WEDDING, T2, NOW, 4)).toBe(true)
          expect(await repo.findChangeState(WEDDING)).toEqual({
            mailedDetails: NOW,
            detailsChangedAt: null,
            changeMailsSent: 0,
            lastChangeMailAt: null,
            changeRoundAt: null,
          })
          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(4)
          expect(await repo.completeChange(WEDDING, T2, NOW, 4)).toBe(false)
          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(4)
        })

        it('counts the first mail of a round once, keeps the round key, and clears both when the round is settled', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T1 })

          expect(await repo.markChangeRound(WEDDING, T1, T2)).toBe(true)
          expect(await repo.markChangeRound(WEDDING, T1, new Date(T2.getTime() + 1))).toBe(false)
          expect(await repo.findChangeState(WEDDING)).toMatchObject({
            changeMailsSent: 1,
            lastChangeMailAt: T2,
            changeRoundAt: T1,
            detailsChangedAt: T1,
          })

          // A host saves again while the round is half sent: the round and its count stand.
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T2 })
          expect(await repo.findChangeState(WEDDING)).toMatchObject({
            changeMailsSent: 1,
            changeRoundAt: T1,
          })

          expect(await repo.completeChange(WEDDING, T2, NOW, 0)).toBe(true)
          expect(await repo.findChangeState(WEDDING)).toEqual({
            mailedDetails: NOW,
            detailsChangedAt: null,
            changeMailsSent: 1,
            lastChangeMailAt: T2,
            changeRoundAt: null,
          })
        })

        it('lists the events with a pending change, the oldest change first', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T2 })
          await repo.setChangeTracking(GALA, { mailed: MAILED, changedAt: T1 })

          expect(await repo.eventsWithPendingChange()).toEqual([GALA, WEDDING])
        })

        it('writes the content and its trace together, from the state it reads, and resets the unsent count on request', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T1 })
          await repo.addUnsentGuestMails(WEDDING, 3)
          const seen: (Date | null)[] = []

          await repo.saveContent(
            aGuestInvite({ eventId: 'evt-wedding', title: 'Autre' }),
            (state) => {
              seen.push(state.detailsChangedAt)
              return { mailed: NOW, changedAt: T2, resetUnsent: false }
            },
          )
          expect(seen).toEqual([T1])
          expect((await repo.findByEvent(WEDDING))?.content.title).toBe('Autre')
          expect(await repo.findChangeState(WEDDING)).toMatchObject({
            mailedDetails: NOW,
            detailsChangedAt: T2,
          })
          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(3)

          await repo.saveContent(aGuestInvite({ eventId: 'evt-wedding' }), () => ({
            mailed: NOW,
            changedAt: null,
            resetUnsent: true,
          }))
          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
          expect((await repo.findChangeState(WEDDING))?.detailsChangedAt).toBeNull()
        })

        it('never touches the text of the invitation', async () => {
          const invite = aGuestInvite({ eventId: 'evt-wedding' })
          await repo.create(invite)
          await repo.setChangeTracking(WEDDING, { mailed: MAILED, changedAt: T1 })

          expect((await repo.findByEvent(WEDDING))?.updatedAt).toEqual(invite.updatedAt)
          expect((await repo.findByEvent(WEDDING))?.content).toEqual(invite.content)
        })

        it('counts the mails that could not leave, for this event only, and ignores nothing to add', async () => {
          await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
          await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))

          await repo.addUnsentGuestMails(WEDDING, 2)
          await repo.addUnsentGuestMails(WEDDING, 3)
          await repo.addUnsentGuestMails(WEDDING, 0)

          expect((await repo.findMailSettings(WEDDING))?.unsentGuestMails).toBe(5)
          expect((await repo.findMailSettings(GALA))?.unsentGuestMails).toBe(0)
        })
      })

      it('closes and reopens without touching the rest, and a save does not lift the closing', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding' }))
        await repo.saveRsvpSettings(WEDDING, SETTINGS)

        await repo.setRsvpClosedAt(WEDDING, LATER)
        await repo.saveRsvpSettings(WEDDING, {
          ...SETTINGS,
          deadline: '2026-12-06',
          closedAt: null,
        })

        const closed = await repo.findRsvpSettings(WEDDING)
        expect(closed?.closedAt?.toISOString()).toBe(LATER.toISOString())
        expect(closed?.deadline).toBe('2026-12-06')
        expect(closed?.form).toEqual(SETTINGS.form)

        await repo.setRsvpClosedAt(WEDDING, null)
        expect(await repo.findRsvpSettings(WEDDING)).toEqual({
          ...SETTINGS,
          deadline: '2026-12-06',
        })
      })

      it('touches neither the text, nor the token, nor the invitation switch, nor its date', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1, title: 'Avant' }))
        const before = await repo.findByEvent(WEDDING)

        await repo.saveRsvpSettings(WEDDING, SETTINGS)
        await repo.setRsvpClosedAt(WEDDING, LATER)

        const after = await repo.findByEvent(WEDDING)
        expect(after?.content).toEqual(before?.content)
        expect(after?.enabled).toBe(false)
        expect(after?.token.value).toBe(before?.token.value)
        expect(after?.updatedAt.toISOString()).toBe(before?.updatedAt.toISOString())
      })

      it('keeps the settings of each event apart', async () => {
        await repo.create(aGuestInvite({ eventId: 'evt-wedding', tokenByte: 1 }))
        await repo.create(aGuestInvite({ eventId: 'evt-gala', tokenByte: 2 }))

        await repo.saveRsvpSettings(WEDDING, SETTINGS)
        await repo.setRsvpClosedAt(WEDDING, LATER)

        expect(await repo.findRsvpSettings(GALA)).toEqual(DEFAULT_RSVP_SETTINGS)
      })

      it('writes nothing for an event that has no invitation', async () => {
        await repo.saveRsvpSettings(WEDDING, SETTINGS)
        await repo.setRsvpClosedAt(WEDDING, LATER)

        expect(await repo.findRsvpSettings(WEDDING)).toBeNull()
      })
    })

    it('does nothing for an event that has no invitation, whichever write it is', async () => {
      await repo.saveContent(aGuestInvite({ eventId: 'evt-wedding', title: 'Fantôme' }))
      await repo.setEnabled(WEDDING, true, LATER)
      await repo.rotateToken(WEDDING, tokenOf(3), LATER)

      expect(await repo.findByEvent(WEDDING)).toBeNull()
      expect(await repo.findByToken(tokenOf(3))).toBeNull()
    })
  })
}
