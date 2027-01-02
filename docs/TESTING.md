# docs/TESTING.md — the EventSlide 2.0 test strategy

Reference for deciding **where a test goes, what it may fake, and when it is allowed to
be slow**. Companion to [CLAUDE.md](../CLAUDE.md) §5 (the summary) and
`.claude/skills/eventslide-testing/` (the step-by-step recipe). This document is the
deep version: mechanics, rationale, and the failure it prevents.

> **Status.** All six rings are in place and green. `npm run verify` passes — lint, the
> five typecheck projects, some **47 000** vitest tests, every coverage gate, and the build —
> and `npm run test:e2e` passes some **1 600** Playwright tests across eight projects (a journey
> counts once per browser), with the `@visual` snapshots green under `npm run test:e2e:visual`.
>
> Those two counts (28/12/2026) are a snapshot and go stale between the day they are written and the
> day anybody reads them; what they are here for is the order of magnitude and the shape,
> not the digits. `npm run verify` prints the real ones.

---

## 1. Philosophy

1.0 had **zero tests** and a CI job that went green on `jest --runInBand
--passWithNoTests`, so for its entire life the build proved only that TypeScript
compiled. The queue of shipped defects is the receipt: a QR page emitting `?partyname=`
against an upload page reading `?party` (every guest uploaded to the default event), a
`fileFilter` that trusted `file.mimetype`, no EXIF rotation and no EXIF stripping, a
`sharp` failure after the DB insert leaving rows with no file, `MemoryStore` sessions,
and a slideshow index in `sessionStorage` so two projectors disagreed. Not one of those
needed a clever test — each needed _a_ test, in a place cheap enough that someone would
have written it. So the fix in 2.0 is not "more tests": it is **placing tests where
they are cheap and honest**. Cheap means a business rule is a function call, not a
booted server (`src/domain` is pure; `buildServer(deps)` never calls `listen()`).
Honest means the double behaves like the real thing (fakes verified against the same
contract suite as the SQLite adapter, keyed so a cross-tenant read genuinely misses)
and the gate cannot pass on nothing (coverage thresholds fail an empty suite, which is
the structural replacement for `--passWithNoTests`).

---

## 2. The six rings

| Ring            | Location                          | Question it answers                       | Doubles                                         | Runtime |
| --------------- | --------------------------------- | ----------------------------------------- | ----------------------------------------------- | ------- |
| 1 Domain unit   | `src/domain/**/*.test.ts`         | is the rule correct?                      | none — the code is pure                         | µs      |
| 2 Use case      | `src/application/**/*.test.ts`    | is the orchestration correct?             | in-memory fakes from `src/application/testing/` | <1 ms   |
| 3 Adapter       | `src/infrastructure/**/*.test.ts` | does the adapter honour the port?         | real SQLite `:memory:`, real `mkdtemp` dirs     | ms      |
| 4 HTTP contract | `src/interface/http/**/*.test.ts` | is the wire contract and the authz right? | supertest against `buildServer(deps)` + fakes   | ms      |
| 5 Component     | `web/src/**/*.test.tsx`           | does the UI behave?                       | Testing Library + fake `Api`                    | ms      |
| 6 E2E           | `tests/e2e/**/*.spec.ts`          | does the journey work for real?           | none — real server, real SQLite, real browsers  | seconds |

Rings 1–5 run under vitest (projects `server` = node, `web` = jsdom). Ring 6 runs under
Playwright and is deliberately outside the vitest include globs, so `npm run test:run`
never tries to execute a `.spec.ts` from `tests/e2e`.

| Ring | Put it here when…                                                                                                                                                                                                                                                                                                  | Do **not** put it here when…                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | a conditional, a calculation, a status transition, a validation, an ordering: `photo.publish()` refusing an archived event, join-code alphabet, slug normalisation, quota arithmetic, moderation queue order, Ken Burns duration derived from the slide interval                                                   | the answer needs another object loaded, or any I/O. Needs a repository → ring 2. Needs `fs` → the rule is in the wrong layer                                                                          |
| 2    | objects are coordinated or side effects sequenced: upload writes the file _then_ inserts _then_ publishes on the bus; publish emits exactly one `photo.published`; a cross-event lookup returns `photo.notFound`                                                                                                   | what you actually doubt is the SQL, the `sharp` pipeline, or a status code. A ring-2 test asserting `409` pins the wrong layer — the use case returns a `Result`, and `presenters/send.ts` maps it    |
| 3    | the code touches SQLite, `fs`, `sharp`, `bcrypt` or HMAC: migrations applying in order, `ON DELETE CASCADE` clearing an event's photos, magic-byte detection, EXIF stripped and orientation baked, content-addressed paths, token signatures                                                                       | you are re-testing a business rule through the adapter. Assert port behaviour (`totalBytes` sums one event); leave the quota arithmetic in ring 1                                                     |
| 4    | the subject is a status code, header, cookie flag, zod rejection, error code, rate limit, or authorization decision: `401` with no session, `404` for a moderator of another event, `403` for a guest token on a moderation route, `400` + `request.invalid`, `413` on quota, `429`, `404` for media across events | you are walking a multi-step flow. Supertest _can_ express "upload then moderate then list", but a ring-4 test exercises **one** request; the flow belongs in ring 2 (cheaper) or ring 6 (honest)     |
| 5    | the subject is what a user sees, clicks or is told: the upload queue reporting each file `done`, a retry after a dropped network without losing the file, the four states every screen needs (loading, empty, error, populated), keyboard operability                                                              | you would assert a business rule ("is this photo publishable") — a server decision; the component renders what the DTO says. Never real network: inject the fake transport, never mock `global.fetch` |
| 6    | the test crosses surfaces (guest phone → host desktop → projector) or exercises what only real infrastructure can break: a real multipart upload through `sharp`, EXIF orientation visible in rendered pixel dimensions, SSE propagation with no reload, media authorization on real bytes                         | a cheaper ring can catch it. A ring-6 test for a validation message is CI seconds buying nothing                                                                                                      |

When a bug escapes, the regression test goes in **the cheapest ring that would have
caught it** — plus ring 6 only if the leak was in the wiring between rings.

### The shared helpers of rings 4 and 5

**Ring 4 sends its requests through `src/interface/http/testing/request.ts`, never through
`supertest` directly.** `import request from '../testing/request'` (the relative path from the
test's folder) has the API of `supertest`: `request(app)`, `request.agent(app)`, the `Test` and
`Response` types. The difference is that the first request made against an Express app starts one
listening server, every later request of the file reuses it, and the file's `afterAll` closes it; the
requests also share one keep-alive `http.Agent`. A bare `supertest(app)` binds a fresh ephemeral port
per request, and on Windows every closed socket sits in TIME_WAIT for two minutes, so a full run
exhausted the 16 384-port range (`listen EADDRINUSE`, a thousand unrelated tests red) while Linux CI
never noticed. `src/interface/http/testing/supertestGuard.test.ts` fails on any file under `src/`
that imports `supertest` for its value (a type-only import is allowed); every test goes through the helper and the guard accepts no exception.

**Ring 5 starts from `web/src/testing/setup.ts`** (the vitest `web` project's `setupFiles`), which
does three things so no test has to:

- `configure({ asyncUtilTimeout: 5_000 })`: `findBy*` and `waitFor` wait up to 5 s instead of
  Testing Library's 1 s, because the first test of a cold worker pays to import a `lazy()` page chunk
  and a passing test could exceed 1 s. A passing wait still returns at once; a real failure still
  reports Testing Library's own message, inside the 10 s `testTimeout`.
- After every test: `cleanup()`, `vi.restoreAllMocks()`, and a clear of **both** `localStorage` and
  `sessionStorage` (jsdom keeps one of each per file, and the guest session and the stale-bundle
  marker live in `sessionStorage`, so a test would otherwise find the previous test's visitor).
- The stand-ins for browser APIs jsdom lacks (`matchMedia`, object URLs, `IntersectionObserver`, …).

Beside it, `web/src/testing/` holds the doubles a component or hook test reuses instead of writing its
own: `FakeEventSource` (a controllable `EventSource`: `vi.stubGlobal('EventSource', FakeEventSource)`,
`FakeEventSource.reset()` first, then `latest()` and the `emit*` helpers), `deferred()` (a promise the
test settles by hand, to hold a request open at the moment under test), and `flushPromises()` (an async
`act` that lets in-flight promises finish, so "nothing happened" is asserted after settling and not
after a real sleep), and `useFakeDevice({ kind: 'iphone' | 'android' | 'desktop' })` (a phone or a
laptop as far as the save button can tell: `navigator.share` and `canShare`, the user agent, the
pointer, and the download manager, each put back by `restore()` in the test's `afterEach`; what it
cannot stand in for is a real share sheet, see "Appareils réels" in §9).

---

## 3. Fakes, not mocks

`src/application/testing/` holds a real in-memory implementation of every
port. They are production-quality code, and they are verified by the same contract
suites as the SQLite adapters (§4).

| Fake                       | Behaviour that has to be real                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `FakeEventRepository`      | slug and join-code uniqueness, exactly as the SQLite unique indexes enforce                                                |
| `FakePhotoRepository`      | keyed by `${eventId}:${photoId}`; `list` filters by `eventId` and sorts newest first                                       |
| `FakeGuestRepository`      | a device token belongs to one event and resolves in no other; `photoCount` is derived from the photo fake it is handed     |
| `FakeUserRepository`       | accounts found by id or by normalised email, with the credentials epoch and the sign-in committed by one conditional write |
| `FakeMembershipRepository` | per-event role membership, so "moderator" is never global                                                                  |
| `InMemoryMediaStore`       | byte buffers copied in and out, reports real sizes; held to `mediaStoreContract`                                           |
| `FakeImageProcessor`       | deterministic metadata, simulates rotation and failure on demand; `calls` records the order of `probe` and `render`        |
| `FakeContentHasher`        | a deterministic 64-character digest the domain accepts as a `ContentHash`; `returnGarbage()` is the broken adapter         |
| `FakeGuestTokenService`    | `token\|<event>\|<guest>\|<ms>`: verifies, is malformed, or is past 36 hours (the real limit) or dated in the future       |
| `FakeArchiveWriter`        | records each entry and the bytes pulled from it; can emit a zip header and the content, or fail on the first entry         |
| `CountingClientRepository` | `FakeClientRepository` that counts `contextForEvent`, so "never reads the client" is a number                              |
| `FakeClock`                | `now()`, `advance(ms)`                                                                                                     |
| `SequentialIdGenerator`    | one counter per kind: `event-1`, `photo-1`, `photo-2`, `guest-1`, … so assertions are readable                             |
| `RecordingEventBus`        | `published: DomainEvent[]`                                                                                                 |
| `FakePasswordHasher`       | `hash:<password>` — no bcrypt cost in ring 2 or ring 4                                                                     |

### Why the key shape is load-bearing

A stub that returns what it was told cannot fail a tenant test. Neither can a fake with
the wrong key:

```ts
// WRONG — this fake makes a cross-tenant bug pass.
private readonly rows = new Map<PhotoId, Photo>()
async findById(_eventId: EventId, photoId: PhotoId) {
  return this.rows.get(photoId) ?? null                    // eventId ignored
}

// RIGHT — src/application/testing/fakePhotoRepository.ts
private readonly rows = new Map<string, Photo>()
private key(eventId: EventId, photoId: PhotoId) { return `${eventId}:${photoId}` }
async findById(eventId: EventId, photoId: PhotoId) {
  return this.rows.get(this.key(eventId, photoId)) ?? null
}
```

With the first map, a use case that calls `photos.findById(photoId)` — dropping the
scope — still returns the photo, so the test named _cannot publish a photo that belongs
to another event_ goes **green while the product is broken**. With the composite key,
`findById('wedding', 'p1')` genuinely misses a row stored as `gala:p1`, which is exactly
what SQLite does with `WHERE event_id = ? AND id = ?`. The same reasoning covers `list`
(filters by `eventId`) and `totalBytes` (sums one event): a quota that counted every
tenant's bytes fails a ring-2 test instead of surfacing at someone's wedding.

### The rules

- `vi.mock` of an **internal** module is banned: it couples the test to import structure,
  so it breaks on a rename and survives a behaviour change — exactly backwards. 1.0's
  untestability had one root cause, the module-level mutable `export let db` in
  `src/database.ts`; mocking that module would have preserved the defect, not removed it.
- `vi.mock` of a **third-party** module with no seam is acceptable, with a comment
  saying why no port was possible.
- Never assert that a spy was called. Assert the resulting state: repository content,
  `bus.published`, the response body, the rendered DOM.
- One fake used by fifty tests has one place to fix. Per-test stubs drift, and drifted
  stubs lie.

---

## 3b. The wire contract has two parties, so something has to compare them

Every response shape is declared **twice**: `src/interface/http/presenters/dto.ts` for
the server and `web/src/lib/api/dto/` (one file per audience, re-exported by the barrel `dto.ts`) for the client. The client asserts its declared
shape onto whatever JSON arrives, so when the two disagree both sides still typecheck
and nothing fails until a person reads the result.

That is not hypothetical. The server sent
`{id, status, thumbUrl, displayUrl, hasCaption, createdAt}` for a moderation row while
the client read `width`, `height`, `caption`, `authorName` and `byteSize` as well.
Every moderation card in a real event rendered **"par undefined"** and
**"undefined × undefined pixels"** — to hosts, in production, with a fully green suite
behind it. It was caught by an end-to-end test looking at rendered French text, which is
the most expensive place in the pyramid to find a missing field.

`src/interface/http/presenters/dtoContract.test.ts` is the cheap place. It parses both
declarations with the TypeScript compiler API and compares them field by field, in
about 300 ms, naming the field that drifted. Four rules:

| Rule                                          | Why                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Every client shape pairs with a server one    | an unpaired shape is silently skipped by everything below                                                                       |
| The server sends every field the client reads | the direction that renders `undefined` to a user, and the one that shipped                                                      |
| The server sends nothing the client ignores   | an unread field is a missed feature or dead weight; `UNREAD_BY_CLIENT` records the ones that are deliberate, with a reason each |
| Paired fields agree on type                   | catches `string` where the client expects `string \| null`                                                                      |

Pairing is by convention — the client drops the `Dto` suffix on envelopes and keeps it
on nested items — with a short `RENAMES` map for the places the two sides chose
different words. A rename is exactly how the moderation drift hid, so keep that map
small and read it when it grows.

There is a fifth rule with no client side: **no server DTO may go unreferenced**. A
declaration nobody uses is a declaration nobody maintains, and that is how two
near-identical moderation rows came to exist with the client paired against the wrong
one.

**Why source text and not a shared type.** Sharing one declaration is the obvious
alternative and is deliberately unavailable: `web` and `src` are separate tsconfig
projects, and the architecture rule forbids `web` importing from `src`. Trading an
enforced boundary for a de-duplicated type is a bad deal, so the duplication stays and
this test carries its cost.

**What it does not catch**, stated plainly because a guard with unknown blind spots is
trusted too much:

- **A presenter that declares a field and never populates it.** The types agree while
  the value is `null` at runtime — which is exactly how the wall's hardcoded
  `authorName: null` survived, since the declaration was right all along. Ring 4 and
  ring 6 cover that.
- **Semantic drift.** `createdAt: string` on both sides says nothing about ISO-8601
  versus epoch milliseconds.
- **Route-level drift.** Nothing here checks that an endpoint returns the DTO the
  client's method expects; that pairing lives in `client.ts` and `routes/*.ts`.
- **A shape declared outside the two `dto.ts` files.** It is invisible to the rules
  above, which is how the three invitation shapes went uncompared until they moved in.
  Declare every response shape in `dto.ts`, on both sides. Two kinds are still outside:
  the error envelope, and the anonymous `{ items: ... }` envelopes written inline.
- **A type alias's body, and a member-level `readonly`.** Only interfaces are compared,
  and a `readonly` on a field itself is not part of the text compared.

A related habit worth keeping: prefer `sendJson<SomeResponseDto>(...)` over bare
`sendJson(...)` when the handler builds an object literal. Without the type parameter
nothing ties the response to its DTO, which is how `GuestListResponseDto` came to be
declared, correct, and referenced by nothing.

## 4. Shared port contract suites

A contract suite is a `describe` block parameterised by a factory, exported from
`src/application/testing/contracts/`, and **run against every
implementation of the port**.

```ts
// src/application/testing/contracts/photoRepositoryContract.ts
export const photoRepositoryContract = (
  name: string,
  makeSubject: () => Promise<{ repo: PhotoRepository; dispose?: () => Promise<void> }>,
) => {
  describe(`PhotoRepository contract: ${name}`, () => {
    it('returns null for a photo that belongs to another event', async () => {
      /* … */
    })
    it('lists newest first', async () => {
      /* … */
    })
    it('filters by status', async () => {
      /* … */
    })
    it('sums bytes for one event only', async () => {
      /* … */
    })
    it('is idempotent on delete', async () => {
      /* … */
    })
  })
}
```

```ts
// src/infrastructure/db/sqlitePhotoRepository.test.ts   (ring 3)
photoRepositoryContract('sqlite', async () => {
  const db = new Database(':memory:') // migrated, pragmas set
  return { repo: new SqlitePhotoRepository(db), dispose: async () => db.close() }
})

// src/application/testing/fakePhotoRepository.test.ts    (ring 2 support)
photoRepositoryContract('fake', async () => ({ repo: new FakePhotoRepository() }))
```

Why both must run it: every ring-2 test is an argument of the form "the use case behaves
correctly **against this fake**", and that argument is worth nothing unless the fake
behaves like SQLite. The contract suite is the only thing holding the two together — a
fake that sorted oldest-first would otherwise make a dozen moderation-queue tests pass
and let the queue arrive backwards in production.

A contract suite may use **only the port's own methods** — no SQL, no peeking inside the
fake's `Map`; if it needs implementation knowledge it is not a contract. It cleans up
through `dispose?()` so the SQLite variant closes its connection, and it takes time and
ids from parameters or seeded builders, never from the ambient clock.

**Rule: a new port method requires a new contract case, in the same commit.** Adding
`findByContentHash(eventId, hash)` to `PhotoRepository` without one lets the fake and
the adapter disagree from day one, and that disagreement surfaces as a duplicate photo
on a wall rather than as a red test. The suites are the files of
`src/application/testing/contracts/` — the repositories, `MediaStore` (run on the filesystem
store and on `InMemoryMediaStore`), `EventBus` (on the in-memory bus and on
`RecordingEventBus`), `Mailer`, `SecretTokens`, `GallerySigner` and the rest of that folder —
each run for its adapter and for its fake. Where the two disagreed, the adapter's behaviour
became the contract and the fake followed. `Clock` and `IdGenerator` are exempt: there is no
behaviour there worth pinning. `ContentHasher` has a fake and an adapter and no suite yet.

---

## 5. Builders

`src/application/testing/builders.ts` exports `anEvent()`, `aPhoto()`,
`aGuest()`, `aUser()`. Sensible defaults, partial override, plain strings branded
internally so tests stay readable.

```ts
const photo = aPhoto({ eventId: 'mariage', status: 'pending', byteSize: 2_400_000 })
```

**Specify only the field under test.** Two reasons. First, a test that sets fourteen
fields hides its own point: the reader cannot tell which value the assertion depends on,
so the next person changes the wrong one. Second, when a required field is added later —
`quotaBytes` on `Event`, `contentHash` on `Photo` — the new default lands in **one**
file. Tests built from object literals break in ninety files at once, and the usual
response to ninety broken files is `as any`, which is banned (CLAUDE.md §3.7) precisely
because it would hide the missing field.

Builders return **domain entities**, not rows. A test needing a persisted row goes
through the repository (`photos.seed(aPhoto(...))` for the fake, `repo.save(...)` for
SQLite), so row shape stays the adapter's business.

---

## 6. Determinism

A flaky test is worse than no test: it trains the team to re-run CI. Every source of
non-determinism is closed at the seam.

| Source          | Closed by                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Wall-clock time | `Clock` port; `FakeClock(new Date('2026-06-20T21:00:00Z'))`, `advance(ms)`                          |
| Ids             | `IdGenerator` port; `SequentialIdGenerator` → `photo-1`, `photo-2`, …                               |
| Filesystem      | `await mkdtemp(join(tmpdir(), 'eventslide-'))` per test, removed in `afterEach`                     |
| Module state    | nothing is constructed at import time; `src/main/container.ts` and the test harness build the world |
| Timers in UI    | `vi.useFakeTimers()` + `advanceTimersByTimeAsync`                                                   |
| bcrypt cost     | `FakePasswordHasher` in rings 2/4; real cost 12 only in the bcrypt adapter's own ring-3 test        |
| Secrets         | fixed `SESSION_SECRET` / `GUEST_TOKEN_SECRET` in the test env, so HMAC output is stable             |

```ts
// ring 3: a per-test media root, so two tests can never see each other's bytes
let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'eventslide-media-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})
```

```tsx
// ring 5: the slideshow advances on an interval — drive it, never wait for it
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('advances to the next slide after the configured interval', async () => {
  renderWithProviders(<DisplayWall slug="demo" intervalMs={10_000} />, { transport })
  await vi.advanceTimersByTimeAsync(10_000)
  expect(screen.getByTestId('wall-slide')).toHaveAttribute('data-index', '1')
})
```

With fake timers installed, `userEvent` must be told about them —
`userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` — or its internal waits
never resolve and the test times out looking like a product bug.

**`Date.now()`, `new Date()`, and `Math.random()` are banned in code under test** —
`src/domain` and `src/application`. The adapters behind a port may read them, which is
what an adapter is for: `src/infrastructure/time/systemClock.ts` and the id generator in
`src/infrastructure/crypto/` are the two that hand time and randomness to everything
inward, and the composition root, the scripts and the tests are not held to the ban either.
This is an eslint rule (`no-restricted-syntax` in those two layers' blocks), not a
convention, because the failure mode is a suite that passes for a year and then fails at
23:59 UTC or on a leap day; `scripts/lintBoundaries.test.ts` pins where it applies.

No test depends on another test's state: `beforeEach` builds a fresh world, every time.
There is no shared module-level `db` any more — that single 1.0 global is why 1.0 had no
tests at all.

---

## 7. A test that fails for exactly one reason

**Bad** — this is the shape to recognise and reject:

```ts
it('moderation works', async () => {
  const event = anEvent({
    id: 'e1',
    slug: 'mariage',
    name: 'Camille & Sacha',
    joinCode: 'ABC123',
    status: 'live',
    quotaBytes: 5_000_000 /* …9 more fields… */,
  })
  const spy = vi.spyOn(photos, 'save') // mechanics
  await request(harness.app) // act 1
    .post('/api/events/mariage/photos')
    .set('Cookie', `${GUEST_COOKIE}=${harness.issueGuestToken(event.id, GUEST)}`)
    .attach('photos', jpeg)
  const res = await moderator // act 2
    .patch(`/api/events/mariage/photos/${PHOTO}/status`)
    .send({ decision: 'publish' })
  expect(res.status).toBe(200)
  expect(spy).toHaveBeenCalled()
  expect(photos.ofEvent(event.id)).toHaveLength(1)
  expect(res.body.message).toBe('Photo publiée') // French UI copy
})
```

Five distinct failures of diagnosis: the name says nothing, so a red run tells you only
that "moderation" is broken; two acts mean the failure could be in either of them; the
spy is green even if nothing was stored; `200` contradicts the documented `204`, so the
test pins the wrong contract; and the message assertion breaks on a copy edit in
`web/src/lib/i18n/` that changed no behaviour at all.

**Good** — one rule, one act, observable assertions:

```ts
it('refuses an upload once the event byte quota is reached', async () => {
  const event = anEvent({ slug: 'mariage', quotaBytes: 1_000 })
  photos.seed(aPhoto({ eventId: event.id, byteSize: 1_000 }))

  const result = await uploadPhotos({ eventId: event.id, files: [aFile({ bytes: 1 })] })

  expect(!result.ok && result.error.code).toBe('event.quotaExceeded')
  expect(media.size()).toBe(1) // nothing was written for the refused file
})
```

The mechanics:

- **The name is the requirement**, not the mechanics. If it needs "and" twice, it is
  two tests.
- **Arrange / act / assert, blank-line separated, exactly one act.**
- **Assert observable behaviour**: return value, repository content, `bus.published`,
  rendered DOM, response status. Never that a private helper ran.
- **Assert error codes, never messages.** `event.quotaExceeded` is the stable contract;
  messages are French UI copy.
- **Assert the negative too** — here, that no bytes leaked into the media store. The 1.0
  "`sharp` fails after the insert" defect was exactly a missing negative assertion.
- **No logic in a test.** `it.each` over cases is fine; an `if` is not — a branch means
  one path is never exercised and nobody knows which.
- **Watch it fail first.** Break the guard, check the failure names the right rule,
  restore. A test never seen red is an assumption.

---

## 8. Security invariants get named tests

These are never folded into a happy path, and never asserted only as a side effect.
Each has its own `it`, named after the attack it refuses.

| Invariant                                                                                                                                                                                                                             | Rings                           | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every event-scoped repository method misses across events                                                                                                                                                                             | 3                               | contract suites, run for SQLite and the fake                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Every event-scoped route refuses another event's data                                                                                                                                                                                 | 4                               | `src/interface/http/**/*.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A guest token grants upload to exactly one event and nothing else                                                                                                                                                                     | 4, 6                            | route tests + `tests/e2e/security/tenant-isolation.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A moderator of event A is refused (404) on event B                                                                                                                                                                                    | 4, 6                            | route tests + `tests/e2e/security/tenant-isolation.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A guest cannot delete someone else's photo, nor their own past the grace window                                                                                                                                                       | 2, 4                            | use case + route tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Magic bytes reject a renamed `.php`, an `.svg`, and a JPEG/HTML polyglot                                                                                                                                                              | 3, 6                            | `src/infrastructure/media/magicBytes.test.ts`, `sharpImageProcessor.test.ts` and `tests/e2e/security/tenant-isolation.spec.ts` (an SVG sent as a JPEG)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Oversize files and pixel bombs are rejected **before** decode                                                                                                                                                                         | 3, 4                            | byte limit and declared-dimension checks, asserted as rejection without a `sharp` decode                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stored output carries no EXIF GPS and no device serial                                                                                                                                                                                | 3, 6                            | sharp pipeline test reads the stored file back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A quota-full event stops accepting uploads instead of filling the disk                                                                                                                                                                | 1, 2, 4, 6                      | quota arithmetic, use case, `413`, e2e                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The session id changes on login (fixation)                                                                                                                                                                                            | 4                               | login route test compares the `Set-Cookie` session id before and after                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A disabled account holds no authority anywhere, on the next request                                                                                                                                                                   | 2, 3, 4, 6                      | `membershipRepositoryContract` and `userRepositoryContract` run the rule against the fake **and** SQLite, which is the only thing keeping the two honest about a join the fake has to simulate; `registerModerator.test.ts` holds the escalation (a disabled owner writing an invitation); `authz.test.ts` holds the 404 and the 401, and that the disabled member's refusal is byte for byte the stranger's; `tenant-isolation.spec.ts` switches the account off in the running server's own database                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A host session ends at an absolute age, however busy it has been                                                                                                                                                                      | 4                               | `authz.test.ts` drives `FakeClock` past the cap, and asserts the cap is **not** pushed forward by use — which is the whole difference from the idle timeout that made this window unbounded                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| An unconfigured boot is refused, never quietly relaxed                                                                                                                                                                                | 3                               | `env.test.ts` — an environment naming no `NODE_ENV` is production, and its refusal names both secrets; two development boots never share a secret, so no constant can come back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Media URLs from event A return 404 for a session on event B                                                                                                                                                                           | 4, 6                            | media controller test — the reason media is never `express.static`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Public write endpoints return 429 when rate-limited                                                                                                                                                                                   | 4                               | rate-limit middleware test with a low configured limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `e2e_interval` / `e2e_transition` are ignored unless `E2E_HOOKS=1`                                                                                                                                                                    | 4                               | asserts the test hooks cannot be driven in production                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A co-host holds the host console and the five owner-only doors stay closed to them; a moderator holds only `moderate`                                                                                                                 | 1, 3, 4                         | `eventRole.test.ts` (the capability table, cell by cell); `eventRoleMatrix.container.test.ts` reads the capability off **every** mounted route and fails on a host route that declares none, or on a refusal table that drifts from the written one; `coHost` cases in `eventRoutes.test.ts` (403 and `required`); the use-case tests for the doors inside shared routes (`updateEventSettings` retention, `changeEventStatus` archive, `removeMember`, `registerModerator`, `previewInvitation`); `hostConsoleContract.test.ts` pins the console's copy of the table; `co-host.spec.ts` and `co-host-forbidden.spec.ts` at ring 6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The box's operator holds nothing inside an event they are not a member of                                                                                                                                                             | 4, 6                            | `siteOperatorScope.test.ts` sweeps **every** route off the assembled server, once in each `SITE_ADMIN` mode — not the ones spelling `:eventSlug` — and asserts no refusal came from the CSRF gate ahead of it, which is what made the mutating half of the sweep vacuous. On every route `siteRoutes` does not carry — swept, `PUBLIC_ROUTES` and `NOT_EVENT_SCOPED` alike, a table no list can subtract from — the operator must get the status and error code a signed-in account with site role `none` and no membership gets, because a `requireOperator` route listed in `NOT_EVENT_SCOPED` satisfied that list's only check (not `event.notFound`) while answering the operator a client's queue; a named case holds that the comparison covers every exempted route, and each comparison reads both accounts’ site role and standing back on the servers that answered, so it cannot compare one account with itself. Every route with a request body is sent a minimal valid one from a `BODIES` table, and a `request.invalid` from both sides, or a 401 from both on a route not named in `GUEST_SESSION_ROUTES` (the `requireGuest` routes, which no site role can stand in for), fails the case instead of passing it, so the comparison cannot hold on a route while comparing nothing; both callers reaching an unwired use case are compared only that far; `authz.test.ts` adds a `CallLog` assertion that `requireCapability` never even asks for a site role; `tenant-isolation.spec.ts` carries the end-to-end half, reading the operator's role out of the running server's database so the premise is checked rather than assumed |
| Site administration is operator-only when `SITE_ADMIN=on`, an unknown route when off, and no other router may claim `/api/site` or `/api/site/*`                                                                                      | 4 (6 pending)                   | `siteAdminMode.test.ts` drives both modes on paths no route claims, with every method: off, byte for byte what an unknown route answers; on, `401` / `403` from the gate itself, and `500` rather than a fall-through when the role cannot be read. `container.test.ts` holds that the parsed switch reaches `buildServer`, and that both modes apply every migration. A structural case in `siteOperatorScope.test.ts` walks the assembled server in both modes and fails on any route at `/api/site` or `/api/site/*` that another router declares — the `/api//site/x` request that mount order cannot catch. Its walk refuses to guess: a route path that is anything but literal segments and `:parameters`, a middleware mounted at a path inside a router, or a sub-app makes it fail loudly rather than pass on a shape it cannot place. Its `OPERATOR_ROUTES` list is checked per mode. Ring 6 is pending: the e2e mode matrix of roadmap §10.9                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A new client gets the box's `NEW_CLIENT_*` ceilings; the boot refuses them without `SITE_ADMIN=on`                                                                                                                                    | 1, 2, 3                         | `env.test.ts` (a hostile table per variable, the refusal found from `env.ts`, the quota against `MAX_EVENT_QUOTA_BYTES`, a misspelt name); `newClientCeilings.test.ts`; `provisionClientOwner.test.ts` (the ceilings it starts with; `client.created` written before the invitation); `container.test.ts` (the real table and audit log)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /api/site/client-defaults` is the operator's alone and says the seven ceilings, nothing else                                                                                                                                     | 4                               | `siteClientDefaults.test.ts` (401, 403, second factor, password-change gate, exact body, `no-store`); `siteOperatorScope.test.ts` sweeps it in both modes; `container.test.ts` reads it through the real session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Every `/api/site` route answers an anonymous caller 401, an ordinary account 403, an operator who has not passed the second factor 403, and a write with no fresh step-up 403 before its body is read                                 | 4                               | `siteRoutes.test.ts`: one table of every route, held equal to the route table, with seven cases per read and nine per write (`SITE_ADMIN=off`, anonymous, ordinary account, switched-off operator, no factor, entitled; for a write also no step-up, lapsed step-up, exactly five minutes); `siteOperatorScope.test.ts` lists every route in `OPERATOR_ROUTES`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| No answer of any `/api/site` route carries content (a photograph, caption, guest name, event name, slug, join code, prompt, display name, hash, contact address or token), and none carries a token or a link where a mailer delivers | 4 (over SQLite)                 | `siteRoutes.contentFree.test.ts`: a world planted in every place content is kept, every mounted route called, every answer swept by value and by shape, refusals included; the table of calls is held equal to the route table                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The operator, and an account it invited without an owner's approval, are told what a stranger is told by every event route, after every mutation                                                                                      | 4 (over SQLite)                 | `siteRoutes.escalation.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A change of a client's ceilings carries a mandatory reason, which is the only free text the audit log holds, is bounded, is never echoed and is not shown to the client                                                               | 1, 2, 4                         | `auditReason.test.ts`, `auditDetails.test.ts` and `auditAction.test.ts` (exactly one declaration uses the kind), `setClientCeilings.test.ts`, `siteRoutes.clients.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The operator's read model is scoped by the client in the path, and a cursor tells nothing about another client's event                                                                                                                | 3, 4                            | `siteOverviewContract.ts`, `siteRoutes.reads.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The owner's approval of an operator's reset request is the client's consent: an owner of the client, not an operator, not the account itself                                                                                          | 2, 4                            | `approvePasswordReset.test.ts`, `siteRoutes.guard.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A suspended client is the same 404 as an unknown one on every public surface, its members read and cannot write, it creates and approves nothing, and an open feed is closed at the next beat                                         | 1, 2, 4 (over SQLite)           | `eventClientStanding.test.ts`, `suspension.test.ts`, `createEvent.test.ts`, `operatorGuard.test.ts`, `suspendedClientWrites.test.ts`, `streamRoutes.test.ts`, `src/main/suspension.container.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| An operator's account is never switched off or deleted from the API, an account that owns an event or wrote media is not deleted, and an act on an account writes one line per client                                                 | 2, 4                            | `disableAccount.test.ts`, `enableAccount.test.ts`, `deleteAccount.test.ts`, `siteRoutes.accounts.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Exactly two use cases delete an account, and a third that does is caught                                                                                                                                                              | script                          | `scripts/userDeletionScope.test.ts` (allow-list, exercised against a file outside it); `migrator.test.ts` holds that every foreign key at `users` is indexed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Offboarding closes, archives, freezes and dates the purge; the sweep then purges the albums and only then finalises, keeping the accounts that belong to anything else, and never an operator                                         | 1, 2, 3, 4 (over SQLite)        | `client.test.ts`, `offboardClient.test.ts`, `finalizeOffboardedClients.test.ts`, `clientRepositoryContract.ts`, `retentionSweeper.test.ts`, `src/main/offboarding.container.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A moderation feed ends at the first beat after its account is switched off or loses its place                                                                                                                                         | 4                               | `streamRoutes.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The operator's namespace is wired through the real composition root                                                                                                                                                                   | 4 (container)                   | `container.test.ts`: confirm, open a client, read it back, change a ceiling with a reason, read the log                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Only a client member or the operator may create an event under `EVENT_CREATION=clientMembers`, and the boot refuses that policy without `SITE_ADMIN=on`                                                                               | 1, 2, 3, 4, 6                   | `env.test.ts` (the refusal names both variables); `createEvent.test.ts` (an invited moderator is refused, the operator is not, and the refusal comes before the name or the slug is read, so a stranger learns nothing); `eventRoutes.test.ts` (403 `event.creationNotAllowed`, 404 `client.notFound` for any client that is not the caller's); `container.test.ts` (the policy reaches the use case over the real adapters); `tenant-isolation.spec.ts` runs once per policy, the second under the `chromium-client-members` project                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| An event, its owner's membership and its client's creation counter are written in one transaction, and deleting an event never gives a per-period slot back                                                                           | 2, 3, 4                         | `eventRepositoryContract` (both adapters: nothing is left behind by a refusal or a clash, and create, delete, recreate is refused under `max_events_per_period=1`); `sqliteEventRepository.test.ts` (breaks the middle and the last statement and reads the rows left, and holds the write lock with a second connection); `createEvent.test.ts` and `eventRoutes.test.ts` (the same rule through the use case and the route)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| An operator cannot use an invitation or a reset to become a client (R1 to R6 of the operator guard)                                                                                                                                   | 1, 2, 3, 4                      | `operatorGuard.test.ts` (one `describe` per rule, through the real use cases); each use case's own file; `env.test.ts` (`OPERATOR_RESET_LINKS`); `clientRoutes.test.ts` (the owner's route, 401 / 403 / 404, and absent with `SITE_ADMIN=off`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The dashboard's `usedBytes` is the sum the upload paths enforce, pending clips included                                                                                                                                               | 3                               | `eventBytesSum.test.ts` holds the dashboard row, the photo admission, the clip admission and `totalBytes` to one number and to a hand-computed figure, over every clip status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A client's byte ceiling holds across **all its events**, in the same write transaction as the event's own quota — photographs, clips and the transcode worker alike                                                                   | 2, 3, 4, 6                      | `uploadPhotos.test.ts`, `uploadClip.test.ts`, `transcodeNextClip.test.ts` (at the limit accepted, one byte over refused, a neighbouring event counted, another client not, the replaced source credited at both levels); the `photoRepositoryContract` and `clipJobRepositoryContract` cases run against the fake **and** SQLite; `eventBytesSum.test.ts` holds the client sum to the per-event sums and to a hand-computed figure; `clipRoutes.test.ts` (413 `client.storageFull`); `ceilings.spec.ts` (two events of one client)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A client's event is made, edited and judged within the client's quota, retention and clip ceilings                                                                                                                                    | 1, 2, 4, 6                      | `clientCeilings.test.ts`, `event.test.ts` (`effectiveQuotaBytes`); `createEvent.test.ts` (reductions, and the refusal naming the smaller bound); `updateEventSettings.test.ts` (refusals, only of what the save changes, with the whole form re-sent); `eventRoutes.test.ts`; `ceilings.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A client's event cannot go live past `live_allowed` or `max_live_days` — by a click or by the schedule — and the sweep closes one whose window ran out                                                                                | 1, 2, 3, 4, 6                   | `event.test.ts` (`opened_at` stamped once; the boundary to the millisecond; `expireLiveWindow`); `changeEventStatus.test.ts`, `applyEventSchedules.test.ts`; `eventRepositoryContract` (`listLiveOfClients`); `eventRoutes.test.ts`; `container.test.ts`; `ceilings.spec.ts` (a reopening after the window; the real sweep)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| The purge honours a client's ceilings; a lowered ceiling is owed its notice; a reopening never pushes the purge back; and no `NULL` keeps an album for ever                                                                           | 1, 2, 3, 6                      | `purgeDeadline.test.ts`; `client.test.ts` (`retention_cap_since`); `purgeExpiredEvents.test.ts`; `eventRepositoryContract` runs **one table of scenarios through the fake, SQLite and `purgeDeadline`** to the millisecond; `env.test.ts`; `container.test.ts`; `ceilings.spec.ts` (the real purge)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| An event with no client behaves exactly as before: no ceiling is read and none applies                                                                                                                                                | 2, 4, 6                         | `clientContextOf.test.ts` (the clients are not read); the "an event with no client" block of each use case above; `ceilings.spec.ts` controls                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| No log line — the access log or any other — ever carries a gallery token, a join code, a slug, a caption, an email, a password or a cookie (P4-06)                                                                                    | 4                               | `testing/logCanary.ts`'s sweep calls **every** route `mountedRoutes` finds with all seven canaries in the path, the query, the headers and the body, and `logCanary.test.ts` captures every byte written on `process.stdout`, `console.*` and pino's own `fs.write`/`fs.writeSync` path (two independent pino instances: the app logger and `accessLog`'s own) and asserts none of them appear. `accessLog.test.ts` adds the focused case the sweep cannot localise as precisely: the route **pattern**, never the real path, and neither a request header nor a response one (`Set-Cookie` included) reaches the line at all                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Shutdown flips readiness, then drains SSE, then lets the server stop accepting connections — never a different order, and a stuck close still exits after the grace period (P4-06)                                                    | n/a (`src/main`, gate-excluded) | `shutdown.test.ts` calls `createShutdownHandler` directly with a `CallLog`-watched fake server and container (no real socket, no real signal, no real 15s wait) and asserts the recorded order; a fake-timers case proves the grace backstop still forces an exit when `server.close` never calls back. `container.test.ts` separately boots a real `createContainer` and drives `container.readiness.markShuttingDown()` against a real `/api/ready` request — the link `shutdown.test.ts`'s fakes cannot see, because `server.test.ts`'s own shutdown cases build their health checks through `buildServerHarness()`, a path that never calls `createContainer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A session that has not passed the operator's second factor reaches nothing under `/api/site`; a half-finished sign-in is no session at all                                                                                            | 4, 6                            | `middleware/secondFactorGates.test.ts`, `routes/secondFactorRoutes.test.ts`, `main/container.test.ts` (real stack), `tests/e2e/security/operator-second-factor.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The operator's console shows shapes and sizes and nothing a client or a guest made, asks for nothing outside `/api/site`, is offered on both flags and on neither alone, and asks for a confirmation once per write                   | 5, 6                            | `ClientsPage`, `ClientPage`, `AccountsPage` and `AuditPage` tests (planted slugs, captions and names never reach the DOM; no `img`, `video` or `canvas`; no method outside the operator's namespace is called), `siteConsole.router.test.tsx`, `StepUpProvider.test.tsx`, and `tests/e2e/journeys/operator-console.spec.ts`, which records every request the browser makes and sweeps the real page for a live event's slug, join code and name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A TOTP code is spent once, a recovery code is spent once, and the step only moves forward — decided by one statement                                                                                                                  | 1, 2, 3, 4                      | `domain/users/totp.test.ts`, `usecases/auth/verifySecondFactor.test.ts`, `secondFactorRepositoryContract` (fake and SQLite), `routes/secondFactorRoutes.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The TOTP engine yields the codes RFC 4226 and RFC 6238 publish; the secret is encrypted at rest and nothing opens a text it did not seal                                                                                              | 3                               | `crypto/nodeTotpEngine.test.ts`, `crypto/aesGcmMfaVault.test.ts`, `mfaVaultContract`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| No secret, code, recovery code, key or sealed text is ever written to a log                                                                                                                                                           | 4                               | `testing/secondFactorLogCanary.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Tenant isolation is asserted at **ring 3 and ring 4** because they fail differently:
ring 3 catches a repository method that forgot `AND event_id = ?`, ring 4 catches a
route that never passed the scope in. The magic-byte cases use **real bytes** — a file
starting `<?php`, an SVG with an inline `<script>`, a valid JPEG with HTML appended —
because a test that asserts on a MIME string re-creates the 1.0 defect it exists to
prevent.

### A passive scan of the running server (ZAP baseline, G7-03)

Every ring above runs code the repository wrote; none reads what a stranger's browser is
handed by the **built server in its production configuration** — the headers, the cookies,
the CSP, the cache directives, what a public JSON route says. `.github/workflows/zap-baseline.yml`
does. It builds the app, seeds the demo event on a throwaway database, starts the server with
`NODE_ENV=production` and `SITE_ADMIN=on`, and runs OWASP ZAP's baseline scan against it. The
guest, wall and about pages and the public API routes are handed to ZAP's spider through a
`sitemap.xml` written into that run's build output, because the web app is one `index.html`
with no link in it, and the run fails if the server's access log shows that ZAP did not
request them. **It covers** ZAP's passive rules over unauthenticated responses, and nothing
more: no attack payload is sent and nothing is signed in. So the host console (`/admin/**` is
the same page as every other) and the moderation routes are not requested at all, the
operator's namespace and the host's event list are asked once each and answer a stranger
`401`, the guest, gallery and session cookies are never issued, the DOM the app builds in a
browser is not scanned (no browser spider), and authorization and tenant isolation stay with
the named tests above. The scan runs over plain http, where ZAP's rules for HSTS, the Secure
flag and mixed content do nothing and report PASS: the workflow asserts the production
headers itself, with `curl`, before it scans. It runs on demand, on every `v*` tag pushed by a
person, weekly (ZAP's rules move under a fixed tree), and on any pull request that touches the
workflow or `.zap/`; it is not a required check. A WARN or a FAIL fails the job unless
`.zap/rules.tsv` says the behaviour is intended, with the reason and the section of
`docs/SECURITY.md` that states it: the file started with no exception, each line it holds
says why, and a real finding is never ignored to turn the job green, so while one is open the
job is red. The run's summary lists every alert with what the rules file makes of it. Nothing
opens a GitHub issue: a red run is seen on the Actions tab, and GitHub mails whoever last
edited the cron line. The report (HTML, JSON and Markdown) is the artifact
`zap-baseline-report-<attempt>` of the run, and `zap-baseline-server-<attempt>` holds the
server's log and the page list, for a scan that went wrong rather than amber.

---

## 9. End to end

Ring 6 exists for one question: **does a photo taken on a phone actually appear on the
projector?** That path crosses a mobile browser, a multipart upload, `sharp`, SQLite, a
moderation decision, an SSE frame, and a second browser context. Every cheaper ring
passes with that path broken.

**Belongs in e2e:** cross-surface journeys (guest upload → moderation → wall), EXIF
rotation asserted from rendered pixel dimensions, SSE arrival with no reload, real
multipart uploads, the security journeys above, the wall's visual layouts, axe checks.
**Does not belong:** validation messages, error copy, status-code matrices, anything a
supertest or Testing Library test can answer, and anything that needs a stubbed route —
if you are stubbing the network, you are in the wrong ring.

```
tests/e2e/
  fixtures/startTestApp.ts  a real server per worker: own port, own SQLite file,
                            own media root, all removed on dispose
  fixtures/app.ts           the Playwright fixtures, plus the three surfaces
                            (guest phone / host laptop / projector) as contexts
  fixtures/guest.ts         join-and-upload through the real pages
  fixtures/media.ts         generated JPEGs, including EXIF orientation 6 with GPS,
                            a pixel bomb, and a disguised script
  fixtures/operatorFactor.ts  an RFC 6238 authenticator that shares no line with the
                            product's, and the hosted instance's configuration
  journeys/    guest-upload, moderation, display-wall, operator-console
  security/    tenant-isolation, operator-second-factor
  a11y/        accessibility (axe + hand-asserted keyboard paths)
  visual/      display (tagged @visual, excluded from the default run)
```

- **Worker-scoped app fixture.** One server per Playwright worker, own port, own
  SQLite file and media root under the OS temp directory, both removed on dispose,
  dir — so workers cannot see each other's photos, which is what makes parallel workers
  safe. Never the dev database. Seed through the API or a seed script, never SQL in a
  spec: seeding via the public surface is itself a test.
- **Three browser contexts, one test.** `guest` (Pixel 7 / iPhone 14), `host` (desktop),
  `projector` (desktop). Separate contexts mean separate cookie jars — the only way to
  assert that a guest token does not grant host powers. Assert the **negative**: the wall
  stays empty until the host publishes; a test that checks only the happy ending passes
  with moderation entirely bypassed.
- **Selector priority.** `getByRole` / `getByLabel` / `getByText` first — user-visible,
  so it doubles as an accessibility assertion. `getByTestId` only where there is no
  accessible identity (a slide layer, upload queue rows). **Never** a CSS class or
  DOM-structure selector. `data-testid` values are contract; grep before renaming one.
- **A test that only passes on a retry fails the run.** CI keeps `retries: 2` so that a browser losing
  a frame does not block a pull request, but Playwright reports a pass-on-retry as "flaky" and exits 0,
  which hides it. `tests/e2e/reporters/failOnFlaky.ts` (a CI-only reporter in `playwright.config.ts`)
  turns that outcome into a failed run and lists the tests in the log and the job summary: fix the
  flake, do not re-run.
- **One exception: Firefox dying in the nightly run.** Playwright's Firefox now and then loses a page or closes
  altogether in the middle of a journey (26/12/2026, 02/01/2027). `fixtures/base.ts` notes it on the test (a
  `firefox-crash` annotation, from the browser's own events), and with `E2E_FIREFOX=full` `failOnFlaky` lists a test that
  failed for that reason only and then passed, without failing the run. A time-out, an assertion or a `500` still
  fails it, and so does a crash in `ci.yml` (every pull request) or one that comes back on every try. The Nightly keeps its report
  for seven days whatever the outcome. A page that keeps
  appearing in that list deserves a look: it may be what brings Firefox down.
- **How CI spreads the load.** The end-to-end shards start with the run: they wait for neither the lint nor
  the unit tests. The `e2e-shard` job in `.github/workflows/ci.yml` runs one runner per
  (project, shard): `webkit-mobile` in five shards (one worker per runner, because WebKit is the engine
  that starves under load), `chromium-designs-fit` and `chromium-desktop` in
  two, the other projects in one. The split is by test count, not by time: a spec whose tests cost far
  more than the others unbalances its project, and belongs in one of its own. `--shard=i/n` splits a project's tests deterministically (`fullyParallel`), so the shards
  partition it: nothing twice, nothing dropped. Check with
  `npx playwright test --list --project=<p> --shard=i/n` after changing a count, and change the count
  in both matrices of the workflow (`e2e-shard` and `e2e`). The required status checks keep their
  names, `End-to-end (<check>)`: that is the `e2e` job, which waits for every shard of the projects it
  `expects` and fails (never skips) unless all of them passed. `End-to-end (chromium-desktop)` answers for
  `chromium-designs-fit` too. `failOnFlaky` runs inside each shard.
- **`chromium-mobile` leaves out the specs that assert nothing on a phone** (`NO_PHONE_IN_IT` in
  `playwright.config.ts`): the wall and the host's laptop open at their own widths whatever the project,
  so it repeated `chromium-desktop` there. `webkit-mobile` still runs them all. A new spec runs
  everywhere until somebody has read it and listed it; `scripts/e2eProjects.test.ts` checks that the
  other two projects run what is listed.
- **At night, on `main`.** `ci.yml` has a schedule, so the whole suite runs every night whether or not
  something merged, and `nightly.yml` runs every journey on Firefox, of which a pull request runs the
  `@smoke` subset (locally: `E2E_FIREFOX=full npx playwright test --project=firefox-desktop`), and the web
  component tests with the clock 60 days ahead (`tools/shiftClock.mjs`), which finds a test holding a
  date about to expire before it turns every pull request red. Neither workflow gates
  anything; a red scheduled run is mailed to the maintainer by GitHub.
- **The `perf` project is the frame-rate check, alone.** `tests/e2e/perf/` holds the specs that read a
  frame rate off a running wall (`frame-budget.spec.ts`). They run in the `perf` project (Chromium,
  desktop viewport, `workers: 1`) and are ignored by every other project, so each runs exactly once and
  on a runner of its own: a frame rate taken beside another browser is a number about the neighbour.
  A spec that measures timing or cadence goes in that folder; one that merely waits for animation
  frames to settle does not. For a trustworthy number locally, run it by itself:
  `npm run test:e2e -- --project=perf`.
- **The `chromium-designs-fit` project holds the text-fit matrices.** `journeys/*-designs-fit*.spec.ts`
  check that no design cuts a text, over designs, languages, colours and words (about 270 tests, most of
  Chromium desktop's time). A font metric is the engine's own, so one project runs them, at the desktop
  viewport, and every other project ignores them: `npm run test:e2e -- --project=chromium-designs-fit`. Name a new spec
  of that kind `<what>-designs-fit.spec.ts` and it lands there.
- **The CI matrices are guarded.** `scripts/ciShards.test.ts` checks that the `e2e-shard` and `e2e` matrices of
  `ci.yml` carry the same projects and shard counts (shards numbered 1..n) and that every project of
  `playwright.config.ts` is in them: a project in neither is a project nothing gates.
- **Quarantine: a known flake leaves the gate and keeps running.** Tag the test in its title,
  `test('does the thing @quarantine', ...)` (a describe title works too). Every project of
  `playwright.config.ts` carries `grepInvert: /@quarantine/`, so the gating shards, the `e2e`
  aggregate and `npm run test:e2e` skip it, `firefox-desktop`'s `@smoke` subset included
  (`scripts/e2eQuarantine.test.ts` asks each project what it selects). The `quarantine` job of `ci.yml`
  (`E2E_QUARANTINE=only`, `continue-on-error`, in no required check) runs only those tests on the
  projects they belong to; locally, `E2E_QUARANTINE=only npx playwright test --project=<p>`. Policy:
  1. One open GitHub issue per quarantined test, labelled `flaky`, linked in a comment above the
     test with its date. No issue, no quarantine. Nothing is quarantined automatically.
  2. Quarantine is for a test whose failure is understood to be unrelated to the change in front
     of you and cannot be fixed in that pull request. Never to get green.
  3. Exit: fix it, then remove the tag in the same pull request once the `quarantine` job's
     flake-rate summary shows it clean (no `flaky`, no `failed`) over at least 20 runs on the
     projects it belongs to, or delete the test if it no longer earns its seconds. A test that stays
     quarantined for more than 30 days is reviewed at the next release: fix, delete, or say why not.
     No test is quarantined today.
- **Flake rate per test.** In CI the config also writes a JSON report under `playwright-json/`; every shard
  prints a table of its non-clean tests in the job summary and uploads the file
  (`playwright-json-<project>-<i>of<n>`, 30 days). `npx tsx scripts/flakeRate.ts [--all] [--summary <file>] <report.json>...`
  adds up any number of reports into `{passed, flaky, failed, rate}` per test (rate is
  `(flaky + failed) / runs`, flakiest first): `gh run download --pattern 'playwright-json-*'` over a
  few runs answers "what flaked this week".
- **A pull request that changes a spec repeats it.** The `repeat-changed-specs` job (pull requests
  only, not a required check) runs the changed `tests/e2e/**/*.spec.ts` with `--repeat-each=5
--retries=0` on `chromium-desktop`, `webkit-mobile` and, for the specs only they run, `chromium-offline`
  and `chromium-designs-fit`
  (`scripts/changedSpecs.ts` picks the files; `perf/` and `visual/` specs are left to their own jobs;
  no changed spec means the job passes after a note). It diffs against the pull request's own base,
  so a stacked pull request is compared with its parent. One failure in five is the finding. A spec
  that is a matrix of its own (`HEAVY_SPECS` in `scripts/changedSpecs.ts`, today
  `invite-designs-fit`) is too large to run five times in the step: it runs once, still with
  `--retries=0`.
- **The browsers run in the Playwright container.** The `e2e-shard`, `quarantine`, `repeat-changed-specs`
  and `visual` jobs run in `mcr.microsoft.com/playwright:v<version>-noble`, where `<version>` is the exact
  `@playwright/test` of `package-lock.json` (1.65.2 today). The image holds the browsers, their system
  packages and the fonts, so no job runs `apt`, `playwright install-deps` or `playwright install` any more and the
  runner's mirror and fonts stop being variables. The job sets `HOME=/root` (GitHub otherwise points it at
  `/github/home`, where Firefox will not start as root) and `--ipc=host` (Chromium's shared memory). `git` is in
  the image, which the full-history checkouts need; `setup-node` still pins Node 24 and `npm ci` still brings
  `ffmpeg-static`. `scripts/ciContainer.test.ts` fails when a job's tag is not the lockfile's version, so a
  Playwright bump in `package.json` is a red unit test until the five tags follow (four in `ci.yml`, one in `nightly.yml`), not a red browser launch on
  every shard. The `quality`, `image` and aggregate `e2e` jobs stay on the runner. The `visual` job keeps its own
  method (it renders both sides itself and never compares `tests/e2e/__screenshots__`, which stay the local
  loop's baselines, generated on the maintainer's machine), so the container changing font rendering cannot
  invalidate them; it runs `playwright install chromium` after each checkout as a guard for a merge base on
  another Playwright version, a no-op otherwise.
- **The same container, locally.** `npm run test:e2e:docker -- <playwright arguments>` runs the suite in that
  image (`npm run test:e2e:docker -- --project=webkit-mobile tests/e2e/journeys/guest-upload.spec.ts`). The
  checkout is mounted read-only and copied into the container; `node_modules` is a Linux install kept in the docker
  volume `eventslide-e2e-node-modules` (re-installed when `package-lock.json` or the Node version changes) and never touches the host's;
  the report, traces and JSON report come back under `playwright-report-docker/` (ignored by git).
  `scripts/e2eDocker.ts` builds the command and `scripts/e2eDocker.test.ts` pins it. It needs Docker; it is the way
  to reproduce a CI-only failure from Windows or macOS. It sets `CI=1`, so retries, `failOnFlaky` and the JSON report are
  those of CI.
- **A WebKit page may never receive its first answer, and the fixtures ask again.** The server sends
  `Cross-Origin-Opener-Policy: same-origin`, so the first document a blank page opens makes WebKit change web process;
  on Linux, under load, that handover sometimes cancels the navigation. The trace shows the document request with no
  response (status `-1`) while the server answered it in a millisecond, and `goto` waits for the test's timeout
  whatever its `waitUntil`. It is WebKit's defect ([bug 325840](https://bugs.webkit.org/show_bug.cgi?id=325840), not
  fixed in the build we run), not the page's. `tests/e2e/fixtures/webkitStall.ts` repeats that first `goto` once
  when nothing at all came back in eight seconds, says so in the log and in a `webkit-stall` annotation, and stops after
  three in one worker; the job summary lists them. A page that was answered and is slow or broken keeps its own failure. Delete it with the first Playwright whose WebKit has the fix.
- **A `500` fails the test that caused it.** Every page of every context is watched, and a `500` fails the test at its
  end even when the page recovered and every assertion passed. The other `5xx` are answers the server means. This and
  the retry above live in `tests/e2e/fixtures/base.ts`, which every `test` of the suite is built on: import `test` from
  the fixtures, never from `@playwright/test` (`scripts/e2eBase.test.ts` checks).
- **Timers of the wall are driven, not waited for.** The wall's slide clock, a guestbook card's stay and the like are
  `setTimeout`s, and a spec that waits "fifteen seconds for fifteen changes" measures its runner.
  `tests/e2e/fixtures/wallClock.ts` freezes `page.clock` before the page loads (`openWallFrozen`) and moves it one
  slide interval at a time (`slideChange`, `changeUntil`, `changeSlides`): the journey takes the same steps
  everywhere. It uses `fastForward`, not `runFor` (`runFor` replays the wall's animation-frame loops one by one, about
  two real seconds per fake second in WebKit). Used by `wall-guestbook.spec.ts` and `the slideshow advances and wraps`.
  Not used, on purpose: where the thing proved is a CSS animation, a frame rate (`perf/`), a pixel (`visual/`), the
  Ken Burns zoom (`display-wall.spec.ts`, driven through the animation itself) or two screens agreeing on the real
  clock (`mixed-wall.spec.ts`, `wall-portrait-fit.spec.ts`'s phase test): a fake clock would change what they prove.
- **`page.waitForTimeout()` is banned** and lint rejects it; use
  `await expect(locator).toBeVisible({ timeout: 10_000 })`. A fixed sleep in an
  SSE-driven app is both flaky and slow — the single largest source of e2e flake here.
- **Test hooks, gated.** The slideshow advances on a real interval, so specs drive it
  with `?e2e_interval=250&e2e_transition=0`. Those params are zod-parsed and honoured
  **only when `E2E_HOOKS=1`**, never set in production; a ring-4 test asserts they are
  ignored without it. `E2E_CLOCK_EPOCH` fixes the clock so relative times are stable.
- **Visual snapshots cover the wall layouts only** (`tests/e2e/visual/display.spec.ts`),
  where "looks right" _is_ the requirement. Admin screens are never snapshotted — they
  churn and teach nothing, and a snapshot that fails because a button moved four pixels
  gets updated without being read.

  They are tagged `@visual` and **excluded from `npm run test:e2e`**, which runs
  `--grep-invert @visual`. Two reasons, both practical:

  |                                  |                                                                                                                                                                                                           |
  | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | A baseline is platform-specific  | Font rasterisation differs between a Windows workstation and a Linux runner, so a baseline generated locally fails in CI and vice versa. Baselines must be produced on the platform that will check them. |
  | A missing baseline fails the run | Playwright treats an absent snapshot as a failure under `--forbid-only`/CI, so including these in the default job would keep it red until someone generated images on the right machine.                  |

  So: `npm run test:e2e:visual` runs them (one engine, `chromium-desktop`), and
  `npm run test:e2e:update-snapshots` regenerates the baselines. Run the update on the
  same platform as the checker, commit the images, and **read the diff** — an updated
  snapshot nobody looked at is a test that has been switched off.

- **A committed baseline rots silently, and one had.** The CI job compares nothing against
  these images: it renders its own before from the merge base and its own after from the
  head. So a committed image can stop matching what the source renders and no job goes red
  — only `npm run test:e2e:visual` on a workstation does, which is the loop these images
  exist for. Measured by re-rendering the committed set on unmodified `main`: the mosaic was
  208 146 px out (ratio 0.100), the themed mosaic 0.109 and the split 0.019, all of it the
  `--surface-scrim` raise from 0.55 to 0.83 in #58 — eleven commits after `wall-mosaic.png`
  was last written, and against a `display.spec.ts` comment claiming that raise "moved not
  one pixel of this suite". It moved a tenth of two of them. **A baseline nobody
  re-rendered is not evidence about today's source**, so regenerate the whole set when you
  regenerate any of it, and say in the pull request which moved and why.

- **A baseline pins every input that reaches its pixels**, and asserts the surface is in
  the state it pins before the shutter. Three of those inputs have cost red jobs here.

  **The shutter itself.** `animations: 'disabled'` calls `finish()` on every finite
  animation on the page, so a running animation is **fast-forwarded to its last frame**
  and left there for the rest of the test — and whether the captured pixels are the frame
  before or after that jump is a property of the machine, not of the wall.

  `wall-filmstrip.png` paid for that. The strip's drift is timed from
  `--wall-drift-duration`, which is the _slide interval_ and not `--wall-transition`, so
  the `transitionMs: 0` every other baseline relies on does not touch it; its end frame is
  a whole frame width of travel, 384px on a 1920 screen, with the first photograph pushed
  clean off the edge. The baseline was therefore one of two images 34% of the screen
  apart, and CI rendered one of them while a workstation rendered the other. Four pull
  requests that had not touched the wall went red on it.

  So a baseline **stops the thing it photographs**, and says so in an assertion: the
  filmstrip is taken on a wall whose clock is stopped (`e2e_interval=0`, which mounts no
  drift at all) and asserts `data-motion="still"` before the shot. A rule about motion
  that lives only in a comment is exactly the kind the mutation audit found surviving.
  What the animation itself does belongs one ring down, or in a journey assertion —
  the drift's presence, duration and anchoring are in `WallLayouts.test.tsx`, and the
  distance it travels is measured from bounding boxes in
  `tests/e2e/journeys/display-wall.spec.ts`.

  `wall-spotlight-bright.png` paid for it a second time, and the knob that fixed the
  filmstrip could not reach it. Ken Burns is timed from `kenBurnsDurationMs`, which the
  **server** computes as `interval + CROSSFADE_MS` — `e2e_interval` is read in the
  browser and never touches it, so the zoom ran for 8 800 ms whatever the URL said.
  Measured on that shot: 483 ms after the wall rendered the photograph's box was
  1607×1205, and one `animations: 'disabled'` took it to 1728×1296 — a 4:3 fixture on a
  16:9 screen, so only the left and right edges are on screen and the diff is two
  vertical bands with the caption plate untouched. The fix is the filmstrip's: a wall
  that is not advancing (`slideshow.intervalMs === 0` — one photograph, a paused host, a
  hidden tab) declares `data-motion="still"` and mounts no zoom, which is a product fix
  as much as a test one. The zoom was outliving the slide it is derived from on every
  event's first ten minutes, holding `scale(1.08)` until a second photograph arrived.

  **What the server minted.** `wall-polaroid.png` went red beside it with nothing
  animating at all. A print's tilt is a static transform hashed from its photo id, and
  under `E2E_HOOKS` ids come from `sequentialIdGenerator` — whose counter is per
  **process**, while the server is per Playwright **worker**. So how far the counter had
  run when a test seeded its album was decided by which other tests that worker took
  first, the three prints landed at different angles between two renders of one commit,
  and the diff was 0.02 of the screen against a budget of 0.01. The same counter prints
  the join code on every full-page wall shot. `freshServerTest` in
  `tests/e2e/fixtures/app.ts` is the answer: the `@visual` specs get a server nobody else
  has touched, so the event is always that server's first and the album is always
  photographs one to six.

  A fixture's promise is asserted rather than trusted, because "one server per test" is
  the kind of rule that lives in a comment and stops being true silently. `seedAlbum`
  checks the event's join code is `000001` — the first code a fresh generator mints — and
  the polaroid shot checks its three prints are photographs six, five and four. Swap
  `freshServerTest` back to the worker-scoped `test` and both fail by name, in the run that
  broke it, instead of the run after next failing on 60 000 pixels of tilt.

  **What looked unpinnable was a product bug.** The join card's QR was built in the
  browser from `window.location.origin` — the test server's ephemeral port — so no
  fixture could make two runs agree, and eight of the twelve baselines carried it.
  Measured by diffing two consecutive renders of one commit: 1 050–2 581 px a shot, ratio
  0.0005–0.0012, all of it inside `x 1485..1572, y 854..1005`, which is the join card and
  nothing else. **The four shots that came out at exactly zero are exactly the four that
  carry no card** — `wall-empty.png` and `wall-empty-themed.png` photograph one element
  and the card is its sibling, and `wall-spotlight-bright.png` and `wall-mosaic-themed.png`
  press Escape first. That is how the region was identified rather than guessed: the
  zeroes named it.

  Masking that rectangle would have worked and was the wrong answer. A mask stops a
  baseline seeing, permanently, and this rectangle is the one place on the wall where
  being wrong costs a guest their evening rather than the room some polish — trap 1 is
  what that looks like. The origin was unpinnable because the wall was asking the wrong
  question: `PUBLIC_URL` is the address a phone can reach, the host's own event page
  already built `joinUrl` from it, and the projector was the only surface printing the QR
  a guest actually scans and the only one inventing its own answer. On any reverse-proxied
  deployment that answer was wrong. The wall response carries `joinUrl` now; the visual
  fixture starts its servers with a fixed `PUBLIC_URL`, which is the configuration a
  proxied host already has rather than a state forged for a test; and the QR is compared
  pixel for pixel, which is what that region deserves.

- **Accessibility.** `@axe-core/playwright` over `/join/:code`, `/e/:slug/upload`,
  `/admin` and the moderation console, tags `wcag2a` + `wcag2aa`, failing on `serious`
  and `critical`. The projector page is exempt from contrast rules by design (a photo on
  black) but must still be keyboard-operable.
- **Flake policy: `retries: 2` in CI, `0` locally.** A test that needs a retry on your
  machine is broken. Causes, in frequency order: a missing auto-retrying assertion, a
  `waitForTimeout`, state shared between workers, an unseeded clock. Never `test.skip` a
  red e2e without an issue link and a comment saying what broke.

### Appareils réels

Some behaviour cannot be tested by any ring, because no automated browser has it. **Playwright's
WebKit does not emulate the iOS share sheet** (`navigator.share()` and its "Enregistrer
l'image" action), and neither Chromium nor jsdom has what decides where a downloaded file lands
on a phone. Those are measured by hand, on a real iPhone and a real Android phone, and the
result is written here. A claim about a device that is not in the table below is a claim from
memory: say so in the pull request that makes it.

**What the code does today, and what is measured.** `web/src/lib/saveStrategy.ts` opens the
share sheet only for a touch device with a coarse pointer, that can share a file, **and that is
made by Apple** (its one platform test, argued in the file). Everywhere else the save button
downloads. Its tests (ring 5, `web/src/lib/saveStrategy.test.ts` and
`web/src/features/guest-feed/components/SaveButton.test.tsx`) pin the decision with a fake
`navigator` (`web/src/testing/fakeDevice.ts`); the e2e journey `guest-save.spec.ts` reads the file
a Chromium phone downloads and, on `webkit-mobile`, only asserts that the button answers a tap.
What the sheet really offers is below.

**The protocol.** One run per device, on the app served over HTTPS from a real instance (a share
sheet and a download manager behave differently on `localhost`), with an event that holds at least
one photograph of someone else's, shot on that phone or sent from a phone, so that its size is a
real one. Write the date, the OS version and the browser version next to each result.

| #   | Measure                                            | How                                                                                                                                                              |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Where the file lands after one tap                 | Tap "Enregistrer". Photos, Files, Downloads or the gallery? How many gestures after the tap?                                                                     |
| 2   | "Enregistrer l'image" in the share sheet (iPhone)  | Is it in the first row of actions, or does it need a scroll? Same on iPadOS.                                                                                     |
| 3   | How long the gesture stays valid after a `fetch`   | iPhone, Wi-Fi throttled (Network Link Conditioner, "Very Bad Network"): the second tap state ("Appuyez pour l'enregistrer") must appear and then open the sheet. |
| 4   | The same photograph shared twice                   | Does the system save a second copy, ask, or refuse? What does the guest see?                                                                                     |
| 5   | Android Chrome: share sheet against download       | Question 13 of spec 24. Force the sheet on a build with the platform test removed and compare: gestures to reach the gallery, and whether the file shows there.  |
| 6   | A messaging app's own browser (WKWebView)          | Open the evening from a link inside the app: is `navigator.canShare({ files })` false? Does the help line about "Ouvrir dans Safari" match the app's own menu?   |
| 7   | The notice read again in the middle of a gesture   | Spec 24, question 15: switch the setting while a guest has a photo chosen. Is the chosen photo still there when the notice has been read?                        |
| 8   | The real weight of `display` on a phone photograph | Note `Content-Length` of three photographs; write the average in `docs/OPERATING.md`, next to the bandwidth figure.                                              |

**Results.** Still not measured on 28/12/2026: the save button was written and released without a
phone in hand, so what this section says of the share sheet is read from documentation, not seen. The
rows below are for the person who holds the phones.

| Device and OS | Browser | Date | #1  | #2  | #3  | #4  | #5  | #6  | #7  | #8  |
| ------------- | ------- | ---- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone, iOS   | Safari  |      |     |     |     |     | -   |     |     |     |
| Android       | Chrome  |      |     | -   | -   | -   |     | -   |     |     |

**Sources** (what the design leans on, to be read again when a measure disagrees with it):

- MDN, [`Navigator.share()`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)
  and [`Navigator.canShare()`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/canShare):
  sharing files, the `NotAllowedError` raised when the call is not made from a user gesture, the
  `AbortError` raised when the person closes the sheet.
- MDN, [User activation](https://developer.mozilla.org/en-US/docs/Web/Security/User_activation):
  transient activation is time-limited, which is why a photograph fetched over a slow network can
  outlive the tap that asked for it (the second-tap state of `usePhotoSave`).
- WebKit's bug tracker (bugs.webkit.org) for `navigator.share` and user gestures, and Apple's
  Safari release notes for the version that added file sharing (15): not read for this change,
  **to cite by number when row #3 is measured**.
- iPadOS Safari presents itself as a Mac when it asks for desktop sites; hence
  `platform === 'MacIntel' && maxTouchPoints > 1` in `saveStrategy.ts`.

---

## 10. Coverage gates

Configured in `vitest.config.ts` and enforced in CI. There the suite runs in four shards (the `unit` job,
`--shard=i/4`), each on a runner of its own; a shard sees one part of the coverage, so the gates are left
out of it and applied once, by the `quality` job, to the four reports merged (`--merge-reports`). `quality`
keeps the name branch protection requires and fails unless `static` (lint, format, types, build) and every
shard passed. `scripts/ciQuality.test.ts` holds the wiring.

| Scope                   | Statements | Branches | Functions | Lines |
| ----------------------- | ---------- | -------- | --------- | ----- |
| `src/domain/**`         | 100%       | 100%     | 100%      | 100%  |
| `src/application/**`    | 100%       | 100%     | 100%      | 100%  |
| `src/infrastructure/**` | 97%        | 91%      | 98%       | 98%   |
| `src/interface/**`      | 98%        | 95%      | 98%       | 98%   |
| `web/src/**`            | 97%        | 92%      | 97%       | 98%   |

`scripts/**` has a ratchet instead: a pinned number of uncovered lines, which only goes down.
`scripts/coverageGates.test.ts` keeps this table, and the testing skill's, equal to the configuration.

Domain and application are pure or fake-driven: there is no environment to blame, so an
uncovered branch is a rule nobody thought about and the gate names it. Adapters sit
lower on purpose — some error branches need a real disk failure or a corrupt SQLite page
to reach, and faking those proves nothing while costing a lie. The pixels of `web/src` are
ring 6's. Excluded from measurement: `**/*.test.*`,
`src/application/testing/**`, `src/interface/http/testing/**` and `src/infrastructure/**/testing/**`
(test support, itself covered by the contract suites), `src/main/**` (the composition root, and the
workers and sweepers of the boot: these do have branches, tested beside them, but no gate would notice a
test going missing), `web/src/main.tsx` and generated files.

**Coverage is a floor, never the goal.** A test that asserts nothing still covers lines,
and a getter test raises the number while protecting nobody. What the gate actually buys
is structural: a suite with no tests scores 0% and fails, so 1.0's `--passWithNoTests`
green build cannot be reproduced. Never lower a threshold to land a change, and never
chase one by testing accessors.

---

## 11. Scripts

| Command                                         | When to use it                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm test`                                      | watch mode while writing code — the default inner loop                                   |
| `npm run test:unit`                             | `src/domain` + `src/application` only; the fastest honest signal, use it for rule work   |
| `npm run test:server`                           | all of `src/` (rings 1–4) after touching an adapter, a route, or a migration             |
| `npm run test:web`                              | `web/src` under jsdom (ring 5) after touching a component or a hook                      |
| `npm run test:run`                              | every vitest project once, no watch — what you run before a commit if you are in a hurry |
| `npm run test:coverage`                         | with the gates of §10; run it when you added or moved a rule                             |
| `npm run test:e2e`                              | Playwright, all projects; before opening a PR that touches a flow                        |
| `npm run test:e2e:ui`                           | Playwright UI mode, for debugging a failing journey step by step                         |
| `npm run test:e2e -- --project=chromium-mobile` | guest-surface work only; skips the desktop projects                                      |
| `npm run test:e2e:offline`                      | the offline upload queue only — its own project, see below                               |
| `npm run test:e2e -- --grep @smoke`             | the subset CI runs on every push                                                         |
| `npm run test:e2e:update-snapshots`             | after an **intentional** wall-layout change; review the diff                             |
| `npm run verify`                                | lint + typecheck + `test:coverage` + build — the gate before committing                  |
| `npm run verify:full`                           | `verify` + `test:e2e` — before opening a PR                                              |

`npx playwright install --with-deps` is needed once before the first e2e run. Run
`npm run verify` and **read its output**; a failing suite reported as passing is the
worst outcome available in this repository (CLAUDE.md §6).

---

## 12. Anti-patterns

Every row is a mistake actually made in this project or in its 1.0 predecessor.

| Don't                                                | Do                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `jest --passWithNoTests` in CI                       | coverage thresholds, which fail an empty suite                         |
| `vi.mock('../../database')`                          | inject `FakePhotoRepository`; there is no module-level `db` to mock    |
| assert a spy was called                              | assert the resulting state (repository, `bus.published`, DOM)          |
| `expect(res.body.message).toBe('Photo introuvable')` | `expect(res.body.error.code).toBe('photo.notFound')`                   |
| `await page.waitForTimeout(2000)`                    | `await expect(locator).toBeVisible({ timeout: 10_000 })`               |
| wait ten real seconds for the next slide             | `?e2e_interval=250` (ring 6) or `vi.advanceTimersByTimeAsync` (ring 5) |
| `expect(file.mimetype).toBe('image/jpeg')`           | feed real bytes and assert magic-byte rejection                        |
| one test asserting eight things                      | one test per rule, one act each                                        |
| a test that only passes after another ran            | `beforeEach` builds a fresh world                                      |
| a shared temp dir or the dev database                | `mkdtemp` per test; per-worker SQLite file in e2e                      |
| `import supertest from 'supertest'`                  | `import request from '../testing/request'` (one server per app)        |
| `as any` to satisfy a type                           | build the real object with a builder                                   |
| `it.skip` on a red test                              | fix it, or delete it and say why in the commit                         |
| a snapshot of a whole component tree                 | assert the specific role or text                                       |
| a new port method with no contract case              | add the case; both implementations then have to agree                  |
| a ring-6 test for a validation message               | ring 1 or ring 4 — e2e seconds are for journeys                        |
| lowering a coverage threshold to go green            | write the missing test, or delete the unreachable branch               |

---

## 13. Checklist before you push

- [ ] Correct ring — the cheapest one that can catch this bug.
- [ ] Fakes and builders, not mocks and hand-built literals.
- [ ] `Clock` and `IdGenerator` injected; no `Date.now()`, `new Date()`, `Math.random()`.
- [ ] The name states the rule; one act; one reason to fail.
- [ ] Assertions on observable behaviour and stable error codes.
- [ ] A cross-event / authorization case where the subject is event-scoped.
- [ ] New port method → contract case added → fake and adapter both run it.
- [ ] Seen red before green, for the right reason.
- [ ] `npm run verify` green and its output read; `npm run verify:full` for a PR.
