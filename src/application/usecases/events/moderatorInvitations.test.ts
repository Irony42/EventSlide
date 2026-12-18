import { beforeEach, describe, expect, it } from 'vitest'
import { asAccountTokenId, asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, anAccountToken, anEvent } from '../../testing/builders'
import { FakeAccountTokenRepository } from '../../testing/fakeAccountTokenRepository'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import {
  makeListModeratorInvitations,
  makeRevokeModeratorInvitation,
  type ListModeratorInvitations,
  type RevokeModeratorInvitation,
} from './moderatorInvitations'

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const OWNER = asUserId('user-host')
const MODERATOR = asUserId('user-mod')
const COHOST = asUserId('user-cohost')
const GALA_OWNER = asUserId('user-gala')
const STRANGER = asUserId('user-stranger')
const FROZEN = asEventId('evt-frozen')
const GHOST = asEventId('evt-ghost')

describe('moderator invitations: list and withdraw', () => {
  let tokens: FakeAccountTokenRepository
  let list: ListModeratorInvitations
  let revoke: RevokeModeratorInvitation

  const invitation = (
    id: string,
    eventId = WEDDING,
    eventRole: 'moderator' | 'cohost' = 'moderator',
  ) =>
    anAccountToken({
      id,
      purpose: 'invitation',
      email: `${id}@example.test`,
      userId: null,
      clientId: null,
      clientRole: null,
      eventId,
      eventRole,
      delivery: 'link',
      createdBy: OWNER,
    })

  beforeEach(async () => {
    const memberships = new FakeMembershipRepository().seed(
      { eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT },
      { eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT },
      { eventId: WEDDING, userId: COHOST, role: 'cohost', grantedAt: AT },
      { eventId: GALA, userId: GALA_OWNER, role: 'owner', grantedAt: AT },
      { eventId: FROZEN, userId: OWNER, role: 'owner', grantedAt: AT },
      { eventId: GHOST, userId: OWNER, role: 'owner', grantedAt: AT },
    )
    tokens = new FakeAccountTokenRepository().withAccounts(OWNER).withEvents(WEDDING, GALA)
    const clock = new FakeClock(AT)
    const events = new FakeEventRepository().seed(
      anEvent({ id: WEDDING, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
      anEvent({ id: GALA, slug: 'gala-acme', joinCode: 'B4N9PT' }),
      anEvent({ id: FROZEN, slug: 'gele', joinCode: 'C5M8QR', clientSuspendedAt: AT }),
    )
    list = makeListModeratorInvitations({ memberships, tokens, clock })
    revoke = makeRevokeModeratorInvitation({ events, memberships, tokens, clock })
    await tokens.save(invitation('inv-a'))
    await tokens.save(invitation('inv-gala', GALA))
  })

  it('lists the invitations of this event for its owner, without any link or digest', async () => {
    const result = await list({ eventId: WEDDING, actorId: OWNER })

    expect(result.ok && result.value.map((entry) => entry.id)).toEqual(['inv-a'])
    expect(JSON.stringify(result)).not.toContain(invitation('inv-a').tokenDigest)
  })

  it.each([
    ['a moderator', MODERATOR],
    ['a stranger', STRANGER],
    ['the owner of another event', GALA_OWNER],
  ])('refuses %s, for both the list and the withdrawal', async (_who, actorId) => {
    const listed = await list({ eventId: WEDDING, actorId })
    const revoked = await revoke({
      eventId: WEDDING,
      actorId,
      invitationId: asAccountTokenId('inv-a'),
    })

    expect(listed.ok).toBe(false)
    expect(revoked.ok).toBe(false)
    expect((await tokens.listOutstandingForEvent(WEDDING, AT, 10)).length).toBe(1)
  })

  it('withdraws one invitation of this event, once', async () => {
    const input = { eventId: WEDDING, actorId: OWNER, invitationId: asAccountTokenId('inv-a') }

    expect((await revoke(input)).ok).toBe(true)
    const again = await revoke(input)

    expect(!again.ok && again.error.code).toBe('invitation.notFound')
    expect(await tokens.listOutstandingForEvent(WEDDING, AT, 10)).toEqual([])
  })

  it('never withdraws the invitation of another event, even by its id', async () => {
    const result = await revoke({
      eventId: WEDDING,
      actorId: OWNER,
      invitationId: asAccountTokenId('inv-gala'),
    })

    expect(!result.ok && result.error.code).toBe('invitation.notFound')
    expect((await tokens.listOutstandingForEvent(GALA, AT, 10)).length).toBe(1)
  })

  it('refuses to cancel on a frozen client, like every host write', async () => {
    const result = await revoke({
      eventId: FROZEN,
      actorId: OWNER,
      invitationId: asAccountTokenId('inv-a'),
    })

    expect(!result.ok && result.error.code).toBe('client.suspended')
  })

  it('answers event.notFound when the event itself is gone', async () => {
    const result = await revoke({
      eventId: GHOST,
      actorId: OWNER,
      invitationId: asAccountTokenId('inv-a'),
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('says which role each pending invitation would grant', async () => {
    await tokens.save(invitation('inv-co', WEDDING, 'cohost'))

    const result = await list({ eventId: WEDDING, actorId: OWNER })

    expect(result.ok && result.value.map((entry) => [entry.id, entry.role]).sort()).toEqual([
      ['inv-a', 'moderator'],
      ['inv-co', 'cohost'],
    ])
  })

  it('lets a co-host list the invitations and withdraw a moderator one', async () => {
    const listed = await list({ eventId: WEDDING, actorId: COHOST })
    const revoked = await revoke({
      eventId: WEDDING,
      actorId: COHOST,
      invitationId: asAccountTokenId('inv-a'),
    })

    expect(listed.ok).toBe(true)
    expect(revoked.ok).toBe(true)
  })

  it('refuses a co-host who withdraws a co-host invitation, which stays pending', async () => {
    await tokens.save(invitation('inv-co', WEDDING, 'cohost'))

    const result = await revoke({
      eventId: WEDDING,
      actorId: COHOST,
      invitationId: asAccountTokenId('inv-co'),
    })

    expect(!result.ok && [result.error.code, result.error.details]).toEqual([
      'auth.forbidden',
      { required: 'owner' },
    ])
    expect((await tokens.listOutstandingForEvent(WEDDING, AT, 10)).map((t) => t.id)).toContain(
      'inv-co',
    )
  })

  it('lets the owner withdraw a co-host invitation', async () => {
    await tokens.save(invitation('inv-co', WEDDING, 'cohost'))

    const result = await revoke({
      eventId: WEDDING,
      actorId: OWNER,
      invitationId: asAccountTokenId('inv-co'),
    })

    expect(result.ok).toBe(true)
  })
})
