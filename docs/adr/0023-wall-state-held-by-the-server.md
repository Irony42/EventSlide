# ADR 0023 — A wall state held by the server: the remote control

## Status

Accepted (2026-12-02).

## Date

2026-12-02

## Context

A host stands in the room with a phone and wants three things from the projected wall: hold the slide, put one photograph on
every screen for a while, hide the join card for a photograph of the cake. Until spec 40 the wall had no input from anyone:
it derived everything from the event's settings and the clock, and a screen chose its own layout in its own browser.

These three orders look like view state, and view state is the thing this codebase keeps out of the server. They are not. A
pause has to be seen by **every** screen of the event (a venue often has two projectors), and by one that connects after the
order, or reconnects after a Wi-Fi drop. Held in a browser, it would be held by the screen that happened to receive it.

## Decision

1. **The state lives in the server**: table `event_wall_remote` (migration 046), one row per event, with `paused_at`,
   `featured_photo_id` and `featured_until`, `qr_hidden_until`, and `updated_at`. No row is the idle state, so an event that
   never used the remote has nothing stored.
2. **Time is the server's, and a deadline belongs to the later state.** A featuring is stored with its end instant, not a
   duration. At that instant it is over; a hidden join card is back. A read judges the state at the server's clock
   (`wallRemoteAt`), so no job has to expire anything and two screens with different clocks agree. A **pause has no
   deadline**: it holds until someone lifts it, and the host is shown since when.
3. **Orders are idempotent states, not events.** `PUT` and `DELETE` on `pause`, `featured` and `qr` say what the wall should
   be. A repeated order changes nothing and publishes nothing, a second pause keeps the first start, hiding the card again
   does not extend its ten minutes. The signal `wall.remoteChanged` is published only when the state changed.
4. **The wall is served the state through the read it already makes.** `GET /events/:slug/wall` carries `remote`, and the
   signal is a bare "read again" like every other public one (it carries no data and is not in `MODERATION_ONLY_SIGNALS`:
   a screen is its audience). A client keeps one source of truth, the read, and no new channel exists.
5. **A featured photograph is served only if it is in the playlist that same read returns.** The remote must not become a
   way round the reveal gate (ADR 0013), the rehearsal's exclusion (ADR 0022), or the window of the playlist. The
   check is made at **write** time (the photograph must be on the wall: published, revealed, in this event, not a rehearsal
   photograph, among the 200 newest that the default playlist keeps) **and again at read time**, because the reveal can be moved back afterwards.
6. **The hold ends when its reason does.** A featuring stops when its photograph leaves `published` or goes (moderation, bulk,
   deletion, a guest's erasure, the operator's take-down) and is not restored when it is published again: an order given about
   a photograph does not survive its removal. The whole row is erased when the event leaves `live`, by every path (the
   owner, the schedule, the client's window sweep, the operator's offboarding of a client). Both are optional hooks of the use cases (`clearFeatured`,
   `eraseWallRemote`) composed in `src/main`, so no use case imports another.
7. **The event has to be `live`.** A wall of a draft is a preview and a closed one is a keepsake; a remote control over them
   would be commanding nothing. `allowsWallRemote()` is the one rule, and the read answers the empty state outside it.
8. **The cut of an announcement is a state too, and has the same shape.** `event_announcements.ended_at` records when a host
   cut one; the shared phase rule (`announcementPhaseAt`, and its guarded copy in the web app) says `over` from that instant.
   Moment and duration are untouched, so a relaunch runs the original duration and clears the cut.
9. **Writes are limited per account** (60 a minute, a constant): a thumb on a slider must not become a request flood, and
   every accepted order makes every screen of the event read again.

## Consequences

### Positive

- Every screen agrees, including one that connects late, and no screen is the owner of the state.
- Nothing expires by a job: a restart of the server loses no deadline, and a missed signal costs at most the next read.
- The remote cannot show what the wall would not.

### Negative

- Each order costs a read from every screen of the event. The write budget bounds it.
- A featuring is gone when its photograph is hidden and re-published: the host has to feature it again. It is deliberate and
  documented.
- Two hooks (`clearFeatured`, `eraseWallRemote`) are threaded through nine use cases. A tenth door out of `published` has to
  remember it; the tests of each door and the reviewer's checklist are what hold it.

### Neutral

- The idle state is the absence of a row, so the migration touches no existing event.
- The domain stays pure: `wallRemote.ts` takes the instant as a number and returns a new state.

## Amendment of 11/12/2026: the host moment

The state gains a third part next to the featured photograph and the pause: `moment`, `{ kind, startedAt, until }`,
launched by `PUT /wall-remote/moment` and cut by `DELETE` (ADR 0010, same evening). It follows the same rules as the
featured photograph: ISO instants on the server clock, null once `until` has passed, an idempotent launch while it
plays, the `wall.remoteChanged` signal on every change, and an erase (with an announcement) when the event leaves
live. The kind comes from the event's ambiance, never from the request. The remote's reading carries
`momentOffer` (null when the event's `wall.momentEnabled` is off or the ambiance has no host moment), and a
disabled setting also hides a playing moment from the public wall read. Migration 050 adds the three columns.

## Alternatives considered

- **State in each browser (`localStorage`, `BroadcastChannel`).** Works for one screen, and for none of the others.
- **A durations-based timer on the server (a job that lifts the featuring).** Needs a scheduler, loses the deadline on a
  restart, and judges "over" at a different instant from the screen.
- **Pushing the new state in the signal.** The signals carry only a type on purpose; a payload would be a second source of
  truth and a data leak if a signal were ever made public by default.
- **Letting a featured photograph through without re-checking at read time.** The reveal can move back after the order.

## Related

- ADR 0013 (the reveal gate), ADR 0022 (the rehearsal's exclusion).
- Spec 40.
