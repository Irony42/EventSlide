import type { EventId, GuestbookEntryId, PhotoId } from '../../domain/shared/ids'

/** What a removal path knows it has taken out of the evening (spec 47, 4.5). */
export interface RemovedContent {
  readonly photoIds?: readonly PhotoId[]
  readonly messageIds?: readonly GuestbookEntryId[]
}

/**
 * Takes what left the evening out of the host's book draft (spec 47, 4.5): `repairDraft` behind a
 * port, so the removal paths never learn how a draft is stored.
 *
 * It **never throws**: the removal the caller was asked for must not fail because a draft could not
 * be tidied. The net is the fail-closed read (spec 47, section 7): a removed id is never shown or
 * rendered, repaired or not.
 */
export interface BookDraftRepairer {
  repair(eventId: EventId, removed?: RemovedContent): Promise<void>
}
