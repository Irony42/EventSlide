import type { ClientId, EventId } from '../../domain/shared/ids'

/** Whose event a wall belongs to, in what the operator may read: never the event's own name or slug (D-06). */
export interface WallOwner {
  /** `null` for an event that answers to no client. */
  readonly client: { readonly id: ClientId; readonly name: string } | null
  readonly startsAt: Date | null
}

/**
 * Names the client behind each event that has a wall open, for the operator's server monitor.
 * An event that is no longer there (erased while its wall was still connected) has no entry.
 */
export interface WallOwnersReader {
  ownersOf(eventIds: readonly EventId[]): Promise<ReadonlyMap<EventId, WallOwner>>
}
