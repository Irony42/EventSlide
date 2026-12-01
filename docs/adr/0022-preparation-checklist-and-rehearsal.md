# ADR 0022 — The preparation checklist, and a rehearsal whose photograph is never kept

## Status

Accepted (2026-12-01).

## Date

2026-12-01

## Context

A host who prepares the evening the day before asks "will everything work tomorrow?". The card of a draft event (`DraftSteps`)
was a list of links with no boxes, and its comment said why: the page cannot know whether the cards were printed, and a
list that guesses is a list nobody believes. Spec 38 lifts the reason for that refusal. It adds two things that look
separate and are one decision: a **checklist** whose every line is ticked from a fact the server saw, and a **rehearsal**,
a real photograph sent by the real path (the QR, the moderation, the wall) and then erased.

The rehearsal is the hard part. A photograph that is not an evening's, kept in the evening's tables, is a privacy defect the
day a reader forgets it.

## Decision

1. **A line is ticked from a fact, never from a box.** Each line says which fact ticks it (`preparationItems.ts`). The two
   exceptions are the host's own words, "Garder celle-ci" and "Garder ce réglage": a default can be the right choice, and the
   only way to know is to ask. The dates live in `event_preparation` (migration 045), one row per event created on its first
   write, and the first date of a fact stays.
2. **The checklist never disturbs.** No mail, no notification, no badge in the menu, no window. It folds itself once the
   essentials are done or the start time has passed, and the host can hide it. `collapsed` is computed by the server, so the
   web duplicates no rule. It is the **owner's**: anybody else, a moderator included, is `404 event.notFound`.
3. **"The wall seen" is the server's observation.** The public stream stayed open past its first heartbeat (15 s): a real
   screen, not a missed click. No route lets a client claim it.
4. **The wall of a draft is served in a preparation mode** (`servesWallPreparation`, a draft only): a fixed banner, no real
   photograph (a draft accepts none), and the rehearsal's photograph alone. It is served **only while a rehearsal is open**
   (else the 404 of an unknown event: no enumeration of drafts) and carries **no join code or link**. It exposes the name and
   the look, nothing more. The heartbeat asks the rule again, so an event that goes `live` switches
   without reconnecting and an archived one cuts.
5. **The rehearsal's key is narrow.** A token of 128 random bits, valid 20 minutes, one per session; the server keeps only its
   SHA-256. It is valid for the event that issued it, one arrival and one photograph. It grants **no read access**. The
   exception to "a draft takes no guest" is **named in the domain** (`acceptsTestGuest`, `acceptsTestUpload`: draft and live,
   never closed or archived) and does not get around a suspended client or an event the operator took down.
6. **The rehearsal's photograph and guest are marked, and every reader excludes them by default.** `photos.is_test` and
   `guests.is_test` (migration 045). The exclusion is the rule and the readers that see a test row are a **closed list**: the
   wall's read, the moderation queue and its actions, the rehearsal guide's reader, and the erasure jobs. Each carries an
   `is_test: voulu` comment, and `src/main/testPhotos.guard.test.ts` fails on any query of `photos` or `guests` in
   `src/infrastructure/db/` that neither filters `is_test = 0` nor carries the comment. A new reader that forgets the filter
   breaks the build instead of leaking a photograph.
7. **The bus does not announce it.** A test photograph publishes `preparation.testChanged`, a fact of its own that only the
   stream knows how to turn into a "change" signal. No subscriber that exists (push, Telegram, the host's mail, statistics,
   the book) knows the type, so none can handle it by omission.
8. **The unique index on `(event_id, content_hash)` is partial** (`is_test = 0`). A rehearsal taken from a file a real guest
   also sent must not collide with it, and a real guest must never be told their photograph is a duplicate of a test about to
   be erased. A plain index keeps the lookups by digest on an index.
9. **The rehearsal is erased on every path**: the host confirms or abandons, the session expires (a job on the existing
   scheduler, every minute, and once at start-up), the event goes `live`, `closed` or `archived`, a new session begins (the old
   one is erased first), the guest's erasure and the operator's take-down. The worst time a test photograph stays in the
   database is **20 minutes plus one scheduler minute**. A backup taken in that window holds it; the same job erases it at the
   first start-up after a restore. The purge of an event erases it with the rest (cascade).

## Consequences

### Positive

- A rehearsal is possible before the doors open: a host with a phone and a laptop sees the real path work.
- The exclusion is a property of the readers, enforced by a test that reads the SQL, not a convention.
- The checklist is honest: every box is a fact, and the two declared ones say so by their name.

### Negative

- The wall of a draft answers where it used to answer 404. It is gated by the status and exposes no photograph but the
  rehearsal's, and only while a session is open, but its address is now reachable before the opening.
- An operator's `offboardClient` does not erase a rehearsal itself: it relies on the sweep (within one minute).
- A rehearsal photograph exists in the database for up to 21 minutes, and in a backup taken in that window until the first
  start-up after a restore.
- Every new reader of `photos` or `guests` has to take a side on `is_test`, or the guard fails.

### Neutral

- `servesWall` is unchanged for `live` and `closed`; the new rule is additive.
- Events that exist have no row and no test: their checklist is computed from the settings, with no ticked line invented.

## Alternatives considered

- **Ticking a line from a box the host clicks.** That is the list nobody believes.
- **Filtering `is_test` at each caller.** An exception forgotten in one reader is a privacy defect; the filter belongs in
  the query, with the exceptions listed.
- **Publishing `photo.uploaded` for the test and teaching each subscriber to skip it.** The default would be to handle it.
- **A permanent test event.** It would need its own quota, its own purge and its own exclusion from the dashboards.

## Related

- ADR 0013 (the reveal gate: the other rule that every public reader of photographs must ask).
- Spec 38.
