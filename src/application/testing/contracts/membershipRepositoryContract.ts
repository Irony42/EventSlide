import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { EventRole } from '../../../domain/events/eventRole'
import { asEventId, asUserId, type EventId, type UserId } from '../../../domain/shared/ids'
import type { Membership, MembershipRepository } from '../../ports/userRepository'
import { AT, atPlus } from '../builders'

/**
 * The shared `MembershipRepository` contract.
 *
 * This is the port authorization calls on every `/admin` request, so `roleFor`
 * answering `null` for the wrong event is the single most important case in the file:
 * it is the difference between `requireCapability('moderate')` meaning "moderator of the
 * event in this URL" and meaning "is logged in". 1.0 kept one `partyId` on the user
 * row, so lending the moderation screen for one wedding handed over every event on the
 * box.
 *
 * `email` and `displayName` on a `MembershipWithUser` come from a join over `users`,
 * which this port cannot seed. They are therefore asserted in each implementation's
 * own test, with a user repository in place; here the listing is judged on membership
 * identity, role and order.
 */

/** `event_memberships` references both `events` and `users`. */
export const MEMBERSHIP_CONTRACT_FIXTURES = {
  eventIds: ['evt-wedding', 'evt-gala'],
  userIds: ['user-host', 'user-mod'],
} as const

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const HOST = asUserId('user-host')
const MOD = asUserId('user-mod')

const membership = (
  eventId: EventId,
  userId: UserId,
  role: EventRole,
  grantedAt: Date = AT,
): Membership => ({ eventId, userId, role, grantedAt })

/**
 * Switching one of the fixture accounts off and back on.
 *
 * `roleFor` answers `null` for a disabled account, and that rule spans two tables, so
 * arranging it needs a hand on `users` — which this port does not have and a contract
 * suite may not reach around. So each implementation supplies the arrangement, the same
 * way it already supplies `dispose`: SQLite through its own user repository, the fake
 * through the one linked into it. The assertion stays inside the port.
 */
export type SetAccountDisabled = (userId: UserId, at: Date | null) => Promise<void>

export const membershipRepositoryContract = (
  name: string,
  makeSubject: () => Promise<{
    repo: MembershipRepository
    setDisabled: SetAccountDisabled
    dispose?: () => Promise<void>
  }>,
): void => {
  describe(`MembershipRepository contract: ${name}`, () => {
    let repo: MembershipRepository
    let setDisabled: SetAccountDisabled
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repo = subject.repo
      setDisabled = subject.setDisabled
      dispose = subject.dispose
    })

    afterEach(async () => {
      await dispose?.()
    })

    // ----------------------------------------------------------- authorization --

    const roles: readonly EventRole[] = ['owner', 'cohost', 'moderator']

    it.each(roles)('reports the %s role granted on an event', async (role) => {
      await repo.grant(membership(WEDDING, HOST, role))

      expect(await repo.roleFor(WEDDING, HOST)).toBe(role)
    })

    it('reports no role for a user with no part in the event', async () => {
      expect(await repo.roleFor(WEDDING, HOST)).toBeNull()
    })

    it('reports no role for a moderator of another event', async () => {
      await repo.grant(membership(GALA, MOD, 'moderator'))

      expect(await repo.roleFor(WEDDING, MOD)).toBeNull()
    })

    // ------------------------------------------------------ a disabled account --

    /**
     * The event-level half of what `siteRoleFor` already does for the box. Before it,
     * `disabled_at` was consulted on exactly one line in the product — inside
     * `authenticateUser` — so switching a host off stopped them signing in again and
     * stopped nothing they were already doing. The session is rolling, so "already
     * doing" had no end.
     */
    it('reports no role for an account that has been disabled', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))

      await setDisabled(HOST, AT)

      expect(await repo.roleFor(WEDDING, HOST)).toBeNull()
    })

    it('reports the role again once the account is enabled, so the membership row survived', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))
      await setDisabled(HOST, AT)

      await setDisabled(HOST, null)

      expect(await repo.roleFor(WEDDING, HOST)).toBe('owner')
    })

    it('leaves the other members of the event holding their roles', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      await setDisabled(HOST, AT)

      expect(await repo.roleFor(WEDDING, MOD)).toBe('moderator')
    })

    /**
     * The other side of the same distinction. `roleFor` is authority and misses a
     * disabled account; `membershipFor` is the row and must not. While `registerModerator`
     * asked `roleFor` for this, a disabled **co-owner** looked like a stranger and was
     * silently re-granted as a moderator — losing, permanently, the role that re-enabling
     * the account was supposed to give back.
     */
    it('still reports the membership row of a disabled account, because the row is not the authority', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))

      await setDisabled(HOST, AT)

      expect(await repo.membershipFor(WEDDING, HOST)).toEqual({
        eventId: WEDDING,
        userId: HOST,
        role: 'owner',
        grantedAt: AT,
      })
    })

    it('reports no membership row for a user with no part in the event', async () => {
      expect(await repo.membershipFor(WEDDING, HOST)).toBeNull()
    })

    it('reports no membership row for a member of another event', async () => {
      await repo.grant(membership(GALA, MOD, 'moderator'))

      expect(await repo.membershipFor(WEDDING, MOD)).toBeNull()
    })

    it('reports no membership row once the membership is revoked', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      await repo.revoke(WEDDING, MOD)

      expect(await repo.membershipFor(WEDDING, MOD)).toBeNull()
    })

    it('still lists a disabled member, because the owner looking at the list needs to see them', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      await setDisabled(MOD, AT)

      expect((await repo.listForEvent(WEDDING)).map((member) => member.userId)).toEqual([MOD])
    })

    it('still counts a disabled owner, so the last-owner rule is about rows and not about who is switched on', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))

      await setDisabled(HOST, AT)

      expect(await repo.countByRole(WEDDING, 'owner')).toBe(1)
    })

    it('replaces the role when a membership is granted again', async () => {
      await repo.grant(membership(WEDDING, MOD, 'owner'))

      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      expect(await repo.roleFor(WEDDING, MOD)).toBe('moderator')
    })

    it('keeps one row per user and event across a re-grant', async () => {
      await repo.grant(membership(WEDDING, MOD, 'owner'))

      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      expect(await repo.listForEvent(WEDDING)).toHaveLength(1)
    })

    // --------------------------------------------------------- event listing --

    it('lists the members of an event, most recently granted first', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner', atPlus(0)))
      await repo.grant(membership(WEDDING, MOD, 'moderator', atPlus(1_000)))

      const members = await repo.listForEvent(WEDDING)

      expect(members.map((member) => member.userId)).toEqual([MOD, HOST])
    })

    it('breaks a grant-time tie by ascending user id', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator', AT))
      await repo.grant(membership(WEDDING, HOST, 'owner', AT))

      const members = await repo.listForEvent(WEDDING)

      expect(members.map((member) => member.userId)).toEqual([HOST, MOD])
    })

    it('carries the identity, role and grant time of every listed member', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner', atPlus(1_000)))

      const members = await repo.listForEvent(WEDDING)

      expect(
        members.map(({ eventId, userId, role, grantedAt }) => ({
          eventId,
          userId,
          role,
          grantedAt,
        })),
      ).toEqual([{ eventId: WEDDING, userId: HOST, role: 'owner', grantedAt: atPlus(1_000) }])
    })

    it('lists the members of one event only', async () => {
      await repo.grant(membership(GALA, MOD, 'moderator'))

      expect(await repo.listForEvent(WEDDING)).toEqual([])
    })

    // ---------------------------------------------------------- user listing --

    it('lists the events a user takes part in, most recently granted first', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator', atPlus(0)))
      await repo.grant(membership(GALA, MOD, 'moderator', atPlus(1_000)))

      const memberships = await repo.listForUser(MOD)

      expect(memberships.map((each) => each.eventId)).toEqual([GALA, WEDDING])
    })

    it('breaks a grant-time tie by ascending event id', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator', AT))
      await repo.grant(membership(GALA, MOD, 'moderator', AT))

      const memberships = await repo.listForUser(MOD)

      expect(memberships.map((each) => each.eventId)).toEqual([GALA, WEDDING])
    })

    it('lists the memberships of one user only', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))

      expect(await repo.listForUser(MOD)).toEqual([])
    })

    // ---------------------------------------------------------------- counts --

    it.each(['owner', 'moderator'] as const)(
      'counts the members of an event holding the %s role',
      async (role) => {
        await repo.grant(membership(WEDDING, HOST, 'owner'))
        await repo.grant(membership(WEDDING, MOD, 'moderator'))

        expect(await repo.countByRole(WEDDING, role)).toBe(1)
      },
    )

    it('counts zero for a role nobody holds at the event', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      expect(await repo.countByRole(WEDDING, 'owner')).toBe(0)
    })

    it('never counts another event owner, so the last-owner rule stays per event', async () => {
      await repo.grant(membership(GALA, HOST, 'owner'))

      expect(await repo.countByRole(WEDDING, 'owner')).toBe(0)
    })

    it('stops counting a role once the membership is re-granted as another', async () => {
      await repo.grant(membership(WEDDING, MOD, 'owner'))

      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      expect(await repo.countByRole(WEDDING, 'owner')).toBe(0)
    })

    // ---------------------------------------------------------- hostsToNotify --

    it('lists the owners of the event a notice may be written to, and no moderator', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      expect((await repo.hostsToNotify(WEDDING)).map((owner) => owner.userId)).toEqual([HOST])
    })

    it('a co-host membership round-trips and roleFor answers it', async () => {
      await repo.grant(membership(WEDDING, MOD, 'cohost', atPlus(1_000)))

      expect(await repo.roleFor(WEDDING, MOD)).toBe('cohost')
      expect(await repo.membershipFor(WEDDING, MOD)).toEqual(
        membership(WEDDING, MOD, 'cohost', atPlus(1_000)),
      )
      expect((await repo.listForEvent(WEDDING)).map((member) => member.role)).toEqual(['cohost'])
    })

    it('hostsToNotify lists co-hosts, not moderators, not disabled accounts', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner', AT))
      await repo.grant(membership(WEDDING, MOD, 'cohost', atPlus(1_000)))

      expect((await repo.hostsToNotify(WEDDING)).map((host) => host.userId)).toEqual([HOST, MOD])

      await repo.grant(membership(WEDDING, MOD, 'moderator', atPlus(2_000)))
      expect((await repo.hostsToNotify(WEDDING)).map((host) => host.userId)).toEqual([HOST])

      await repo.grant(membership(WEDDING, MOD, 'cohost', atPlus(3_000)))
      await setDisabled(MOD, AT)
      expect((await repo.hostsToNotify(WEDDING)).map((host) => host.userId)).toEqual([HOST])
    })

    it('a promotion or a demotion replaces the role and nothing else of the row', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator', AT))

      await repo.grant(membership(WEDDING, MOD, 'cohost', atPlus(5_000)))

      expect(await repo.membershipFor(WEDDING, MOD)).toEqual(
        membership(WEDDING, MOD, 'cohost', atPlus(5_000)),
      )
      expect(await repo.countByRole(WEDDING, 'cohost')).toBe(1)
      expect(await repo.countByRole(WEDDING, 'moderator')).toBe(0)
    })

    it('leaves out an owner whose account is disabled, which listForEvent does not, and brings it back on enabling', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner', AT))
      await repo.grant(membership(WEDDING, MOD, 'owner', atPlus(1000)))

      await setDisabled(HOST, AT)

      expect((await repo.hostsToNotify(WEDDING)).map((owner) => owner.userId)).toEqual([MOD])
      expect((await repo.listForEvent(WEDDING)).map((member) => member.userId)).toContain(HOST)

      await setDisabled(HOST, null)
      expect((await repo.hostsToNotify(WEDDING)).map((owner) => owner.userId)).toEqual([HOST, MOD])
    })

    it('lists the owners of the event in the URL only', async () => {
      await repo.grant(membership(GALA, HOST, 'owner'))

      expect(await repo.hostsToNotify(WEDDING)).toEqual([])
    })

    it('has both switches on and no digest for an owner who never touched them', async () => {
      await repo.grant(membership(WEDDING, HOST, 'owner'))

      expect(await repo.hostsToNotify(WEDDING)).toEqual([
        expect.objectContaining({
          userId: HOST,
          mail: { rsvp: true, event: true },
          rsvpDigest: false,
          rsvpDigestAt: null,
        }),
      ])
    })

    // ---------------------------------------------------------------- revoke --

    it('revokes a membership', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator'))

      await repo.revoke(WEDDING, MOD)

      expect(await repo.roleFor(WEDDING, MOD)).toBeNull()
    })

    it('is idempotent on revoke', async () => {
      await repo.grant(membership(WEDDING, MOD, 'moderator'))
      await repo.revoke(WEDDING, MOD)

      await expect(repo.revoke(WEDDING, MOD)).resolves.toBeUndefined()
    })

    it('leaves the same user membership at another event alone', async () => {
      await repo.grant(membership(GALA, MOD, 'moderator'))

      await repo.revoke(WEDDING, MOD)

      expect(await repo.roleFor(GALA, MOD)).toBe('moderator')
    })
  })
}
