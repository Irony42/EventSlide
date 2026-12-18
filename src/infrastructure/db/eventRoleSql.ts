import { rolesWith, type EventCapability, type EventRole } from '../../domain/events/eventRole'

/**
 * The roles that hold a capability, as a SQL `IN (...)` list of **bound placeholders** and the
 * values to bind to them.
 *
 * A query that says which members to write to (`m.role = 'owner'` was in three of them) must
 * not name roles: the day the table in `domain/events/eventRole.ts` changes, the mail follows
 * it and nothing here is edited. The list comes from the domain table and never from a request;
 * it is still bound and never spliced into the text, so there is nothing a reviewer has to
 * trust. The placeholders are `?`, so the values go **after** the statement's own parameters
 * that precede the list in the text, in the order the roles are returned.
 */
export interface RoleList {
  /** `(?, ?)`: put it where the role comparison was. */
  readonly sql: string
  readonly params: readonly EventRole[]
}

export const rolesHolding = (capability: EventCapability): RoleList => {
  const params = rolesWith(capability)
  return { sql: `(${params.map(() => '?').join(', ')})`, params }
}
