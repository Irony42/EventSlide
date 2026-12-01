import {
  isTestSessionOpen,
  testState,
  type TestState,
} from '../../../domain/preparation/testSession'
import type { EventId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'

/**
 * Where the rehearsal stands, for the page that follows it live (spec 38, section 3.5): the closed
 * list's reader (c). It reads the rehearsal's own photograph through the one door that sees it, and
 * says nothing of it but its status.
 */
export interface TestBlock {
  readonly state: TestState
  /** When the session ends, or `null` when there is none (or it already ended). */
  readonly expiresAt: Date | null
}

export interface GetTestStateDeps {
  readonly preparation: Pick<PreparationRepository, 'findTestSession' | 'find'>
  readonly photos: Pick<PhotoRepository, 'findById'>
  readonly clock: Clock
}

export const readTestState = async (
  { preparation, photos, clock }: GetTestStateDeps,
  eventId: EventId,
): Promise<TestBlock> => {
  const now = clock.now()
  const session = await preparation.findTestSession(eventId)
  if (!isTestSessionOpen(session, now) || session === null) {
    return { state: 'none', expiresAt: null }
  }

  const photo =
    session.photoId === null
      ? null
      : await photos.findById(eventId, session.photoId, { includeTest: true })
  const record = await preparation.find(eventId)
  return {
    state: testState({
      session,
      now,
      photo: photo === null ? null : { status: photo.status, createdAt: photo.createdAt },
      wallServedAt: record.testWallServedAt,
    }),
    expiresAt: session.expiresAt,
  }
}
