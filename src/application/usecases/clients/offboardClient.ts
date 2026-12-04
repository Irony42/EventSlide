import type { AuditActorInput } from '../../../domain/audit/auditActor'
import { AuditEntry } from '../../../domain/audit/auditEntry'
import type { Event } from '../../../domain/events/event'
import { DomainError } from '../../../domain/shared/errors'
import type { ClientId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EraseWallRemote } from '../wallRemote/releaseWallRemote'
import type { TakedownHook } from '../notices/notifyTakedown'
import { parseHostNotice, type HostNotice } from '../site/operatorAct'
import type { EventRepository } from '../../ports/eventRepository'
import { addDays } from '../../../domain/shared/time'

/** Between a day and a year: a window to export in, and a client that is not kept for ever. */
export const OFFBOARD_GRACE_DAYS = { min: 1, max: 365 } as const

export interface OffboardClientInput extends HostNotice {
  readonly clientId: ClientId
  readonly actor: AuditActorInput
  /** How long the client keeps its albums, from now, to export them (docs/ROADMAP.md §4.4). */
  readonly graceDays: number
}

export interface OffboardClientDeps {
  readonly clients: ClientRepository
  readonly events: Pick<EventRepository, 'listByClient' | 'save'>
  readonly audit: AuditRecorder
  readonly clock: Clock
  /** Tells the client's owners and contact address, when the operator asked to (spec 32, A4). */
  readonly notice?: TakedownHook
  /** Erases the wall remote control's state of each live event it closes (spec 40), as every other way out of `live`. */
  readonly eraseWallRemote?: EraseWallRemote
}

export type OffboardClient = (input: OffboardClientInput) => Promise<Result<void, DomainError>>

/**
 * Ends a client's engagement (G2-14 part 3, roadmap §10.7): the relationship is over, and the
 * operator does it without a database console.
 *
 * - **Live events are closed and drafts archived**, so nothing is left running or openable. An
 *   event that is already closed or archived stays as it is: its album is what the client may still
 *   export. A closed event's own schedule is cleared, so it cannot reopen itself.
 * - **The client is frozen**, as by `suspendClient` (its public surfaces answer as for an unknown
 *   event and its members read and cannot write), and **its albums are given a purge date**,
 *   `graceDays` from now, in `clients.purge_after`: the retention sweep already purges every event of
 *   a client whose date has passed, so the albums go with no new deletion path.
 * - What happens next is `finalizeOffboardedClients`, run by the same sweep once the events are gone:
 *   the accounts that belonged to nothing else and the client row go.
 *
 * It records one `client.offboarded` line with the window and the number of events it moved, never
 * which ones. Write-ahead: the line is built (so validated) and recorded before anything changes;
 * the events are moved before the client is marked, so a failure half way leaves a client that is
 * not offboarded and whose events are already closed, and asking again finishes the job.
 *
 * Idempotent: a client already being offboarded keeps its first date, nothing is written and no
 * second line is added. `400 client.graceInvalid` for a window outside `1..365` days, asked before
 * anything is read.
 */
export const makeOffboardClient =
  ({
    clients,
    events,
    audit,
    clock,
    notice,
    eraseWallRemote,
  }: OffboardClientDeps): OffboardClient =>
  async ({ clientId, actor, graceDays, notifyHost, hostReason }) => {
    const told = parseHostNotice({ notifyHost, hostReason })
    if (!told.ok) return told
    if (
      !Number.isInteger(graceDays) ||
      graceDays < OFFBOARD_GRACE_DAYS.min ||
      graceDays > OFFBOARD_GRACE_DAYS.max
    ) {
      return err(DomainError.invalid('client.graceInvalid'))
    }

    const client = await clients.findById(clientId)
    if (client === null) return err(DomainError.notFound('client.notFound'))
    if (client.isOffboarding()) return ok(undefined)

    const at = clock.now()
    const moved: Event[] = []
    const wasLive: Event['id'][] = []
    let closed = 0
    let archived = 0
    for (const event of await events.listByClient(clientId)) {
      let next: Event = event
      if (event.status === 'live') {
        const closing = event.close(at)
        if (!closing.ok) return closing
        next = closing.value
        closed += 1
        wasLive.push(event.id)
      } else if (event.status === 'draft') {
        const archiving = event.archive(at)
        if (!archiving.ok) return archiving
        next = archiving.value
        archived += 1
      }
      // An event that is left closed must not be reopened by its own schedule: the schedule sweep
      // would make it live again with no `closedAt`, and the purge reads `closedAt`, so the album
      // would never be purged and the client never finalised. An archived event refuses a reopening.
      if (
        next.status !== 'archived' &&
        (next.scheduledOpenAt !== null || next.scheduledCloseAt !== null)
      ) {
        const cleared = next.reschedule({ scheduledOpenAt: null, scheduledCloseAt: null }, at)
        if (!cleared.ok) return cleared
        next = cleared.value
      }
      if (next !== event) moved.push(next)
    }

    const entry = AuditEntry.create({
      at,
      actor,
      action: 'client.offboarded',
      subject: { type: 'client', id: client.id },
      clientId: client.id,
      details: { graceDays, closed, archived },
    })
    if (!entry.ok) return entry

    await audit.record(entry.value)
    for (const event of moved) {
      if (wasLive.includes(event.id)) await eraseWallRemote?.(event.id)
      await events.save(event)
      // Again after the save: an order given in the gap must not survive into the closed event.
      if (wasLive.includes(event.id)) await eraseWallRemote?.(event.id)
    }
    await clients.save(client.offboard(at, addDays(at, graceDays)))
    if (told.value.tell) {
      notice?.({ kind: 'clientOffboarded', clientId: client.id, reason: told.value.reason, at })
    }
    return ok(undefined)
  }
