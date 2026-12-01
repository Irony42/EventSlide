import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { asEventId } from '../../../domain/shared/ids'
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
        dismissedAt: null,
      })
    })

    it.each([
      ['appearance', 'appearanceAckAt'],
      ['moderation', 'moderationAckAt'],
      ['print', 'printOpenedAt'],
      ['wall', 'wallSeenAt'],
    ] as const)('records the date of the %s fact', async (fact, field) => {
      await repository.acknowledge(EVENT, fact, AT)
      expect((await repository.find(EVENT))[field]).toEqual(AT)
    })

    it('keeps the first date of a fact', async () => {
      await repository.acknowledge(EVENT, 'print', AT)
      await repository.acknowledge(EVENT, 'print', atPlus(60_000))
      expect((await repository.find(EVENT)).printOpenedAt).toEqual(AT)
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
  })
}
