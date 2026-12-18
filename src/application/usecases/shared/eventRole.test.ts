import { beforeEach, describe, expect, it } from 'vitest'
import { EVENT_CAPABILITIES } from '../../../domain/events/eventRole'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { anEvent } from '../../testing/builders'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { requireEditable, requireEventRole, type EventCapability } from './eventRole'

/**
 * The preludes of twenty-one use cases, tested once. Each use case keeps one test of its own
 * for the requirement it asks, which is what proves it asks the right one; what each answer IS
 * is here.
 */

const EVENT = asEventId('event-1')
const OTHER_EVENT = asEventId('event-2')
const OWNER = asUserId('user-owner')
const MODERATOR = asUserId('user-moderator')
const COHOST = asUserId('user-cohost')
const STRANGER = asUserId('user-stranger')

const REQUIREMENTS: readonly EventCapability[] = [...EVENT_CAPABILITIES]

describe('requireEventRole', () => {
  let memberships: FakeMembershipRepository

  beforeEach(() => {
    memberships = new FakeMembershipRepository()
    memberships.seed(
      { eventId: EVENT, userId: OWNER, role: 'owner', grantedAt: new Date(0) },
      { eventId: EVENT, userId: MODERATOR, role: 'moderator', grantedAt: new Date(0) },
      { eventId: EVENT, userId: COHOST, role: 'cohost', grantedAt: new Date(0) },
      { eventId: OTHER_EVENT, userId: STRANGER, role: 'owner', grantedAt: new Date(0) },
    )
  })

  const ask = (actor: typeof OWNER, requirement: EventCapability) =>
    requireEventRole(memberships, EVENT, actor, requirement)

  it.each(REQUIREMENTS)(
    'answers an owner of another event as an event that does not exist (%s)',
    async (requirement) => {
      // The scoped read: owning the gala makes nobody a host of this wedding.
      const result = await ask(STRANGER, requirement)

      expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
        'notFound',
        'event.notFound',
      ])
    },
  )

  it('answers an account with no membership anywhere in the same words', async () => {
    const result = await ask(asUserId('user-nobody'), 'manageEvent')

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it.each(REQUIREMENTS)(
    'lets the owner through and says which role they hold (%s)',
    async (requirement) => {
      const result = await ask(OWNER, requirement)

      expect(result.ok && result.value).toBe('owner')
    },
  )

  it('lets a moderator moderate', async () => {
    const result = await ask(MODERATOR, 'moderate')

    expect(result.ok && result.value).toBe('moderator')
  })

  it.each([
    'manageEvent',
    'deleteEvent',
    'inviteModerators',
    'rotateJoinCode',
    'duplicateEvent',
  ] as const)(
    'tells a moderator that %s is the host’s, which they may know as a member',
    async (requirement) => {
      const result = await ask(MODERATOR, requirement)

      expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
        'forbidden',
        'auth.forbidden',
      ])
    },
  )

  it.each([
    ['manageEvent', 'cohost'],
    ['inviteModerators', 'cohost'],
    ['deleteEvent', 'owner'],
    ['duplicateEvent', 'owner'],
    ['setRetention', 'owner'],
    ['archiveEvent', 'owner'],
    ['rotateJoinCode', 'owner'],
    ['manageCohosts', 'owner'],
  ] as const)(
    'names the lowest role holding %s in the refusal: %s',
    async (capability, required) => {
      const result = await ask(MODERATOR, capability)

      expect(!result.ok && result.error.details).toEqual({ required })
    },
  )

  it('lets a co-host manage the event and refuses what is the owner’s', async () => {
    const manage = await ask(COHOST, 'manageEvent')
    const del = await ask(COHOST, 'deleteEvent')

    expect(manage.ok && manage.value).toBe('cohost')
    expect(!del.ok && [del.error.kind, del.error.details]).toEqual([
      'forbidden',
      { required: 'owner' },
    ])
  })

  it('answers a role that cannot moderate as an event that does not exist, the moderation exception', async () => {
    // No such role exists today (all three moderate); pin the shape through a stranger instead.
    const result = await ask(STRANGER, 'moderate')

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })
})

describe('requireEditable', () => {
  it.each(['draft', 'live', 'closed'] as const)('lets a %s event be edited', (status) => {
    const result = requireEditable(anEvent({ status }))

    expect(result.ok).toBe(true)
  })

  it('refuses an archived event, naming its status', () => {
    const result = requireEditable(anEvent({ status: 'archived' }))

    expect(!result.ok && [result.error.kind, result.error.code, result.error.details]).toEqual([
      'conflict',
      'event.immutable',
      { status: 'archived' },
    ])
  })
})
