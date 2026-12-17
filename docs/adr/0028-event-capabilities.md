# ADR 0028 — Event roles are a table of capabilities, and the co-host is a third role

## Status

Accepted (2026-12-17).

## Date

2026-12-17

## Context

An event had two roles, `owner` and `moderator`, ordered as a ladder: a route asked for "at least owner" or "at least
moderator" (`requireRole`), and the use cases asked the same through `isAtLeast`. That was enough while the owner was the
only person who ran the evening.

Hosts asked for a second person who can run it with them (a partner, a wedding planner): change the settings, send the
invitations, read the replies, publish the album. Not someone who can delete the album or hand the event to somebody else.
A ladder cannot say that. A third rung between the two would have meant picking, for each of about 130 routes and a dozen
use cases, which side of the new rung it sits on, with nothing to say afterwards why.

## Decision

**What a role may do is one table in the domain** (`src/domain/events/eventRole.ts`): nine capabilities, each held by a
set of roles. A route asks for a capability (`requireCapability('manageEvent', deps)`), a use case asks
`requireEventRole(memberships, eventId, actorId, 'manageEvent')`, and neither names a role. Adding a role, or moving a
capability, is a change to one table and its test.

The roles: `owner`, `cohost`, `moderator`. The co-host holds everything the owner held **except five doors**, which stay the
owner's: deleting the event, archiving it, changing how long photos are kept, rotating the join code, and making or removing
co-hosts. Decided with the maintainer on 2026-12-17: a co-host may open and close the event; may remove themself and
moderators but not another co-host or an owner; is written to (purge warnings, the replies digest) like the owner; sees every
member's e-mail address; may not duplicate an event.

**A stranger still gets 404.** A caller with no membership learns nothing, as before. A member who lacks the capability gets
`403 auth.forbidden` and `details.required` names the lowest role that holds it (`cohost` for the host console, `owner` for the
five doors). The value changed for the host console routes, which used to say `owner`; `docs/API.md` says so.

**The owner-only doors that sit inside a shared route are checked in the use case**, not the route, because the route is
shared: the retention inside `PATCH …/settings` (refused only when it would change the stored value, so a console that sends
the whole form keeps working), and the `archived` target of `POST …/status`. Member removal is target-aware
(`canRemoveMember`), and an invitation is checked twice: when written (`canGrant` for the inviter) and when accepted, where
the inviter must still be allowed to grant **that** role.

**Every route declares what it asks.** `requireCapability` tags the handler it returns, and
`src/main/eventRoleMatrix.container.test.ts` reads the tag off every route of the assembled server and compares it with a table
written by hand. A route with no guard that is not a guest or public route fails the test, which is the answer to "how will
the next route remember to decide".

**The data.** Migration 051 rebuilds `event_memberships` to widen the role `CHECK` (nothing references it). It does **not**
rebuild `account_tokens` (`signup_requests` references it, and rebuilding would cascade): it adds `granted_event_role` and the
code reads `COALESCE(granted_event_role, event_role)`, so a row this code cannot interpret fails closed to `moderator`. The
roles that SQL needs (who gets a notice) are bound placeholders produced from the same table (`eventRoleSql.ts`), never built
from input. The audit log gains `event.memberRoleChanged` and `event.memberRemoved`, with a closed `eventRole` detail kind
rather than free text.

A client's own roles (`owner` / `member` of a client) are another table and are not touched.

## Consequences

### Positive

- The next role (a "photographer" who may upload without the wall, say) is one row of the table and one test.
- A route that forgets to decide fails `eventRoleMatrix.container.test.ts` instead of shipping open or closed by accident.
- The console's copy of the table is run against the real one for every role (`hostConsoleContract.test.ts`).

### Negative

- A co-host can revoke the owner's shared-gallery link: the album is a shared decision. A link made by a co-host stops opening when they are demoted or removed, because the link reads its author's standing on every request.
- A co-host who wants to delete their account must first leave the event (the deletion check counts memberships of any role).
- Going back to an image older than migration 051 is not possible once a co-host exists; the way back is the backup (`docs/UPGRADING.md`).

### Neutral

- `details.required` of a `403` on the host console routes reads `cohost` where it read `owner`.
- The console holds a hand-kept copy of the table (`web/src/lib/eventLifecycle.ts`) because it cannot import the domain.

## Alternatives considered

- **A third rung on the ladder.** Rejected: it hides the five exceptions in the routes instead of naming them.
- **Per-event permission flags.** More than hosts asked for, and a screen to explain each. The table can grow into it.
- **Rebuilding `account_tokens`.** Cleaner column, but `signup_requests` references it with `ON DELETE SET NULL`, and a rebuild
  without foreign keys off would null the references on a live box.

## Related

- ADR 0005 (events as first-class), ADR 0009 (the operator cannot grant itself access).
