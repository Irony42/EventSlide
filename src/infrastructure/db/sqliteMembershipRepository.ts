import type Database from 'better-sqlite3'
import type {
  Membership,
  MembershipRepository,
  MembershipWithUser,
  NoticeHost,
} from '../../application/ports/userRepository'
import { isEventRole, type EventRole } from '../../domain/events/eventRole'
import { asEventId, asUserId, type EventId, type UserId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { rolesHolding } from './eventRoleSql'
import { fromIsoText, toIsoText } from './rowMapping'

/** Who a notice may be written to: every role that holds `receiveHostNotices`, from the domain table. */
const HOST_ROLES = rolesHolding('receiveHostNotices')

/**
 * `MembershipRepository` over SQLite.
 *
 * `roleFor` is called on every `/admin` request, and the composite primary key
 * `(event_id, user_id)` is what makes `requireCapability('moderate')` mean "moderator **of
 * the event in this URL**". 1.0 kept a single `partyId` on the user row, so lending the
 * moderation screen for one wedding handed over every event on the box.
 */

interface MembershipRow {
  readonly event_id: string
  readonly user_id: string
  readonly role: string
  readonly granted_at: string
}

interface MembershipWithUserRow extends MembershipRow {
  readonly email: string
  readonly display_name: string | null
}

interface NoticeHostRow {
  readonly user_id: string
  readonly email: string
  readonly mail_rsvp: number
  readonly mail_event: number
  readonly rsvp_digest: number
  readonly rsvp_digest_at: string | null
}

interface RoleRow {
  readonly role: string
}

interface CountRow {
  readonly count: number
}

/**
 * `COUNT(*)` without `GROUP BY` always returns exactly one row, but the driver cannot
 * express that — `get` is typed as possibly absent. Summing the rows yields the same
 * number without a fallback no test could reach, and without the `!` this project bans.
 */
const sumOf = (rows: readonly CountRow[]): number =>
  rows.reduce((total, row) => total + row.count, 0)

/**
 * The column carries `CHECK (role IN ('owner', 'cohost', 'moderator'))`, so an unknown role can
 * only come from a hand-edited database. Refusing to hydrate it is the safe direction:
 * guessing would either lock the owner out of their own event or, far worse, promote a
 * moderator.
 */
const roleOf = (raw: string): EventRole => {
  if (!isEventRole(raw)) {
    throw new Error(`Corrupt event_memberships.role in the database: ${raw}`)
  }
  return raw
}

const toMembership = (row: MembershipRow): Membership => ({
  eventId: asEventId(row.event_id),
  userId: asUserId(row.user_id),
  role: roleOf(row.role),
  grantedAt: fromIsoText(row.granted_at),
})

const toMembershipWithUser = (row: MembershipWithUserRow): MembershipWithUser => ({
  ...toMembership(row),
  email: row.email,
  displayName: row.display_name,
})

export class SqliteMembershipRepository implements MembershipRepository {
  private readonly selectRole: Database.Statement<[string, string], RoleRow>
  private readonly selectMembership: Database.Statement<[string, string], MembershipRow>
  private readonly selectForEvent: Database.Statement<[string], MembershipWithUserRow>
  private readonly selectHostsToNotify: Database.Statement<string[], NoticeHostRow>
  private readonly selectForUser: Database.Statement<[string], MembershipRow>
  private readonly upsert: Database.Statement<[string, string, string, string]>
  private readonly deleteOne: Database.Statement<[string, string]>
  private readonly countRole: Database.Statement<[string, string], CountRow>

  /** Prepared once: `selectRole` runs on every authenticated admin request. */
  constructor(db: Db) {
    // The join is the authorization rule, not a convenience: `u.disabled_at IS NULL` is
    // what makes disabling an account end its authority inside an event on the very next
    // request, exactly as `SqliteUserRepository.siteRoleFor` does for the box. An inner
    // join costs nothing — `user_id` is a foreign key, so the row is always there — and a
    // left join would have quietly reintroduced the hole for a membership whose account
    // had been deleted rather than switched off.
    this.selectRole = db.prepare<[string, string], RoleRow>(
      `SELECT m.role
         FROM event_memberships m
         JOIN users u ON u.id = m.user_id
        WHERE m.event_id = ? AND m.user_id = ? AND u.disabled_at IS NULL`,
    )

    // No join, deliberately: this one is the row and not the authority, so a disabled
    // account's membership is still found. See the port.
    this.selectMembership = db.prepare<[string, string], MembershipRow>(
      `SELECT event_id, user_id, role, granted_at
         FROM event_memberships
        WHERE event_id = ? AND user_id = ?`,
    )

    // An inner join, not a left join: `user_id` is a foreign key, so a membership
    // without a user cannot exist and a null email would be an invented one.
    this.selectForEvent = db.prepare<[string], MembershipWithUserRow>(
      `SELECT m.event_id, m.user_id, m.role, m.granted_at, u.email, u.display_name
         FROM event_memberships m
         JOIN users u ON u.id = m.user_id
        WHERE m.event_id = ?
        ORDER BY m.granted_at DESC, m.user_id`,
    )

    // The hosts (every role that holds `receiveHostNotices`: owners and co-hosts) **with an active account**, which `selectForEvent` deliberately is not: this is who a
    // mail may be written to (spec 32), read at the moment of sending. `users.email` is unique, so the
    // join gives one row per address.
    this.selectHostsToNotify = db.prepare<string[], NoticeHostRow>(
      `SELECT m.user_id, u.email, u.mail_rsvp, u.mail_event, m.rsvp_digest, m.rsvp_digest_at
         FROM event_memberships m
         JOIN users u ON u.id = m.user_id
        WHERE m.event_id = ? AND m.role IN ${HOST_ROLES.sql} AND u.disabled_at IS NULL
        ORDER BY m.granted_at, m.user_id`,
    )

    this.selectForUser = db.prepare<[string], MembershipRow>(
      `SELECT event_id, user_id, role, granted_at
         FROM event_memberships
        WHERE user_id = ?
        ORDER BY granted_at DESC, event_id`,
    )

    // `granted_at` is replaced along with the role: a re-grant is a fresh decision, and
    // keeping the first timestamp would make "when was this person given the console"
    // answer with a role they no longer hold.
    this.upsert = db.prepare<[string, string, string, string]>(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at)
            VALUES (?, ?, ?, ?)
       ON CONFLICT (event_id, user_id) DO UPDATE SET role       = excluded.role,
                                                     granted_at = excluded.granted_at`,
    )

    this.deleteOne = db.prepare<[string, string]>(
      `DELETE FROM event_memberships WHERE event_id = ? AND user_id = ?`,
    )

    this.countRole = db.prepare<[string, string], CountRow>(
      `SELECT COUNT(*) AS count FROM event_memberships WHERE event_id = ? AND role = ?`,
    )
  }

  /**
   * `null` is what authorization turns into a 404, so the miss is the important case —
   * and a disabled account is one of the misses. See the port.
   */
  async roleFor(eventId: EventId, userId: UserId): Promise<EventRole | null> {
    const row = this.selectRole.get(eventId, userId)
    return row === undefined ? null : roleOf(row.role)
  }

  /** The row, not the authority: a disabled account's membership is still a membership. */
  async membershipFor(eventId: EventId, userId: UserId): Promise<Membership | null> {
    const row = this.selectMembership.get(eventId, userId)
    return row === undefined ? null : toMembership(row)
  }

  async listForEvent(eventId: EventId): Promise<readonly MembershipWithUser[]> {
    return this.selectForEvent.all(eventId).map(toMembershipWithUser)
  }

  async hostsToNotify(eventId: EventId): Promise<readonly NoticeHost[]> {
    return this.selectHostsToNotify.all(eventId, ...HOST_ROLES.params).map((row) => ({
      userId: asUserId(row.user_id),
      email: row.email,
      mail: { rsvp: row.mail_rsvp === 1, event: row.mail_event === 1 },
      rsvpDigest: row.rsvp_digest === 1,
      rsvpDigestAt: row.rsvp_digest_at === null ? null : fromIsoText(row.rsvp_digest_at),
    }))
  }

  async listForUser(userId: UserId): Promise<readonly Membership[]> {
    return this.selectForUser.all(userId).map(toMembership)
  }

  async grant(membership: Membership): Promise<void> {
    this.upsert.run(
      membership.eventId,
      membership.userId,
      membership.role,
      toIsoText(membership.grantedAt),
    )
  }

  /** Idempotent: revoking a membership that is already gone is not an error. */
  async revoke(eventId: EventId, userId: UserId): Promise<void> {
    this.deleteOne.run(eventId, userId)
  }

  /** Guards the last-owner rule, which is per event — never a global owner count. */
  async countByRole(eventId: EventId, role: EventRole): Promise<number> {
    return sumOf(this.countRole.all(eventId, role))
  }
}
