import { AuditEntry } from '../../../domain/audit/auditEntry'
import {
  applyEventMenu,
  EMPTY_EVENT_MENU,
  eventMenuEquals,
  isEmptyEventMenu,
  type EventMenu,
} from '../../../domain/events/eventMenu'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventMenuRepository } from '../../ports/eventMenuRepository'
import type { Event } from '../../../domain/events/event'
import type { EventRepository } from '../../ports/eventRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import {
  requireEditable,
  requireEventRole,
  requireReadable,
  requireWritable,
} from '../shared/eventRole'

/**
 * The host's side of the event's menu (spec 52): read it, write it whole.
 *
 * **`manageEvent`** (the owner and a co-organiser): a moderator is `403 auth.forbidden`, a stranger
 * `404 event.notFound`. The role is asked first, then the state of the event: a suspended client
 * reads and writes nothing (`403 client.suspended`), an event taken down is `404`, and an archived
 * one cannot be written (`409 event.immutable`); a closed event may still be edited.
 *
 * `get` answers the empty menu (shown on the invitation) for an event that has none: nothing is
 * created by a read. `save` takes the whole menu, judged by the domain (one code per field). A menu
 * with no course removes the row. **A save that changes nothing writes and audits nothing**; a real
 * change writes one line, `event.menuSaved`, **before** the change and never with a word of content.
 */

export interface EventMenuDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly menus: EventMenuRepository
}

export interface GetEventMenuInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface SaveEventMenuInput extends GetEventMenuInput {
  /** The whole menu, untrusted: the domain judges it. */
  readonly menu: unknown
}

export type GetEventMenu = (input: GetEventMenuInput) => Promise<Result<EventMenu, DomainError>>
export type SaveEventMenu = (input: SaveEventMenuInput) => Promise<Result<EventMenu, DomainError>>

const open = async (
  { events, memberships }: Pick<EventMenuDeps, 'events' | 'memberships'>,
  { eventId, actorId }: GetEventMenuInput,
  mode: 'read' | 'write',
): Promise<Result<Event, DomainError>> => {
  const event = await events.findById(eventId)
  if (event === null) return err(DomainError.notFound('event.notFound'))

  const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
  if (!allowed.ok) return allowed

  const reachable = mode === 'write' ? requireWritable(event) : requireReadable(event)
  if (!reachable.ok) return reachable
  if (mode === 'write') {
    const editable = requireEditable(event)
    if (!editable.ok) return editable
  }
  return ok(event)
}

export const makeGetEventMenu =
  (deps: EventMenuDeps): GetEventMenu =>
  async (input) => {
    const opened = await open(deps, input, 'read')
    if (!opened.ok) return opened
    return ok((await deps.menus.find(input.eventId)) ?? EMPTY_EVENT_MENU)
  }

export const makeSaveEventMenu =
  (deps: EventMenuDeps & { readonly audit: AuditRecorder; readonly clock: Clock }): SaveEventMenu =>
  async (input) => {
    const opened = await open(deps, input, 'write')
    if (!opened.ok) return opened
    const event = opened.value

    const parsed = applyEventMenu(input.menu)
    if (!parsed.ok) return parsed
    // Every empty menu is the same menu: the switch of a menu with nothing in it says nothing.
    const next = isEmptyEventMenu(parsed.value) ? EMPTY_EVENT_MENU : parsed.value

    const held = (await deps.menus.find(input.eventId)) ?? EMPTY_EVENT_MENU
    if (eventMenuEquals(held, next)) return ok(held)

    const now = deps.clock.now()
    const entry = AuditEntry.create({
      at: now,
      actor: { kind: 'member', userId: input.actorId },
      action: 'event.menuSaved',
      subject: { type: 'event', id: event.id },
      clientId: event.clientId,
      details: {},
    })
    if (!entry.ok) return entry
    await deps.audit.record(entry.value)

    await deps.menus.save(input.eventId, next, now)
    return ok(next)
  }
