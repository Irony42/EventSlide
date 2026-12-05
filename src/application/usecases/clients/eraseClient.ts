import type { AuditActorInput } from '../../../domain/audit/auditActor'
import { AuditEntry } from '../../../domain/audit/auditEntry'
import { DomainError } from '../../../domain/shared/errors'
import type { ClientId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { BookFileStore } from '../../ports/bookFileStore'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { ExportFileStore } from '../../ports/exportFileStore'
import type { MediaStore } from '../../ports/mediaStore'
import type { SignupRepository } from '../../ports/signupRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { deleteEventWithFiles } from '../events/deleteEventWithFiles'
import type { TakedownNoticePreparer } from '../notices/notifyTakedown'
import { parseHostNotice, type HostNotice } from '../site/operatorAct'
import type { EraseWallRemote } from '../wallRemote/releaseWallRemote'
import type { FinalizeClient } from './finalizeOffboardedClients'
import type { FeedbackErasure } from '../feedback/feedbackErasure'

export interface EraseClientInput extends HostNotice {
  readonly clientId: ClientId
  readonly actor: AuditActorInput
}

export interface EraseClientDeps {
  readonly clients: ClientRepository
  readonly events: Pick<EventRepository, 'listByClient' | 'deleteUnlessHeld'>
  readonly media: Pick<MediaStore, 'deleteEvent'>
  /** Who had a part in each event, read before the event goes: an account invited to an event only is judged too. */
  readonly memberships: Pick<MembershipRepository, 'listForEvent'>
  readonly bookFiles?: Pick<BookFileStore, 'delete'>
  readonly exportFiles?: Pick<ExportFileStore, 'delete'>
  readonly signups: Pick<SignupRepository, 'eraseForClient'>
  readonly finalizeClient: FinalizeClient
  readonly audit: AuditRecorder
  readonly clock: Clock
  /** Reads the owners and the contact address before they are deleted, when the operator asked to tell them. */
  readonly notice?: TakedownNoticePreparer
  /** Erases the wall remote control's state of each live event it deletes (spec 40). */
  readonly eraseWallRemote?: EraseWallRemote
  /** Applies the withdrawal rule to every feedback written about the client (spec 43), before its events go. */
  readonly feedbackErasure?: Pick<FeedbackErasure, 'forClient'> | undefined
}

export type EraseClient = (input: EraseClientInput) => Promise<Result<void, DomainError>>

/**
 * Deletes a client **at once**, with everything it holds: the operator's answer to "delete this account, its
 * events and its photographs", where `offboardClient` gives the client a window to export first.
 *
 * In this order, each step what an existing path already does, so nothing here is a new way to delete:
 *
 * 1. **Refusals, before anything is written.** `400 takedown.hostReasonInvalid` for a reason for the host that
 *    is too long, `404 client.notFound`, and **`409 client.purgeHeld`** when one of its events is under a purge
 *    hold (launch review S5): evidence the operator chose to keep wins over an erasure, and the operator lifts
 *    the hold first if that is what they mean.
 * 2. **One `client.erased` line**, write-ahead, with the number of events and never which ones.
 * 2b. **Its hosts' feedback is withdrawn** (spec 43): one never published is deleted, a published one leaves a trace with
 *    no text, no author and no signature, and the operator is told of it.
 * 3. **The audience of the mail is read**, when the operator left "Prévenir l'hôte" ticked: once the client
 *    and its accounts are gone there is nobody to ask. It is sent at the very end, once everything went.
 * 4. **The client is frozen** (`offboard`, due now), so nothing is written into it while it goes, and a
 *    failure half way leaves a client the retention sweep finishes on its next pass instead of a half-deleted
 *    one that looks alive.
 * 5. **Every event is deleted with its media**, the book and the archive (`deleteEventWithFiles`, the
 *    retention sweep's own step), live or not. A media folder that cannot be removed is left to
 *    `sweepOrphanedMedia`, as the sweep leaves it.
 * 6. **The signup request that opened it is erased** (address, name, note), rather than kept 60 days.
 * 7. **The client is finalised** (`finalizeClient`, the sweep's own step, under this operator): the accounts
 *    that were nothing but this client's are deleted, the others only leave it, and the client row goes. The
 *    accounts that had a part in its events without being members of the client (a moderator invited to one)
 *    are judged by the same rule: they go when they hold nothing else and belong to no other client.
 *
 * `500 client.eraseIncomplete` when the end could not be reached (a hold set in between, a member added in
 * between): what was deleted stays deleted, the client stays frozen and due, and asking again, or the next
 * sweep, finishes it. No mail is sent then.
 */
export const makeEraseClient =
  ({
    clients,
    events,
    media,
    memberships,
    bookFiles,
    exportFiles,
    signups,
    finalizeClient,
    audit,
    clock,
    notice,
    eraseWallRemote,
    feedbackErasure,
  }: EraseClientDeps): EraseClient =>
  async ({ clientId, actor, notifyHost, hostReason }) => {
    const told = parseHostNotice({ notifyHost, hostReason })
    if (!told.ok) return told

    const client = await clients.findById(clientId)
    if (client === null) return err(DomainError.notFound('client.notFound'))

    const held = await events.listByClient(clientId)
    if (held.some((event) => event.isPurgeHeld())) {
      return err(DomainError.conflict('client.purgeHeld'))
    }

    const at = clock.now()
    const entry = AuditEntry.create({
      at,
      actor,
      action: 'client.erased',
      subject: { type: 'client', id: client.id },
      clientId: client.id,
      details: { events: held.length },
    })
    if (!entry.ok) return entry
    await audit.record(entry.value)

    const send = told.value.tell
      ? await notice?.({ kind: 'clientErased', clientId: client.id, reason: told.value.reason, at })
      : undefined

    await clients.save(client.offboard(at, at))
    await feedbackErasure?.forClient(client.id)

    const takingPart = new Set<UserId>()
    for (const event of held) {
      for (const membership of await memberships.listForEvent(event.id)) {
        takingPart.add(membership.userId)
      }
      const outcome = await deleteEventWithFiles(
        { events, media, bookFiles, exportFiles },
        event.id,
      )
      if (outcome === 'held') return err(DomainError.unexpected('client.eraseIncomplete'))
      // Only once the event is gone: a hold that landed in between keeps the event as it was.
      if (event.status === 'live') await eraseWallRemote?.(event.id)
    }

    await signups.eraseForClient(client.id)

    try {
      await finalizeClient(client.id, actor, [...takingPart])
    } catch {
      return err(DomainError.unexpected('client.eraseIncomplete'))
    }

    send?.()
    return ok(undefined)
  }
