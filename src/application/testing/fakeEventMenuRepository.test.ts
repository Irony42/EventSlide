import { describe, expect, it } from 'vitest'
import { AT, anEvent } from './builders'
import { FakeEventRepository } from './fakeEventRepository'
import {
  CONTRACT_EVENTS,
  eventMenuRepositoryContract,
} from './contracts/eventMenuRepositoryContract'
import { asEventId } from '../../domain/shared/ids'
import { FakeEventMenuRepository } from './fakeEventMenuRepository'

eventMenuRepositoryContract('fake', async () => ({
  repository: new FakeEventMenuRepository().withEvents(...CONTRACT_EVENTS.map(asEventId)),
}))

describe('FakeEventMenuRepository over an event repository', () => {
  const menu = { courses: [{ label: '', dishes: ['Quiche'] }], showOnInvite: true }

  it('stores the menu of an event the repository holds, and nothing for one it does not', async () => {
    const events = new FakeEventRepository()
    events.seed(anEvent({ id: asEventId('event-1') }))
    const menus = new FakeEventMenuRepository(events)

    await menus.save(asEventId('event-1'), menu, AT)
    await menus.save(asEventId('event-ghost'), menu, AT)

    expect(await menus.find(asEventId('event-1'))).toEqual(menu)
    expect(await menus.find(asEventId('event-ghost'))).toBeNull()
  })
})
