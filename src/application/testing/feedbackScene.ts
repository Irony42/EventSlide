import type { HostFeedback } from '../../domain/feedback/hostFeedback'
import type { FeedbackCandidate } from '../ports/hostFeedbackRepository'
import { asClientId, asEventId, asUserId } from '../../domain/shared/ids'
import { FakeClock } from './fakeClock'
import { FakeHostFeedbackRepository } from './fakeHostFeedbackRepository'
import { SequentialIdGenerator } from './sequentialIdGenerator'

/**
 * The hosts' feedback world of the use case tests (spec 43): it is Friday 4 December 2026 at noon, and `HOST` owns a client
 * whose wedding closed two days ago with twelve photographs of its guests.
 */

export const HOST = asUserId('user-host')
export const OTHER_HOST = asUserId('user-other')
export const CLIENT = asClientId('client-1')
export const WEDDING = asEventId('evt-wedding')
export const NOW = new Date('2026-12-04T12:00:00.000Z')
export const DAY = 86_400_000

export const aCandidate = (over: Partial<FeedbackCandidate> = {}): FeedbackCandidate => ({
  userId: HOST,
  clientId: CLIENT,
  eventId: WEDDING,
  eventSlug: 'camille-et-sacha',
  eventName: 'Camille et Sacha',
  startsAt: new Date('2026-12-01T17:00:00.000Z'),
  timeZone: 'Europe/Paris',
  status: 'closed',
  openedAt: new Date('2026-11-30T10:00:00.000Z'),
  closedAt: new Date(NOW.getTime() - 2 * DAY),
  guestPhotoCount: 12,
  lastPhotoAt: new Date(NOW.getTime() - 2 * DAY - 3_600_000),
  ...over,
})

export const aStoredFeedback = (over: Partial<HostFeedback> = {}): HostFeedback => ({
  id: 'host-feedback-1',
  userId: HOST,
  clientId: CLIENT,
  eventId: WEDDING,
  eventPhotoCount: 12,
  rating: 5,
  text: 'Une belle soirée',
  locale: 'fr',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding',
  status: 'new',
  consentVersion: 1,
  consentedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
})

export const feedbackScene = (candidates: readonly FeedbackCandidate[] = [aCandidate()]) => {
  const feedback = new FakeHostFeedbackRepository()
  for (const candidate of candidates) feedback.addCandidate(candidate)
  return { feedback, clock: new FakeClock(NOW), ids: new SequentialIdGenerator() }
}

/** A notice that records what it was told. */
export const recordingNotice = () => {
  const received: HostFeedback[] = []
  const withdrawn: string[] = []
  return {
    received,
    withdrawn,
    notice: {
      received: async (feedback: HostFeedback) => {
        received.push(feedback)
      },
      withdrawn: async (id: string) => {
        withdrawn.push(id)
      },
    },
  }
}
