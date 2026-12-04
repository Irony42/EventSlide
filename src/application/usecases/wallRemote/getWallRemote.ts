import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { WallScreens } from '../../ports/wallScreens'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'
import { openWallRemote, readingOf, type WallRemoteReading } from './wallRemoteAccess'

/**
 * `GET /events/:slug/wall-remote` (spec 40): the state the remote control page shows, at the server's
 * clock. A moderator's read, and only while the event is `live`.
 */

export interface GetWallRemoteInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface GetWallRemoteDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  readonly memberships: MembershipRepository
  readonly wallRemote: WallRemoteRepository
  readonly screens: WallScreens
  readonly clock: Clock
}

export type GetWallRemote = (
  input: GetWallRemoteInput,
) => Promise<Result<WallRemoteReading, DomainError>>

export const makeGetWallRemote =
  ({ events, photos, memberships, wallRemote, screens, clock }: GetWallRemoteDeps): GetWallRemote =>
  async ({ eventId, actorId }) => {
    const opened = await openWallRemote({ events, memberships }, eventId, actorId)
    if (!opened.ok) return opened

    const state = await wallRemote.find(eventId)
    return ok(await readingOf(photos, opened.value, state, clock.now(), screens))
  }
