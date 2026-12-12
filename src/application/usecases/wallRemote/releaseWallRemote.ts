import type { EventId, PhotoId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'

/**
 * What ends the remote control's hold on a wall, with no actor (spec 40, ADR 0023). Two cases, two
 * functions, built once and handed to the use cases that cause them:
 *
 * - `clearFeatured`: a photograph **left `published`** (hidden, rejected, deleted, erased with its
 *   guest). If it was the featured one, the featuring ends and the signal says so, before the wall's
 *   next read; republished later it does **not** come back. Awaited before the photograph moves, like
 *   the invalidation hooks of the reel, the book and the archive.
 * - `eraseWallRemote`: the event **left `live`** (closed, archived, a schedule or a client's window
 *   ending it). The row is erased, so a reopened event starts with no pause, no featuring and the QR
 *   card shown. A closed wall ignores the field anyway; this keeps a reopening honest.
 *
 * The foreign key (`ON DELETE SET NULL`) and the wall's own check on every read are the nets under the
 * first: a path that forgets it leaves a wall that stops featuring at its next read, never one that
 * shows a photograph that is gone.
 */

export interface ReleaseWallRemoteDeps {
  readonly wallRemote: WallRemoteRepository
  readonly bus: EventBus
  readonly clock: Clock
}

export type ClearFeatured = (eventId: EventId, photoIds: readonly PhotoId[]) => Promise<void>
export type EraseWallRemote = (eventId: EventId) => Promise<void>

export const makeClearFeatured =
  ({ wallRemote, bus, clock }: ReleaseWallRemoteDeps): ClearFeatured =>
  async (eventId, photoIds) => {
    if (await wallRemote.clearFeatured(eventId, photoIds, clock.now())) {
      bus.publish({ type: 'wall.remoteChanged', eventId })
    }
  }

export const makeEraseWallRemote =
  ({ wallRemote, bus }: Pick<ReleaseWallRemoteDeps, 'wallRemote' | 'bus'>): EraseWallRemote =>
  async (eventId) => {
    const before = await wallRemote.find(eventId)
    await wallRemote.clear(eventId)
    // Only when there was something to lift: a wall that was running is not told to read again.
    if (
      before.pausedAtMs !== null ||
      before.featured !== null ||
      before.qrHiddenUntilMs !== null ||
      before.moment !== null
    ) {
      bus.publish({ type: 'wall.remoteChanged', eventId })
    }
  }
