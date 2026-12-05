import type { AuditActorInput } from '../../../domain/audit/auditActor'
import { AuditEntry } from '../../../domain/audit/auditEntry'
import type { ClientId, UserId } from '../../../domain/shared/ids'
import type { AccountHoldings } from '../../ports/accountHoldings'
import type { AuditRecorder } from '../../ports/auditLog'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { UserRepository } from '../../ports/userRepository'
import type { FeedbackErasure } from '../feedback/feedbackErasure'

/** At most this many clients per sweep: the sweep deletes accounts, and a backlog should not hold the box. */
export const FINALIZE_BATCH = 20

/** The one actor of the sweep: a constant a programmer chose, never text from a request. */
const SWEEPER = { kind: 'system', label: 'retention-sweeper' } as const

export interface FinalizeOffboardedClientsReport {
  readonly finalized: readonly ClientId[]
  /** Accounts deleted along with them, across all of them. */
  readonly accountsDeleted: number
  /** Clients that could not be finished this time; the next sweep tries again. */
  readonly failed: readonly ClientId[]
  /** Why, one entry per failed client, for the sweep to log: an id alone does not say what is stuck. */
  readonly reasons: readonly { readonly clientId: ClientId; readonly reason: string }[]
}

export interface FinalizeOffboardedClientsDeps {
  readonly clients: ClientRepository
  readonly users: UserRepository
  readonly holdings: AccountHoldings
  readonly audit: AuditRecorder
  readonly clock: Clock
  /** Who the lines say did it. The sweeper, unless a test says otherwise. */
  readonly actor?: AuditActorInput
  /** Applies the withdrawal rule to the feedback of each account deleted (spec 43), before it goes. */
  readonly feedbackErasure?: Pick<FeedbackErasure, 'forUser'> | undefined
}

export type FinalizeOffboardedClients = () => Promise<FinalizeOffboardedClientsReport>

/**
 * Finishes **one** client, whose events are already gone: the accounts that were nothing but this client's
 * are deleted, the others are only removed from it, and the client row goes. Resolves with the number of
 * accounts deleted; **throws** (with a sentence fit for a log) when the client is not empty by then, so the
 * caller says what to do: the sweep tries again next time, `eraseClient` answers the operator.
 *
 * `alsoConsider` names accounts that are not members of the client but had a part in its events (a moderator
 * invited to one of them), for the operator's erasure: they are judged by the same rule, and go only if they
 * hold nothing else and belong to no other client.
 *
 * Shared by the sweep and the operator's immediate erasure, and kept in this file on purpose:
 * `scripts/userDeletionScope.test.ts` names it as one of the two places that may delete an account.
 */
export type FinalizeClient = (
  clientId: ClientId,
  actor: AuditActorInput,
  alsoConsider?: readonly UserId[],
) => Promise<number>

/** A client that could not be finished, with the accounts already deleted on the way, so a report still counts them. */
export class ClientNotFinalized extends Error {
  constructor(
    message: string,
    readonly accountsDeleted: number,
  ) {
    super(message)
    this.name = 'ClientNotFinalized'
  }
}

export const makeFinalizeClient = ({
  clients,
  users,
  holdings,
  audit,
  clock,
  feedbackErasure,
}: Omit<FinalizeOffboardedClientsDeps, 'actor'>): FinalizeClient => {
  const goesWithTheClient = async (clientId: ClientId, userId: UserId): Promise<boolean> => {
    const user = await users.findById(userId)
    if (user === null || user.siteRole === 'operator') return false
    const elsewhere = (await clients.membershipsForUser(userId)).some(
      (membership) => membership.clientId !== clientId,
    )
    if (elsewhere) return false
    const held = await holdings.countFor(userId)
    return (
      held.events === 0 && held.media === 0 && held.reviews === 0 && held.eventMemberships === 0
    )
  }

  return async (clientId, actor, alsoConsider = []) => {
    let accountsDeleted = 0
    try {
      await finish(clientId, actor, alsoConsider, () => {
        accountsDeleted += 1
      })
    } catch (error) {
      throw new ClientNotFinalized(
        error instanceof Error ? error.message : String(error),
        accountsDeleted,
      )
    }
    return accountsDeleted
  }

  async function finish(
    clientId: ClientId,
    actor: AuditActorInput,
    alsoConsider: readonly UserId[],
    deleted: () => void,
  ): Promise<void> {
    const candidates = [...new Set([...(await clients.memberIds(clientId)), ...alsoConsider])]
    for (const userId of candidates) {
      if (!(await goesWithTheClient(clientId, userId))) continue
      const line = AuditEntry.create({
        at: clock.now(),
        actor,
        action: 'account.deleted',
        subject: { type: 'account', id: userId },
        clientId,
        details: {},
      })
      if (!line.ok) throw new Error(line.error.code)
      await audit.record(line.value)
      await feedbackErasure?.forUser(userId)
      await users.delete(userId)
      deleted()
    }
    for (const userId of await clients.memberIds(clientId)) {
      await clients.revokeMember(clientId, userId)
    }

    // Asked before the closing line is written, so that line is never a statement about a client
    // that was not finished: something that arrived since the listing (an event, a member) is the
    // next sweep's to look at.
    if ((await clients.countEvents(clientId)) > 0 || (await clients.countMembers(clientId)) > 0) {
      throw new Error('the client is not empty')
    }

    const done = AuditEntry.create({
      at: clock.now(),
      actor,
      action: 'client.finalized',
      subject: { type: 'client', id: clientId },
      clientId,
      details: {},
    })
    if (!done.ok) throw new Error(done.error.code)
    await audit.record(done.value)

    if (!(await clients.deleteIfEmpty(clientId))) {
      throw new Error('the client was not empty when it was deleted')
    }
  }
}

/**
 * The end of an offboarding (G2-14 part 3): run by the retention sweep after it purged the events
 * that were due, for each client whose purge date has passed and that holds no event any more.
 *
 * Of its members, **the accounts that were nothing but this client's are deleted** and the others
 * are kept, because deleting an account is the one thing here that cannot be taken back. An account
 * is kept when it is an operator, belongs to another client, owns an event, wrote media or has a part
 * in some event (anything still hanging from it is somebody else's). Whatever is kept is only
 * removed from this client. Then the client row goes, which takes its invitations and memberships
 * with it by cascade.
 *
 * One `account.deleted` line per account and one `client.finalized` for the client, by the `system`
 * actor labelled `retention-sweeper`, each recorded **before** the row it describes is deleted.
 * The lines carry the client's id, which is by then a pseudonym: nothing answers to it any more.
 *
 * Not a `Result`, like the purge: a client that fails is reported and tried again, and does not stop
 * the next one. `scripts/userDeletionScope.test.ts` names this file as one of the two that may
 * delete an account.
 */
export const makeFinalizeOffboardedClients =
  ({
    clients,
    users,
    holdings,
    audit,
    clock,
    actor = SWEEPER,
    feedbackErasure,
  }: FinalizeOffboardedClientsDeps): FinalizeOffboardedClients =>
  async () => {
    const finalizeClient = makeFinalizeClient({
      clients,
      users,
      holdings,
      audit,
      clock,
      feedbackErasure,
    })
    const due = await clients.listDueForFinalization(clock.now(), FINALIZE_BATCH)

    const finalized: ClientId[] = []
    const failed: ClientId[] = []
    const reasons: { clientId: ClientId; reason: string }[] = []
    let accountsDeleted = 0

    for (const clientId of due) {
      try {
        accountsDeleted += await finalizeClient(clientId, actor)
        finalized.push(clientId)
      } catch (error) {
        // `finalizeClient` throws nothing else. The accounts deleted before the failure are gone
        // all the same, and the report says so.
        const failure = error as ClientNotFinalized
        accountsDeleted += failure.accountsDeleted
        failed.push(clientId)
        reasons.push({ clientId, reason: failure.message })
      }
    }

    return { finalized, accountsDeleted, failed, reasons }
  }
