import { describe, expect, it } from 'vitest'
import {
  EVENT_CAPABILITIES,
  EVENT_ROLES,
  can,
  canChangeMemberRole,
  canGrant,
  canModerate,
  canRemoveMember,
  isEventRole,
  minimumRoleFor,
  rolesWith,
  type EventCapability,
  type EventRole,
} from './eventRole'

const ALL_ROLES: EventRole[] = [...EVENT_ROLES]

const held = (role: EventRole): EventCapability[] =>
  EVENT_CAPABILITIES.filter((capability) => can(role, capability))

describe('isEventRole', () => {
  it.each(ALL_ROLES)('recognises %s', (role) => {
    expect(isEventRole(role)).toBe(true)
  })

  it.each([
    ['host'],
    ['admin'],
    ['OWNER'],
    ['co-host'],
    [''],
    [1],
    [null],
    [undefined],
    [{ role: 'owner' }],
  ])('refuses %p, which a membership row or a form could still contain', (value: unknown) => {
    expect(isEventRole(value)).toBe(false)
  })
})

describe('capabilities by role', () => {
  it('a moderator holds moderate and nothing else', () => {
    expect(held('moderator')).toEqual(['moderate'])
  })

  it('a co-host holds every capability an owner holds except manageCohosts, setRetention, archiveEvent, rotateJoinCode, deleteEvent and duplicateEvent', () => {
    // Written out, so that adding a capability forces a decision here.
    expect(held('cohost')).toEqual([
      'moderate',
      'manageEvent',
      'inviteModerators',
      'receiveHostNotices',
    ])
    expect(held('owner')).toEqual([...EVENT_CAPABILITIES])
  })

  it.each(ALL_ROLES)('every role can moderate (%s)', (role) => {
    expect(canModerate(role)).toBe(true)
  })

  it('rolesWith lists the holders in role order', () => {
    expect(rolesWith('receiveHostNotices')).toEqual(['owner', 'cohost'])
    expect(rolesWith('deleteEvent')).toEqual(['owner'])
    expect(rolesWith('moderate')).toEqual(['owner', 'cohost', 'moderator'])
  })

  it('minimumRoleFor names cohost for manageEvent and owner for the owner-only capabilities', () => {
    expect(minimumRoleFor('moderate')).toBe('moderator')
    expect(minimumRoleFor('manageEvent')).toBe('cohost')
    expect(minimumRoleFor('inviteModerators')).toBe('cohost')
    for (const capability of [
      'manageCohosts',
      'setRetention',
      'archiveEvent',
      'rotateJoinCode',
      'deleteEvent',
      'duplicateEvent',
    ] as const) {
      expect(minimumRoleFor(capability)).toBe('owner')
    }
  })
})

describe('granting a role by invitation', () => {
  it('only an owner can grant the co-host role', () => {
    expect(ALL_ROLES.filter((actor) => canGrant(actor, 'cohost'))).toEqual(['owner'])
  })

  it('a co-host can grant moderator and nothing above', () => {
    expect(ALL_ROLES.filter((role) => canGrant('cohost', role))).toEqual(['moderator'])
  })

  it('nobody can grant owner by invitation', () => {
    expect(ALL_ROLES.some((actor) => canGrant(actor, 'owner'))).toBe(false)
  })

  it('a moderator grants nothing', () => {
    expect(ALL_ROLES.some((role) => canGrant('moderator', role))).toBe(false)
  })
})

describe('removing a member', () => {
  it('a co-host can remove a moderator or themself, never an owner or another co-host', () => {
    expect(canRemoveMember('cohost', 'moderator', false)).toBe(true)
    expect(canRemoveMember('cohost', 'cohost', true)).toBe(true)
    expect(canRemoveMember('cohost', 'owner', false)).toBe(false)
    expect(canRemoveMember('cohost', 'cohost', false)).toBe(false)
  })

  it('an owner can remove anyone', () => {
    expect(ALL_ROLES.every((target) => canRemoveMember('owner', target, false))).toBe(true)
  })

  it('a moderator removes nobody, not even themself through this door', () => {
    expect(canRemoveMember('moderator', 'moderator', true)).toBe(false)
    expect(canRemoveMember('moderator', 'cohost', false)).toBe(false)
  })
})

describe('changing a member role', () => {
  it('only an owner can change a role, and only between moderator and cohost', () => {
    expect(canChangeMemberRole('owner', 'moderator', 'cohost')).toBe(true)
    expect(canChangeMemberRole('owner', 'cohost', 'moderator')).toBe(true)
    expect(canChangeMemberRole('owner', 'owner', 'cohost')).toBe(false)
    expect(canChangeMemberRole('owner', 'cohost', 'owner')).toBe(false)
    expect(canChangeMemberRole('owner', 'moderator', 'moderator')).toBe(false)
    expect(canChangeMemberRole('cohost', 'moderator', 'cohost')).toBe(false)
    expect(canChangeMemberRole('moderator', 'moderator', 'cohost')).toBe(false)
  })
})
