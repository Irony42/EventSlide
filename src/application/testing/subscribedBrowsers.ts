import { PushSubscription } from '../../domain/push/pushSubscription'
import { asEventId, asUserId } from '../../domain/shared/ids'
import { FakePushSubscriptionRepository } from './fakePushSubscriptionRepository'

/**
 * For the rules that end an account's notifications: two browsers of `user-1`, in two events, and
 * one of `user-2`.
 */
export const subscribedBrowsers = async () => {
  const repo = new FakePushSubscriptionRepository()
  for (const [id, userId, eventId] of [
    ['s-1', 'user-1', 'evt-1'],
    ['s-2', 'user-1', 'evt-2'],
    ['s-3', 'user-2', 'evt-1'],
  ] as const) {
    await repo.upsert(
      PushSubscription.create({
        id,
        userId: asUserId(userId),
        eventId: asEventId(eventId),
        endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
        p256dh: 'key',
        auth: 'auth',
        createdAt: new Date('2026-11-23T10:00:00.000Z'),
      }),
      10,
    )
  }
  const remaining = async (): Promise<readonly string[]> =>
    [
      ...(await repo.listByEvent(asEventId('evt-1'))),
      ...(await repo.listByEvent(asEventId('evt-2'))),
    ].map((row) => row.id)
  return { repo, remaining }
}
