/**
 * What a member of an event may do.
 *
 * A role is always **per event** — there is no global administrator. 1.0 had a single
 * shared admin password, so lending the moderation screen to a friend for one wedding
 * handed them every other event on the box.
 *
 * Three roles. The **owner** holds the event. A **co-host** (co-organiser) runs it with the
 * owner: settings, invitations, replies, album. A **moderator** is someone handed a laptop for
 * the evening to approve photos, and nothing else. The split exists so that lending the console
 * out cannot lose the event, rotate the join code out from under the printed cards, or change the
 * retention policy.
 *
 * Authorization asks a **capability**, never a role name and never an order. The three roles are
 * not a ladder: a co-host holds almost everything an owner does, but not six things, and a
 * number cannot say which six. One table (`CAPABILITIES`) says what each role holds; a second
 * (`GRANTABLE`) says which roles a role may hand to someone else. A role absent from a row is
 * refused, so a role added later is a compile error until it has a row.
 */

export const EVENT_ROLES = ['owner', 'cohost', 'moderator'] as const

export type EventRole = (typeof EVENT_ROLES)[number]

export const isEventRole = (value: unknown): value is EventRole =>
  typeof value === 'string' && (EVENT_ROLES as readonly string[]).includes(value)

export const EVENT_CAPABILITIES = [
  /** Approve, hide and reject photos. The whole point of inviting a moderator. */
  'moderate',
  /** Settings, appearance, invitations, replies, the gallery link, opening and closing. */
  'manageEvent',
  /** See the member list, invite and remove moderators. */
  'inviteModerators',
  /** Be written to about the event: replies, purge warnings, takedowns, accepted invitations. */
  'receiveHostNotices',
  /** Invite a co-host, change someone's role, revoke a co-host invitation. */
  'manageCohosts',
  /** Change how long the album is kept. */
  'setRetention',
  /** Archive: terminal, and tiers the media off. */
  'archiveEvent',
  /** Rotate the join code: every printed card and QR dies. */
  'rotateJoinCode',
  /** Deletion cascades to every photo of the event and is not undoable. */
  'deleteEvent',
  /**
   * Start a new event from this one. Its own capability and not `manageEvent`: duplicating makes
   * the caller the **owner of a brand-new event**, so it is a grant of its own. Widening
   * `manageEvent` to a role that is not a host must not widen this.
   */
  'duplicateEvent',
] as const

export type EventCapability = (typeof EVENT_CAPABILITIES)[number]

const CAPABILITIES: Readonly<Record<EventRole, ReadonlySet<EventCapability>>> = {
  moderator: new Set<EventCapability>(['moderate']),
  cohost: new Set<EventCapability>([
    'moderate',
    'manageEvent',
    'inviteModerators',
    'receiveHostNotices',
  ]),
  owner: new Set<EventCapability>(EVENT_CAPABILITIES),
}

export const can = (role: EventRole, capability: EventCapability): boolean =>
  CAPABILITIES[role].has(capability)

/** Every role that holds `capability`, in the order of `EVENT_ROLES`. Feeds bound SQL lists. */
export const rolesWith = (capability: EventCapability): readonly EventRole[] =>
  EVENT_ROLES.filter((role) => can(role, capability))

/**
 * The lowest-privilege role that holds `capability`: what a 403 tells a member who is not
 * enough (`details.required`). `manageEvent` says `cohost`; the owner-only ones say `owner`.
 */
export const minimumRoleFor = (capability: EventCapability): EventRole => {
  let lowest: EventRole = 'owner'
  for (const role of rolesWith(capability)) {
    if (CAPABILITIES[role].size < CAPABILITIES[lowest].size) lowest = role
  }
  return lowest
}

/** Approve, hide and reject photos. All three roles moderate. */
export const canModerate = (role: EventRole): boolean => can(role, 'moderate')

/**
 * The roles a member may hand out by invitation. `owner` is never grantable: an event has the
 * owner it was created with.
 */
const GRANTABLE: Readonly<Record<EventRole, readonly EventRole[]>> = {
  owner: ['moderator', 'cohost'],
  cohost: ['moderator'],
  moderator: [],
}

export const canGrant = (actor: EventRole, role: EventRole): boolean =>
  GRANTABLE[actor].includes(role)

/**
 * Who may remove a member. An owner removes anyone (the last-owner guard stays in the use case);
 * a co-host removes a moderator, or steps back themself; a moderator removes nobody (their door,
 * `inviteModerators`, is shut before this is asked).
 */
export const canRemoveMember = (actor: EventRole, target: EventRole, isSelf: boolean): boolean => {
  if (actor === 'owner') return true
  if (actor === 'cohost') return isSelf || target === 'moderator'
  return false
}

/** Only an owner re-roles a member, and only between moderator and co-host. */
export const canChangeMemberRole = (actor: EventRole, from: EventRole, to: EventRole): boolean =>
  can(actor, 'manageCohosts') && from !== 'owner' && to !== 'owner' && from !== to
