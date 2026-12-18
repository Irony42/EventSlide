import { beforeEach, describe, expect, it } from 'vitest'
import { PushSubscription } from '../../../domain/push/pushSubscription'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, anEvent, atPlus } from '../../testing/builders'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePushSubscriptionRepository } from '../../testing/fakePushSubscriptionRepository'
import { makeChangeMemberRole, type ChangeMemberRole } from './changeMemberRole'

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const OWNER = asUserId('user-host')
const COHOST = asUserId('user-cohost')
const MODERATOR = asUserId('user-mod')
const STRANGER = asUserId('user-stranger')

describe('changeMemberRole', () => {
  let events: FakeEventRepository
  let memberships: FakeMembershipRepository
  let pushSubscriptions: FakePushSubscriptionRepository
  let audit: FakeAuditLog
  let change: ChangeMemberRole

  beforeEach(() => {
    events = new FakeEventRepository().seed(
      anEvent({ id: WEDDING, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
      anEvent({ id: GALA, slug: 'gala-acme', joinCode: 'B4N9PT' }),
    )
    memberships = new FakeMembershipRepository()
    pushSubscriptions = new FakePushSubscriptionRepository()
    audit = new FakeAuditLog().withAccounts(OWNER, COHOST, MODERATOR)
    change = makeChangeMemberRole({
      events,
      memberships,
      pushSubscriptions,
      audit,
      clock: new FakeClock(atPlus(5_000)),
    })
    memberships.seed(
      { eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT },
      { eventId: WEDDING, userId: COHOST, role: 'cohost', grantedAt: AT },
      { eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT },
      { eventId: GALA, userId: STRANGER, role: 'owner', grantedAt: AT },
    )
  })

  it('makes a moderator a co-host', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: MODERATOR,
      role: 'cohost',
    })

    expect(result.ok && result.value.role).toBe('cohost')
    expect(await memberships.roleFor(WEDDING, MODERATOR)).toBe('cohost')
  })

  it('makes a co-host a moderator again', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: COHOST,
      role: 'moderator',
    })

    expect(result.ok).toBe(true)
    expect(await memberships.roleFor(WEDDING, COHOST)).toBe('moderator')
  })

  it('only an owner changes a role: a co-host cannot promote a moderator nor themself', async () => {
    const promoteOther = await change({
      eventId: WEDDING,
      actorId: COHOST,
      userId: MODERATOR,
      role: 'cohost',
    })
    const demoteOther = await change({
      eventId: WEDDING,
      actorId: MODERATOR,
      userId: COHOST,
      role: 'moderator',
    })

    expect(!promoteOther.ok && [promoteOther.error.code, promoteOther.error.details]).toEqual([
      'auth.forbidden',
      { required: 'owner' },
    ])
    expect(!demoteOther.ok && demoteOther.error.code).toBe('auth.forbidden')
    expect(await memberships.roleFor(WEDDING, MODERATOR)).toBe('moderator')
    expect(await memberships.roleFor(WEDDING, COHOST)).toBe('cohost')
  })

  it('never makes anybody an owner, whatever the caller asks', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: MODERATOR,
      role: 'owner' as never,
    })

    expect(!result.ok && result.error.code).toBe('membership.notChangeable')
    expect(await memberships.roleFor(WEDDING, MODERATOR)).toBe('moderator')
  })

  it('writes nothing when its audit line cannot be written', async () => {
    const broken = makeChangeMemberRole({
      events,
      memberships,
      pushSubscriptions,
      audit,
      clock: { now: () => new Date(Number.NaN) },
    })

    const result = await broken({
      eventId: WEDDING,
      actorId: OWNER,
      userId: MODERATOR,
      role: 'cohost',
    })

    expect(result.ok).toBe(false)
    expect(await memberships.roleFor(WEDDING, MODERATOR)).toBe('moderator')
  })

  it('an owner is never re-roled', async () => {
    memberships.seed({
      eventId: WEDDING,
      userId: asUserId('user-owner-2'),
      role: 'owner',
      grantedAt: AT,
    })

    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: asUserId('user-owner-2'),
      role: 'moderator',
    })

    expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
      'conflict',
      'membership.notChangeable',
    ])
    expect(await memberships.roleFor(WEDDING, asUserId('user-owner-2'))).toBe('owner')
  })

  it('nobody re-roles themself', async () => {
    const owner = await change({ eventId: WEDDING, actorId: OWNER, userId: OWNER, role: 'cohost' })
    const cohost = await change({
      eventId: WEDDING,
      actorId: COHOST,
      userId: COHOST,
      role: 'cohost',
    })

    expect(!owner.ok && owner.error.code).toBe('membership.notChangeable')
    expect(!cohost.ok && cohost.error.code).toBe('auth.forbidden')
    expect(await memberships.roleFor(WEDDING, OWNER)).toBe('owner')
  })

  it('is a no-op, writing nothing, when the member already holds the role', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: COHOST,
      role: 'cohost',
    })

    expect(result.ok).toBe(true)
    expect(audit.all()).toEqual([])
  })

  it('a demoted co-host stops receiving push', async () => {
    await pushSubscriptions.upsert(
      PushSubscription.create({
        id: 's-1',
        userId: COHOST,
        eventId: WEDDING,
        endpoint: 'https://fcm.googleapis.com/s-1',
        p256dh: 'B' + 'A'.repeat(86),
        auth: 'A'.repeat(22),
        createdAt: AT,
      }),
      10,
    )

    await change({ eventId: WEDDING, actorId: OWNER, userId: COHOST, role: 'moderator' })

    expect(await pushSubscriptions.listByEvent(WEDDING)).toHaveLength(0)
  })

  it('keeps the push of a member who is promoted', async () => {
    await pushSubscriptions.upsert(
      PushSubscription.create({
        id: 's-2',
        userId: MODERATOR,
        eventId: WEDDING,
        endpoint: 'https://fcm.googleapis.com/s-2',
        p256dh: 'B' + 'A'.repeat(86),
        auth: 'A'.repeat(22),
        createdAt: AT,
      }),
      10,
    )

    await change({ eventId: WEDDING, actorId: OWNER, userId: MODERATOR, role: 'cohost' })

    expect(await pushSubscriptions.listByEvent(WEDDING)).toHaveLength(1)
  })

  it('writes event.memberRoleChanged with both roles and no name', async () => {
    await change({ eventId: WEDDING, actorId: OWNER, userId: MODERATOR, role: 'cohost' })

    expect(audit.all().map((row) => [row.action, row.details, row.subject.type])).toEqual([
      ['event.memberRoleChanged', { from: 'moderator', to: 'cohost' }, 'event'],
    ])
  })

  it('answers notFound for a user who holds no membership on this event', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: STRANGER,
      role: 'cohost',
    })

    expect(!result.ok && result.error.code).toBe('membership.notFound')
  })

  it('answers event.notFound to the owner of another event', async () => {
    const result = await change({
      eventId: WEDDING,
      actorId: STRANGER,
      userId: MODERATOR,
      role: 'cohost',
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('refuses on a frozen client, like every host write', async () => {
    events.seed(
      anEvent({
        id: WEDDING,
        slug: 'camille-et-sacha',
        joinCode: 'H7K2QM',
        clientSuspendedAt: AT,
      }),
    )

    const result = await change({
      eventId: WEDDING,
      actorId: OWNER,
      userId: MODERATOR,
      role: 'cohost',
    })

    expect(!result.ok && result.error.code).toBe('client.suspended')
  })
})
