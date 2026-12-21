import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { EventMenu } from '../../../domain/events/eventMenu'
import { asEventId } from '../../../domain/shared/ids'
import type { EventMenuRepository } from '../../ports/eventMenuRepository'
import { AT, atPlus } from '../builders'

export const CONTRACT_EVENTS = ['event-1', 'event-2'] as const

const EVENT = asEventId('event-1')
const OTHER = asEventId('event-2')

const DINNER: EventMenu = {
  courses: [
    { label: 'Entrée', dishes: ['Velouté de potiron'] },
    { label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] },
  ],
  showOnInvite: true,
}

export const eventMenuRepositoryContract = (
  name: string,
  makeSubject: () => Promise<{ repository: EventMenuRepository; dispose?: () => Promise<void> }>,
): void => {
  describe(`EventMenuRepository contract: ${name}`, () => {
    let repository: EventMenuRepository
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repository = subject.repository
      dispose = subject.dispose
    })

    afterEach(async () => {
      await dispose?.()
    })

    it('knows no menu for an event that has none', async () => {
      expect(await repository.find(EVENT)).toBeNull()
    })

    it('reads back what was saved, courses in order, switch included', async () => {
      await repository.save(EVENT, DINNER, AT)
      expect(await repository.find(EVENT)).toEqual(DINNER)
      await repository.save(EVENT, { ...DINNER, showOnInvite: false }, AT)
      expect((await repository.find(EVENT))?.showOnInvite).toBe(false)
    })

    it('replaces the menu held', async () => {
      await repository.save(EVENT, DINNER, AT)
      const lunch: EventMenu = { courses: [{ label: '', dishes: ['Quiche'] }], showOnInvite: true }
      await repository.save(EVENT, lunch, atPlus(5))
      expect(await repository.find(EVENT)).toEqual(lunch)
    })

    it('keeps one event’s menu apart from another’s', async () => {
      await repository.save(EVENT, DINNER, AT)
      expect(await repository.find(OTHER)).toBeNull()
      await repository.save(
        OTHER,
        { courses: [{ label: '', dishes: ['Pizza'] }], showOnInvite: true },
        AT,
      )
      expect(await repository.find(EVENT)).toEqual(DINNER)
    })

    it('removes the row when the menu has no course', async () => {
      await repository.save(EVENT, DINNER, AT)
      await repository.save(EVENT, { courses: [], showOnInvite: false }, AT)
      expect(await repository.find(EVENT)).toBeNull()
    })

    it('stores nothing for an event that does not exist', async () => {
      await repository.save(asEventId('event-ghost'), DINNER, AT)
      expect(await repository.find(asEventId('event-ghost'))).toBeNull()
    })

    it('deletes the menu, and deleting twice is harmless', async () => {
      await repository.save(EVENT, DINNER, AT)
      await repository.delete(EVENT)
      await repository.delete(EVENT)
      expect(await repository.find(EVENT)).toBeNull()
    })
  })
}
