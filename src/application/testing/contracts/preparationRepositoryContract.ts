import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import type { PreparationRepository } from '../../ports/preparationRepository'
import { AT, atPlus } from '../builders'

export const CONTRACT_EVENTS = ['event-1', 'event-2'] as const

const EVENT = asEventId('event-1')
const OTHER = asEventId('event-2')

export const preparationRepositoryContract = (
  name: string,
  makeSubject: () => Promise<{ repository: PreparationRepository; dispose?: () => Promise<void> }>,
): void => {
  describe(`PreparationRepository contract: ${name}`, () => {
    let repository: PreparationRepository
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repository = subject.repository
      dispose = subject.dispose
    })

    afterEach(async () => {
      await dispose?.()
    })

    it('knows nothing of an event that has no row', async () => {
      expect(await repository.find(EVENT)).toEqual({
        appearanceAckAt: null,
        moderationAckAt: null,
        printOpenedAt: null,
        wallSeenAt: null,
        testWallServedAt: null,
        dismissedAt: null,
        invitationsDeclinedAt: null,
      })
    })

    it.each([
      ['appearance', 'appearanceAckAt'],
      ['moderation', 'moderationAckAt'],
      ['print', 'printOpenedAt'],
      ['wall', 'wallSeenAt'],
      ['invitations', 'invitationsDeclinedAt'],
    ] as const)('records the date of the %s fact', async (fact, field) => {
      await repository.acknowledge(EVENT, fact, AT)
      expect((await repository.find(EVENT))[field]).toEqual(AT)
    })

    it('takes the no-invitation agreement back, and only that one', async () => {
      await repository.acknowledge(EVENT, 'invitations', AT)
      await repository.acknowledge(EVENT, 'print', AT)
      await repository.retract(EVENT, 'invitations')
      const record = await repository.find(EVENT)
      expect(record.invitationsDeclinedAt).toBeNull()
      expect(record.printOpenedAt).toEqual(AT)
      await repository.acknowledge(EVENT, 'invitations', atPlus(9))
      expect((await repository.find(EVENT)).invitationsDeclinedAt).toEqual(atPlus(9))
    })

    it('retracts nothing for an event with no row, nor for another event', async () => {
      await repository.acknowledge(EVENT, 'invitations', AT)
      await repository.retract(OTHER, 'invitations')
      expect((await repository.find(EVENT)).invitationsDeclinedAt).toEqual(AT)
      expect((await repository.find(OTHER)).invitationsDeclinedAt).toBeNull()
    })

    it('keeps the first date of a fact', async () => {
      await repository.acknowledge(EVENT, 'print', AT)
      await repository.acknowledge(EVENT, 'print', atPlus(60_000))
      expect((await repository.find(EVENT)).printOpenedAt).toEqual(AT)
    })

    it('restates a date only when it is the one named, and for that event alone', async () => {
      await repository.acknowledge(EVENT, 'moderation', AT)

      await repository.restate(OTHER, 'moderation', AT, atPlus(5))
      await repository.restate(EVENT, 'moderation', atPlus(1), atPlus(5))
      expect((await repository.find(EVENT)).moderationAckAt).toEqual(AT)
      expect((await repository.find(OTHER)).moderationAckAt).toBeNull()

      await repository.restate(EVENT, 'moderation', AT, atPlus(5))
      expect((await repository.find(EVENT)).moderationAckAt).toEqual(atPlus(5))
    })

    it('keeps the other facts when one is recorded', async () => {
      await repository.acknowledge(EVENT, 'print', AT)
      await repository.acknowledge(EVENT, 'wall', atPlus(1_000))
      const record = await repository.find(EVENT)
      expect(record.printOpenedAt).toEqual(AT)
      expect(record.wallSeenAt).toEqual(atPlus(1_000))
    })

    it('hides and shows the list again', async () => {
      await repository.setDismissed(EVENT, AT)
      expect((await repository.find(EVENT)).dismissedAt).toEqual(AT)
      await repository.setDismissed(EVENT, null)
      expect((await repository.find(EVENT)).dismissedAt).toBeNull()
    })

    it('keeps the facts when the list is hidden', async () => {
      await repository.acknowledge(EVENT, 'print', AT)
      await repository.setDismissed(EVENT, atPlus(5))
      expect((await repository.find(EVENT)).printOpenedAt).toEqual(AT)
    })

    it('answers for one event only', async () => {
      await repository.acknowledge(EVENT, 'wall', AT)
      await repository.setDismissed(EVENT, AT)
      expect(await repository.find(OTHER)).toMatchObject({ wallSeenAt: null, dismissedAt: null })
    })

    it('records nothing for an event that does not exist', async () => {
      const ghost = asEventId('nobody')
      await repository.acknowledge(ghost, 'wall', AT)
      await repository.setDismissed(ghost, AT)
      expect(await repository.find(ghost)).toMatchObject({ wallSeenAt: null, dismissedAt: null })
    })

    describe('the rehearsal session (spec 38)', () => {
      const PHOTO = asPhotoId('photo-1')
      const EXPIRY = atPlus(20 * 60_000)

      it('knows no session for an event that never started one', async () => {
        expect(await repository.findTestSession(EVENT)).toBeNull()
      })

      it('keeps the digest, the expiry and no photograph yet', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        expect(await repository.findTestSession(EVENT)).toEqual({
          tokenHash: 'digest-1',
          expiresAt: EXPIRY,
          photoId: null,
        })
      })

      it('replaces a session, forgetting its photograph, and keeps the wall fact', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        await repository.attachTestPhoto(EVENT, 'digest-1', PHOTO)
        await repository.markTestWallServed(EVENT, atPlus(1_000), AT)

        await repository.startTestSession(EVENT, 'digest-2', atPlus(40 * 60_000))

        expect(await repository.findTestSession(EVENT)).toMatchObject({
          tokenHash: 'digest-2',
          photoId: null,
        })
        expect((await repository.find(EVENT)).testWallServedAt).toEqual(atPlus(1_000))
      })

      it('attaches one photograph to the current session, and refuses a second', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)

        expect(await repository.attachTestPhoto(EVENT, 'digest-1', PHOTO)).toBe(true)
        expect(await repository.attachTestPhoto(EVENT, 'digest-1', asPhotoId('photo-2'))).toBe(
          false,
        )
        expect((await repository.findTestSession(EVENT))?.photoId).toBe(PHOTO)
      })

      it('refuses a photograph for a session that has been replaced, or never was', async () => {
        await repository.startTestSession(EVENT, 'digest-2', EXPIRY)

        expect(await repository.attachTestPhoto(EVENT, 'digest-1', PHOTO)).toBe(false)
        expect(await repository.attachTestPhoto(OTHER, 'digest-2', PHOTO)).toBe(false)
      })

      it('ends a session and keeps the wall fact', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        await repository.markTestWallServed(EVENT, atPlus(1_000), AT)

        await repository.clearTestSession(EVENT)

        expect(await repository.findTestSession(EVENT)).toBeNull()
        expect((await repository.find(EVENT)).testWallServedAt).toEqual(atPlus(1_000))
      })

      it('records the wall serving a photograph once, and again for a later one', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        await repository.markTestWallServed(EVENT, atPlus(5_000), atPlus(1_000))
        // The wall polls: a second read of the same photograph moves nothing.
        await repository.markTestWallServed(EVENT, atPlus(9_000), atPlus(1_000))
        expect((await repository.find(EVENT)).testWallServedAt).toEqual(atPlus(5_000))

        // A photograph sent after that date is another one: its own serving is recorded.
        await repository.markTestWallServed(EVENT, atPlus(30_000), atPlus(20_000))
        expect((await repository.find(EVENT)).testWallServedAt).toEqual(atPlus(30_000))
      })

      it('lists the sessions of every event, with their expiry', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        await repository.startTestSession(OTHER, 'digest-2', atPlus(1_000))
        await repository.clearTestSession(OTHER)

        expect(await repository.listTestSessions()).toEqual([{ eventId: EVENT, expiresAt: EXPIRY }])
      })

      it('records nothing for an event that does not exist', async () => {
        const ghost = asEventId('nobody')
        await repository.startTestSession(ghost, 'digest-1', EXPIRY)
        expect(await repository.findTestSession(ghost)).toBeNull()
      })

      it('keeps the session of one event from another', async () => {
        await repository.startTestSession(EVENT, 'digest-1', EXPIRY)
        expect(await repository.findTestSession(OTHER)).toBeNull()
      })
    })
  })
}
