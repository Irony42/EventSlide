import type { Event } from '../../../domain/events/event'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, PhotoId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import {
  featureFor,
  hideQrFor,
  endMoment,
  launchMoment,
  pause,
  resume,
  showQr,
  unfeature,
  type WallRemoteState,
} from '../../../domain/slideshow/wallRemote'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { WallScreens } from '../../ports/wallScreens'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'
import { isOnWall, openWallRemote, readingOf, type WallRemoteReading } from './wallRemoteAccess'

/**
 * The orders of the wall remote control (spec 40): pause and resume every wall, put one photograph
 * on every wall for a while or take it off, hide the QR card for ten minutes or show it again, and
 * launch the ambiance's moment (or cut it short).
 *
 * Every rule is the domain's (`wallRemote.ts`): this authorizes, reads the clock once, asks the
 * photograph the one question only it can answer (is it on the wall now?), persists and announces.
 * **Each order is idempotent**: pausing a wall that is paused leaves the start of the first pause and
 * publishes nothing; a signal makes every projector read again, so it is sent **only when the state
 * changed**. The answer is the state as the host's remote is shown it.
 *
 * Read-modify-write on one row, with no compare-and-set, on the assumption `applyEventSchedules`
 * documents: a synchronous single-process adapter, so nothing interleaves between the read and the write.
 */

export interface WallRemoteDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  readonly memberships: MembershipRepository
  readonly wallRemote: WallRemoteRepository
  readonly screens: WallScreens
  readonly bus: EventBus
  readonly clock: Clock
}

export interface WallRemoteActor {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface FeaturePhotoInput extends WallRemoteActor {
  readonly photoId: PhotoId
  /** One of 15, 30, 60 or 600 (the domain checks). */
  readonly seconds: number
}

export type WallRemoteCommand = (
  input: WallRemoteActor,
) => Promise<Result<WallRemoteReading, DomainError>>

export type FeaturePhoto = (
  input: FeaturePhotoInput,
) => Promise<Result<WallRemoteReading, DomainError>>

/** Whether two states are the same one: the signal is for a change. */
const sameState = (a: WallRemoteState, b: WallRemoteState): boolean =>
  a.pausedAtMs === b.pausedAtMs &&
  a.qrHiddenUntilMs === b.qrHiddenUntilMs &&
  a.featured?.photoId === b.featured?.photoId &&
  a.featured?.untilMs === b.featured?.untilMs &&
  a.moment?.kind === b.moment?.kind &&
  a.moment?.startedAtMs === b.moment?.startedAtMs

export const makeWallRemoteCommands = ({
  events,
  photos,
  memberships,
  wallRemote,
  screens,
  bus,
  clock,
}: WallRemoteDeps) => {
  /** Authorize, then apply `next` to the state at one reading of the clock, then persist and announce. */
  const run = async (
    { eventId, actorId }: WallRemoteActor,
    next: (
      state: WallRemoteState,
      now: Date,
      event: Event,
    ) => Promise<Result<WallRemoteState, DomainError>>,
  ): Promise<Result<WallRemoteReading, DomainError>> => {
    const opened = await openWallRemote({ events, memberships }, eventId, actorId)
    if (!opened.ok) return opened

    const now = clock.now()
    const before = await wallRemote.find(eventId)
    const after = await next(before, now, opened.value)
    if (!after.ok) return after

    if (!sameState(before, after.value)) {
      await wallRemote.save(eventId, after.value, now)
      bus.publish({ type: 'wall.remoteChanged', eventId })
    }
    return ok(await readingOf(photos, opened.value, after.value, now, screens))
  }

  const total =
    (change: (state: WallRemoteState, nowMs: number) => WallRemoteState): WallRemoteCommand =>
    (input) =>
      run(input, async (state, now) => ok(change(state, now.getTime())))

  const featurePhoto: FeaturePhoto = (input) =>
    run(input, async (state, now, event) => {
      // A duration the domain refuses is answered before the photograph is looked at.
      const featured = featureFor(state, input.photoId, input.seconds, now.getTime())
      if (!featured.ok) return featured
      // Any photograph that is not on the wall now gets the same answer, an id of another event
      // included: a moderator learns nothing about a photograph they cannot see.
      if (!(await isOnWall(photos, event, input.photoId, now))) {
        return err(DomainError.conflict('wallRemote.notOnWall'))
      }
      return featured
    })

  /** The host's moment: refused when moments are off or the ambiance has none; idempotent while it plays. */
  const launchHostMoment: WallRemoteCommand = (input) =>
    run(input, async (state, now, event) =>
      launchMoment(
        state,
        event.settings.theme.ambiance,
        event.settings.wall.momentEnabled,
        now.getTime(),
      ),
    )

  return {
    launchHostMoment,
    endHostMoment: total((state) => endMoment(state)),
    pauseWall: total(pause),
    resumeWall: total((state) => resume(state)),
    featurePhoto,
    unfeaturePhoto: total((state) => unfeature(state)),
    hideQr: total(hideQrFor),
    showQr: total((state) => showQr(state)),
  }
}

export type WallRemoteCommands = ReturnType<typeof makeWallRemoteCommands>
