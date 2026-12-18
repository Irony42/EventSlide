import { describe, expect, it } from 'vitest'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, anEvent, atPlus, aUser } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import { aGuestInvite } from '../../testing/builders'
import { FakeGuestHouseholdRepository } from '../../testing/fakeGuestHouseholdRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeGuestRsvpRepository } from '../../testing/fakeGuestRsvpRepository'
import { makeRetractPreparation } from './retractPreparation'
import { makeAcknowledgePreparation } from './acknowledgePreparation'
import { makeGetPreparation } from './getPreparation'
import { makeMarkWallSeen } from './markWallSeen'
import { makeSetPreparationDismissed } from './setPreparationDismissed'

const WEDDING = asEventId('evt-wedding')
const OWNER = asUserId('user-host')
const MODERATOR = asUserId('user-mod')
const STRANGER = asUserId('user-stranger')

const scene = async (eventOptions: Parameters<typeof anEvent>[0] = {}) => {
  const clock = new FakeClock(AT)
  const events = new FakeEventRepository()
  const users = new FakeUserRepository()
  const memberships = new FakeMembershipRepository({ users })
  const preparation = new FakePreparationRepository().withEvents(WEDDING)
  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'mod@example.test' }),
    aUser({ id: STRANGER, email: 'x@example.test' }),
  )
  memberships.seed({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
  events.seed(
    anEvent({ id: 'evt-wedding', ownerId: 'user-host', status: 'draft', ...eventOptions }),
  )
  const guestInvites = new FakeGuestInviteRepository()
  const rsvps = new FakeGuestRsvpRepository()
  const households = new FakeGuestHouseholdRepository(rsvps)
  const deps = {
    events,
    memberships,
    preparation,
    photos: new FakePhotoRepository(),
    guestInvites,
    households,
    rsvps,
    clock,
  }
  return {
    clock,
    events,
    memberships,
    preparation,
    guestInvites,
    households,
    rsvps,
    get: makeGetPreparation(deps),
    retract: makeRetractPreparation(deps),
    acknowledge: makeAcknowledgePreparation(deps),
    dismiss: makeSetPreparationDismissed(deps),
    markWallSeen: makeMarkWallSeen({ preparation, clock }),
  }
}

describe('getPreparation', () => {
  it('reads an untouched draft as nothing done', async () => {
    const { get } = await scene()
    const result = await get({ eventId: WEDDING, actorId: OWNER })
    expect(result.ok && result.value.doneCount).toBe(0)
    expect(result.ok && result.value.requiredCount).toBe(6)
  })

  it('ticks a line from the date the repository kept', async () => {
    const { get, preparation } = await scene()
    await preparation.acknowledge(WEDDING, 'print', atPlus(5_000))
    const result = await get({ eventId: WEDDING, actorId: OWNER })
    expect(result.ok && result.value.items.find((i) => i.key === 'print')).toMatchObject({
      state: 'done',
      doneAt: atPlus(5_000),
    })
  })

  it('ticks the moderator line once a moderator is a member, pending or not', async () => {
    const { get, memberships } = await scene()
    memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    const result = await get({ eventId: WEDDING, actorId: OWNER })
    expect(result.ok && result.value.items.find((i) => i.key === 'moderator')?.state).toBe('done')
  })

  it('reads the look and the moderation mode from the event', async () => {
    const { get } = await scene({ settings: { moderation: 'auto' } })
    const result = await get({ eventId: WEDDING, actorId: OWNER })
    expect(result.ok && result.value.items.find((i) => i.key === 'moderator')?.state).toBe('hidden')
  })

  it('folds once the start time has passed, at the server clock', async () => {
    const { get, clock } = await scene({ startsAt: atPlus(60_000) })
    const before = await get({ eventId: WEDDING, actorId: OWNER })
    clock.advance(120_000)
    const after = await get({ eventId: WEDDING, actorId: OWNER })
    expect([before.ok && before.value.collapsed, after.ok && after.value.collapsed]).toEqual([
      false,
      true,
    ])
  })

  it('lets a co-host in, since preparing the evening is a host’s work', async () => {
    const { get, memberships } = await scene()
    memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'cohost', grantedAt: AT })

    const result = await get({ eventId: WEDDING, actorId: MODERATOR })

    expect(result.ok).toBe(true)
  })

  it('answers a moderator and a stranger as an event that is not there', async () => {
    const { get, memberships } = await scene()
    memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    for (const actorId of [MODERATOR, STRANGER]) {
      const result = await get({ eventId: WEDDING, actorId })
      expect(!result.ok && result.error.code).toBe('event.notFound')
    }
  })

  it('answers an unknown event as not found', async () => {
    const { get } = await scene()
    const result = await get({ eventId: asEventId('nobody'), actorId: OWNER })
    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('answers an event the operator took down as not found', async () => {
    const { get, events } = await scene()
    await events.setTakenDown(WEDDING, AT)
    const result = await get({ eventId: WEDDING, actorId: OWNER })
    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('still reads for a suspended client', async () => {
    const { get } = await scene({ clientSuspendedAt: AT })
    expect((await get({ eventId: WEDDING, actorId: OWNER })).ok).toBe(true)
  })
})

describe('acknowledgePreparation', () => {
  it.each(['appearance', 'moderation', 'print', 'invitations'] as const)(
    'records the %s fact at the server clock',
    async (key) => {
      const { acknowledge, preparation } = await scene()
      const result = await acknowledge({ eventId: WEDDING, actorId: OWNER, key })
      expect(result.ok).toBe(true)
      const record = await preparation.find(WEDDING)
      expect(
        [
          record.appearanceAckAt,
          record.moderationAckAt,
          record.printOpenedAt,
          record.invitationsDeclinedAt,
        ].filter((date) => date !== null),
      ).toEqual([AT])
    },
  )

  it('keeps the first date when asked again', async () => {
    const { acknowledge, preparation, clock } = await scene()
    await acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })
    clock.advance(60_000)
    await acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })
    expect((await preparation.find(WEDDING)).printOpenedAt).toEqual(AT)
  })

  it.each(['wall', 'moderator', 'test', 'rehearsal', 'schedule', 'rsvps', '', 3, null, undefined])(
    'refuses the key %s: only the four a host may state',
    async (key) => {
      const { acknowledge, preparation } = await scene()
      const result = await acknowledge({ eventId: WEDDING, actorId: OWNER, key })
      expect(!result.ok && result.error.code).toBe('preparation.keyInvalid')
      expect((await preparation.find(WEDDING)).wallSeenAt).toBeNull()
    },
  )

  it('answers a moderator as not found and records nothing', async () => {
    const { acknowledge, preparation, memberships } = await scene()
    memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    const result = await acknowledge({ eventId: WEDDING, actorId: MODERATOR, key: 'print' })
    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect((await preparation.find(WEDDING)).printOpenedAt).toBeNull()
  })

  it('refuses a write of a suspended client', async () => {
    const { acknowledge } = await scene({ clientSuspendedAt: AT })
    const result = await acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })
    expect(!result.ok && result.error.code).toBe('client.suspended')
  })
})

describe('the facts of spec 41', () => {
  const itemOf = async (s: Awaited<ReturnType<typeof scene>>, key: string) => {
    const result = await s.get({ eventId: WEDDING, actorId: OWNER })
    return result.ok ? result.value.items.find((item) => item.key === key) : undefined
  }

  it('ticks the schedule from the start date of the event', async () => {
    expect((await itemOf(await scene({ startsAt: null }), 'schedule'))?.state).toBe('todo')
    expect((await itemOf(await scene({ startsAt: atPlus(86_400_000) }), 'schedule'))?.state).toBe(
      'done',
    )
  })

  it('ticks the schedule from the automatic opening, or from the start typed on the invitation', async () => {
    const opening = await scene({ startsAt: null, scheduledOpenAt: atPlus(86_400_000) })
    expect((await itemOf(opening, 'schedule'))?.state).toBe('done')
    const invited = await scene({ startsAt: null })
    invited.guestInvites.seed(
      aGuestInvite({
        eventId: WEDDING,
        startsAt: atPlus(86_400_000).toISOString(),
        timeZone: 'Europe/Paris',
      }),
    )
    expect((await itemOf(invited, 'schedule'))?.state).toBe('done')
    // A start typed on an invitation counts even while the invitation is off: the host gave it.
    const off = await scene({ startsAt: null })
    off.guestInvites.seed(
      aGuestInvite({
        eventId: WEDDING,
        enabled: false,
        startsAt: atPlus(86_400_000).toISOString(),
        timeZone: 'Europe/Paris',
      }),
    )
    expect((await itemOf(off, 'schedule'))?.state).toBe('done')
    const neither = await scene({ startsAt: null })
    neither.guestInvites.seed(aGuestInvite({ eventId: WEDDING }))
    expect((await itemOf(neither, 'schedule'))?.state).toBe('todo')
  })

  it('ticks the invitations from an invitation that is on, not from one that is off', async () => {
    const off = await scene()
    off.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: false }))
    expect((await itemOf(off, 'invitations'))?.state).toBe('todo')
    const on = await scene()
    on.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: true }))
    expect(await itemOf(on, 'invitations')).toMatchObject({ state: 'done', doneAt: null })
  })

  it('ticks the invitations from the agreement, and the retraction puts the line back to do', async () => {
    const s = await scene()
    await s.acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    expect(await itemOf(s, 'invitations')).toMatchObject({ state: 'done', doneAt: AT })
    const retracted = await s.retract({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    expect(retracted).toEqual({ ok: true, value: { key: 'invitations' } })
    expect((await itemOf(s, 'invitations'))?.state).toBe('todo')
  })

  it('hides the replies until the invitation is on, then ticks them from a household', async () => {
    const s = await scene()
    expect((await itemOf(s, 'rsvps'))?.state).toBe('hidden')
    s.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: true }))
    expect((await itemOf(s, 'rsvps'))?.state).toBe('todo')
    s.households.seed(aHousehold({ eventId: WEDDING }))
    expect((await itemOf(s, 'rsvps'))?.state).toBe('done')
  })

  it('shows the replies and reports the agreement when the invitation is on and "no invitation" was agreed', async () => {
    const s = await scene()
    s.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: true }))
    await s.acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    expect(await itemOf(s, 'invitations')).toMatchObject({
      state: 'done',
      doneAt: null,
      declinedAt: AT,
    })
    expect(await itemOf(s, 'rsvps')).toMatchObject({ state: 'todo', optional: true })
  })

  it('ticks the replies from a reply that came in, with no household', async () => {
    const s = await scene()
    s.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: true }))
    s.rsvps.seed(aRsvp({ eventId: WEDDING }))
    expect((await itemOf(s, 'rsvps'))?.state).toBe('done')
  })

  it('counts the households and the replies of this event only', async () => {
    const s = await scene()
    s.guestInvites.seed(aGuestInvite({ eventId: WEDDING, enabled: true }))
    s.households.seed(aHousehold({ eventId: 'evt-gala' }))
    s.rsvps.seed(aRsvp({ eventId: 'evt-gala' }))
    expect((await itemOf(s, 'rsvps'))?.state).toBe('todo')
  })

  it('ticks nothing for the rehearsal from the wall seen, which it carries as a sub-fact', async () => {
    const s = await scene()
    await s.markWallSeen(WEDDING)
    expect(await itemOf(s, 'rehearsal')).toMatchObject({ state: 'todo', wallSeenAt: AT })
  })

  it.each(['live', 'closed', 'archived'] as const)(
    'still reads for the owner of a %s event, folded',
    async (status) => {
      const s = await scene({ status })
      const result = await s.get({ eventId: WEDDING, actorId: OWNER })
      expect(result.ok && result.value.collapsed).toBe(true)
    },
  )

  it('answers the moderator of a live event as not found, like a draft', async () => {
    const s = await scene({ status: 'live' })
    s.memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    const result = await s.get({ eventId: WEDDING, actorId: MODERATOR })
    expect(!result.ok && result.error.code).toBe('event.notFound')
  })
})

describe('retractPreparation', () => {
  it.each(['appearance', 'moderation', 'print', 'wall', 'rehearsal', '', 3, null, undefined])(
    'refuses to take back %s: only the no-invitation agreement can be',
    async (key) => {
      const s = await scene()
      await s.acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })
      const result = await s.retract({ eventId: WEDDING, actorId: OWNER, key })
      expect(!result.ok && result.error.code).toBe('preparation.keyInvalid')
      expect((await s.preparation.find(WEDDING)).printOpenedAt).toEqual(AT)
    },
  )

  it('is idempotent, and leaves the other facts alone', async () => {
    const s = await scene()
    await s.acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })
    const first = await s.retract({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    const second = await s.retract({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    expect(first.ok && second.ok).toBe(true)
    expect((await s.preparation.find(WEDDING)).printOpenedAt).toEqual(AT)
  })

  it('answers a moderator as not found and keeps the agreement', async () => {
    const s = await scene()
    s.memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    await s.acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    const result = await s.retract({ eventId: WEDDING, actorId: MODERATOR, key: 'invitations' })
    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect((await s.preparation.find(WEDDING)).invitationsDeclinedAt).toEqual(AT)
  })

  it('refuses a write of a suspended client', async () => {
    const s = await scene({ clientSuspendedAt: AT })
    const result = await s.retract({ eventId: WEDDING, actorId: OWNER, key: 'invitations' })
    expect(!result.ok && result.error.code).toBe('client.suspended')
  })
})

describe('setPreparationDismissed', () => {
  it('hides the list, then shows it again, keeping the facts', async () => {
    const { dismiss, acknowledge, get } = await scene()
    await acknowledge({ eventId: WEDDING, actorId: OWNER, key: 'print' })

    await dismiss({ eventId: WEDDING, actorId: OWNER, dismissed: true })
    const hidden = await get({ eventId: WEDDING, actorId: OWNER })
    expect(hidden.ok && hidden.value.dismissed).toBe(true)
    expect(hidden.ok && hidden.value.items.find((i) => i.key === 'print')?.state).toBe('done')

    await dismiss({ eventId: WEDDING, actorId: OWNER, dismissed: false })
    const shown = await get({ eventId: WEDDING, actorId: OWNER })
    expect(shown.ok && shown.value.dismissed).toBe(false)
  })

  it('is the owner’s only', async () => {
    const { dismiss, preparation, memberships } = await scene()
    memberships.seed({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    const result = await dismiss({ eventId: WEDDING, actorId: MODERATOR, dismissed: true })
    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect((await preparation.find(WEDDING)).dismissedAt).toBeNull()
  })

  it('refuses a write of a suspended client', async () => {
    const { dismiss } = await scene({ clientSuspendedAt: AT })
    const result = await dismiss({ eventId: WEDDING, actorId: OWNER, dismissed: true })
    expect(!result.ok && result.error.code).toBe('client.suspended')
  })
})

describe('markWallSeen', () => {
  it('records the wall seen once, with the first date', async () => {
    const { markWallSeen, preparation, clock } = await scene()
    await markWallSeen(WEDDING)
    clock.advance(60_000)
    await markWallSeen(WEDDING)
    expect((await preparation.find(WEDDING)).wallSeenAt).toEqual(AT)
  })
})
