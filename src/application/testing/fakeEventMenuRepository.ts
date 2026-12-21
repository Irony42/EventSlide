import { isEmptyEventMenu, type EventMenu } from '../../domain/events/eventMenu'
import type { EventId } from '../../domain/shared/ids'
import type { EventMenuRepository } from '../ports/eventMenuRepository'
import type { EventRepository } from '../ports/eventRepository'

/**
 * `EventMenuRepository` in memory. An event "exists" when it was declared with `withEvents` or,
 * when the fake is built over an event repository, when that repository has it: the SQLite adapter
 * stores nothing for an event that is not there, and so does this.
 */
export class FakeEventMenuRepository implements EventMenuRepository {
  private readonly menus = new Map<EventId, EventMenu>()
  private readonly declared = new Set<EventId>()

  constructor(private readonly events?: Pick<EventRepository, 'findById'>) {}

  withEvents(...ids: readonly EventId[]): this {
    for (const id of ids) this.declared.add(id)
    return this
  }

  private async exists(eventId: EventId): Promise<boolean> {
    if (this.declared.has(eventId)) return true
    return this.events !== undefined && (await this.events.findById(eventId)) !== null
  }

  async find(eventId: EventId): Promise<EventMenu | null> {
    return this.menus.get(eventId) ?? null
  }

  async save(eventId: EventId, menu: EventMenu, _at: Date): Promise<void> {
    if (!(await this.exists(eventId))) return
    if (isEmptyEventMenu(menu)) this.menus.delete(eventId)
    else this.menus.set(eventId, menu)
  }

  async delete(eventId: EventId): Promise<void> {
    this.menus.delete(eventId)
  }
}
