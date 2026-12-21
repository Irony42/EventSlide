# CLAUDE.md — EventSlide 2.0

Guide for AI agents working in this repository. Read this before touching code.
Vendor-neutral copy: [AGENTS.md](AGENTS.md). Deeper references live in [docs/](docs/).

---

## 1. What this product is

EventSlide is a self-hosted **live photo wall for events** (weddings, parties, conferences).
It is licensed AGPL-3.0-only (see the relicensing PR). The maintainer also runs one free
hosted instance of the published image, unmodified and `SITE_ADMIN=on` (self-service signup exists, spec 31, ADR 0018, `SIGNUP`; the hosted box switches it on after the 3.19 upgrade) — see
[docs/adr/0007-agpl-and-hosted-instance.md](docs/adr/0007-agpl-and-hosted-instance.md);
it is not a second product, and self-hosting stays the recommended path.

Three audiences, three completely different needs:

| Audience             | Surface                          | Non-negotiable                                                 |
| -------------------- | -------------------------------- | -------------------------------------------------------------- |
| **Guest**            | `/join/:code`, `/e/:slug/upload` | Zero friction. No account, no app, one thumb, bad venue Wi-Fi. |
| **Host / moderator** | `/admin/**`                      | Control. Nothing reaches the screen unless they allow it.      |
| **The room**         | `/e/:slug/display`               | Beautiful. Runs unattended for 8 hours on a projector.         |

Every change must state which of the three it serves. A change that makes the guest
flow slower to serve an admin convenience is a regression.

---

## 2. Architecture: hexagonal, and enforced

The single most important rule in this repo:

> **Business logic never imports Express, SQLite, `fs`, `sharp`, or `react`.**

```
web/src/            React app. Views + view-state only. No business rules.
  design-system/    Tokens and primitives. The ONLY place raw colours/spacing exist.
  features/         One folder per user journey. Hooks hold view-state, not rules.
  lib/              Transport, small utilities.

src/domain/         Pure TypeScript. No imports outside src/domain. 100% unit tested.
src/application/    Use cases + ports (interfaces). Imports domain + ports only.
src/infrastructure/ Adapters that implement ports. The only place I/O exists.
src/interface/http/ Express wiring: routers, middleware, zod schemas, presenters.
src/main/           Composition root. The only file allowed to `new` an adapter.
```

Dependency rule — arrows point inward, never outward:

```
interface/http ──┐
                 ├──> application ──> domain
infrastructure ──┘
main ──> everything (composition only)
```

This is checked mechanically, not by review: `npm run lint` fails the build on a
violating import. The rule is **`no-restricted-imports`** — core ESLint, configured with
`patterns` — applied per layer in `eslint.config.mjs`: search for `DOMAIN_FORBIDDEN` and
`APPLICATION_FORBIDDEN`, and for the `files: ['src/infrastructure/**/*.ts']` block. There
is no `eslint-plugin-import` in this project and no `import/no-restricted-paths`; if you
went looking for that string you were reading an older version of this file. The
companion rule is `no-restricted-syntax`, which is what bans `process.env` outside
`env.ts` and `new Date()` / `Date.now()` / `Math.random()` inside domain and application.

The web app has one more boundary of the same kind: **a feature never imports another feature**
(`web/src/features/<a>` may not reach `web/src/features/<b>`). What two features need lives in
`web/src/lib/`, `web/src/design-system/` or `web/src/app/`, and `lib/` and `design-system/` may not
import a feature at all. It is the `WEB_FEATURES` / `featureImportRule` block of `eslint.config.mjs`,
pinned by `scripts/lintBoundaries.test.ts`. Every feature folder is held and no file is excused: a new violation is fixed, never listed.

If you need domain code to do I/O, you have modelled it wrong — define a **port** in
`src/application/ports/` instead.

### Why it is worth the ceremony

`src/domain/photos/photo.ts` decides whether a photo may be published. Testing that
required a running Express server, a SQLite file, and a real JPEG in 1.0. It now takes
a plain function call. That is the whole point.

Rationale and rejected alternatives: [docs/adr/](docs/adr/).

---

## 3. Non-negotiable rules

1. **No business logic in a React component or an Express handler.** Handlers parse,
   call one use case, and present. Components render and dispatch.
2. **No new hex colour, font size, radius, shadow, or spacing value outside
   `web/src/design-system/tokens.css`.** Use `var(--...)`. See
   [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).
3. **Every boundary input is parsed with zod** before it reaches a use case.
   `req.body`, `req.query`, `req.params`, env vars, and SSE payloads are all untrusted.
4. **Never trust a client-supplied MIME type or filename.** Uploads are identified by
   magic bytes (`src/infrastructure/media/magicBytes.ts`) and stored under a
   server-generated name. Original filenames are metadata, never paths.
5. **Every photo query is scoped by `eventId`.** A repository method that can return
   another event's photo is a security bug, not a feature gap. Tenant isolation has
   dedicated tests — keep them passing.
6. **EXIF is stripped on ingest, orientation is baked in.** Guest photos carry GPS and
   device serials. `sharp(...).rotate()` before resize, and never copy metadata across.
7. **No `any`.** Not in tests either. Use `unknown` and narrow.
8. **A new use case ships with its unit tests in the same commit.** Not the next one.
9. **Migrations are append-only.** Never edit a migration that exists on `main`.
10. **Secrets come from the environment**, validated once in
    `src/infrastructure/config/env.ts`. Nothing else reads `process.env`.
11. **A use case that reads photographs for someone who is not a moderator asks the reveal gate**
    (`visibleStatuses(event.settings.reveal, clock.now())`, spec 23, ADR 0013), never a constant list of
    statuses. `src/main/publicReaders.guard.test.ts` fails on one that does not.

---

## 4. Layout you will actually touch

```
src/
  domain/
    shared/        Result, error taxonomy, branded ids, Clock type, slug, join codes
    events/        Event entity, settings, lifecycle
    guests/        Guest identity, display names
    photos/        Photo entity, status machine, captions, quotas
    moderation/    Queue ordering and decisions (pure)
    guestbook/     Guest messages: text, entry, ceilings, the closed-event window (spec 01), and the voice message that rides the same entry: its processing state, its ceilings, what the purge band says about it, how `guestbook.txt` writes it (spec 25)
    slideshow/     Playlist building, layouts, transitions (pure)
    reactions/     Reaction rules
    clients/       Client entity, ceilings, roles, ceiling levels (roadmap §10.2, §10.5), the purge deadline and its warning thresholds, who may export (`exportAllowed`, spec 22)
    exports/       The verified archive of an album (spec 22): its life (`queued` to `sealed` or `stale`), when it must stop being served, what may be refused before it is written, and the end of a ZIP read by hand
    audit/         Audit entries, their allow-listed details, retention (roadmap §10.8; an owner reads their client's, G2-16)
    mail/          Outgoing message rules: one mailbox, a one-line subject (roadmap §10.3)
    legal/         The terms of use an invitation's acceptance agrees to: a URL and a short version (G2-20)
    stats/         The host statistics page: the ranking of the top contributors (spec 05; every figure is derived, never counted)
    announcements/ The wall's scheduled announcements: text, kind, bounds, the derived phase, what the public wall may be told and when two collide (spec 21)
    site/          What the operator may see of the box: the closed field vocabulary and the rows of the content-free overview (roadmap §10.4; served by `/api/site`, G2-14)
    channels/      Messaging channels (spec 27, ADR 0015): the generic core a Telegram group (and later WhatsApp) feeds: the normalised inbound message and `parseCommand`, the conversation-to-event binding and its decision, a sender as a guest, the admission of a media, and the bot's replies in seven languages
    signups/       Self-service signup (spec 31, ADR 0018): a request's states and transitions (`approving` is the claim), what the form does with an address (`create` / `resend` / `silent`, never depending on whether an account exists), how long a request is kept (60 days at most), where it came from (`origin`, a closed enum, counted per day in `signup_origin_counts`; `sitePage`, a free but shape-checked key of the showcase page the link sat on, counted in `signup_site_page_counts`), and the mode `off` / `review` / `open`
    feedback/      The hosts' feedback (spec 43, ADR 0025): when an evening is finished and who is asked about it (`finishedEvent`, `feedbackAsk`), the occasions, and a feedback's rules (validation, the operator's status, the withdrawal and the tombstone)
    notices/       Host e-mail notices (spec 32, ADR 0019): the kinds and families a notice belongs to, how long each stays worth sending (`isFresh`: past it a notice is noted without being sent), quiet hours, the rules of the replies' calendar (the warning before the erasure, the daily digest, the deadline, the stop, the full house), of a long job and of the event's life, and `RsvpFigures`, the projection of the replies that carries no guest's text
  application/
    ports/         Interfaces. One file per port. No implementations.
    usecases/      One file, one exported factory, one responsibility.
  infrastructure/
    config/        Zod-validated env
    db/            Connection, migrator, migrations/, SQLite repositories
    media/         Filesystem store, sharp pipeline, magic bytes
    crypto/        Hashing, HMAC tokens, id generation
    mail/          NullMailer (the default) and the optional SMTP adapter on nodemailer
    realtime/      The in-memory event bus (the SSE channels live with their route, interface/http/routes/streamRoutes.ts)
    logging/       pino
    security/      In-memory sign-in attempt counter (the per-sign-in cap on second-factor guesses)
    system/        The free-disk-space probe (`statfs`) behind the upload guard, and the operator's server monitor (spec 44): the system probe (disks, cgroup memory, load, event-loop delay), the in-memory HTTP counters and the live-load registry
    time/          System clock, background timers
  interface/http/  server.ts (pure builder), middleware/, routes/, schemas/
  main/            container.ts, index.ts
web/src/           React app (see §2)
docs/              Architecture, security, API, design system, roadmap, ADRs
```

`src/interface/http/server.ts` exports `buildServer(deps)` and **never calls
`listen()`**. That is what makes the whole HTTP surface testable with supertest and no
open ports. `src/main/index.ts` listens.

---

## 5. Test strategy

Six rings, each with a different job. Full detail:
[docs/TESTING.md](docs/TESTING.md), `.claude/skills/eventslide-testing/` and
`.claude/skills/eventslide-e2e/`.

| Ring                  | Location                          | Doubles                                         | Speed        |
| --------------------- | --------------------------------- | ----------------------------------------------- | ------------ |
| 1 Domain unit         | `src/domain/**/*.test.ts`         | none needed — it is pure                        | microseconds |
| 2 Use case            | `src/application/**/*.test.ts`    | in-memory fakes from `src/application/testing/` | sub-ms       |
| 3 Adapter integration | `src/infrastructure/**/*.test.ts` | real SQLite `:memory:`, real temp dirs          | ms           |
| 4 HTTP contract       | `src/interface/http/**/*.test.ts` | supertest against `buildServer()`               | ms           |
| 5 Component           | `web/src/**/*.test.tsx`           | Testing Library + fake transport                | ms           |
| 6 End-to-end          | `tests/e2e/**/*.spec.ts`          | none — real server, real SQLite, real browsers  | seconds      |

Rules:

- **Fakes, not mocks.** `src/application/testing/` holds real in-memory
  implementations of every port. They are production-quality code with their own
  tests. `vi.mock` of an internal module is a smell — inject a fake instead.
- **Test behaviour through the public surface.** Assert on what a caller observes.
  Never assert that a private helper was called.
- **One clear reason to fail per test.** The name states the rule being protected
  (`rejects a photo when the event has already been archived`), not the mechanics.
- **HTTP tests go through the shared helper.** `import request from '../testing/request'`
  (`src/interface/http/testing/request.ts`), never `supertest` itself: it keeps one listening
  server per app, because a port per request exhausts Windows' ephemeral range during a full
  run. `supertestGuard.test.ts` fails on a value import of `supertest`.
- **Time and randomness are injected.** `Clock` and `IdGenerator` are ports. A test
  that depends on `Date.now()` is a flaky test.
- **Security invariants get named tests.** Tenant isolation, authz on every route,
  magic-byte rejection, EXIF stripping, quota enforcement — at ring 4 _and_ ring 6.
- **E2E covers journeys, not units.** A ring-6 test earns its seconds only by crossing
  surfaces (guest phone → host laptop → projector) or by exercising something only real
  infrastructure can break: EXIF rotation through `sharp`, SSE propagation, a real
  multipart upload. Everything else is cheaper one ring down. Real server, throwaway
  SQLite file and media root, no network stubbing, no `waitForTimeout`. A test that passes
  only on a CI retry fails the run (`tests/e2e/reporters/failOnFlaky.ts`). CI shards the heavy
  projects over several runners, and the frame-rate specs (`tests/e2e/perf/`) run alone in the `perf`
  project. A known flake is tagged `@quarantine` (out of the gate, run by a non-blocking job, one
  issue each), and a pull request that changes a spec repeats it five times; the browser jobs run in the
  Playwright container of the lockfile's version (`npm run test:e2e:docker` runs it locally), and wall specs move
  `page.clock` (`tests/e2e/fixtures/wallClock.ts`) instead of waiting for its timers; see `docs/TESTING.md` §9.
- **Component tests start from `web/src/testing/setup.ts`**: it clears `localStorage` and
  `sessionStorage` after each test and gives `findBy*` / `waitFor` a 5 s timeout. Reuse
  `FakeEventSource`, `deferred` and `flushPromises` from `web/src/testing/` instead of writing a
  new double or a real sleep.

Coverage gates are in `vitest.config.ts` and CI fails below them. `src/domain` and
`src/application` are held at 100% branches; adapters lower, by design. Coverage is a
floor, never the goal — a test that asserts nothing still covers lines.

```bash
npm test              # watch
npm run test:run      # once, all vitest projects
npm run test:unit     # domain + application only — the fastest loop
npm run test:coverage # with gates
npm run test:e2e      # Playwright, real server, real browsers
npm run verify        # lint + typecheck + test:coverage + build  <- run before committing
npm run format:check  # Prettier: CI fails on it, verify does not run it  <- run before pushing
npm run verify:full   # verify + test:e2e                         <- before opening a PR
```

---

## 6. Working agreements for agents

- **Run `npm run verify` before you claim a task is done.** Report real output. A
  failing test reported as passing is the worst possible outcome here.
- **Read the skill first.** `.claude/skills/` contains step-by-step recipes for the
  things you will be asked to do most. They encode decisions you cannot infer
  from the code. `eventslide-mutation` is not a recipe for building something — it is
  the protocol for proving a guard bites, and it applies to every branch.
- **Review before the pull request.** `.claude/agents/eventslide-reviewer.md` is an
  adversarial reviewer that knows the rings, the boundaries and §9. Every branch so far
  was green on `npm run verify` before review and every one still had a defect.
- **Small, typed commits.** Conventional Commits, one concern each. `feat(domain):`,
  `feat(web):`, `fix(http):`, `test(application):`, `docs:`, `chore:`.
- **Never commit** `photos/`, `thumbnails/`, `data/*.sqlite*`, `.env`, `dist/`,
  `coverage/`. They are gitignored; do not force them in.
- **Do not weaken a test to make it pass.** Fix the code, or say plainly that the
  requirement itself is wrong.
- **Prefer deleting to adding.** 1.0 carried duplicate legacy HTML routes alongside
  the JSON API. If you find dead code, remove it in its own commit.
- **French is the source language, English is the code language.** Identifiers, comments,
  commit messages, and docs in English. User-facing strings live in `web/src/lib/i18n/`,
  and `fr.ts` is written by hand with correct accents and a deliberate register — it is
  the copy the other six are translated _from_, not a peer of theirs.
- **The whole interface is translated.** `fr.ts` decides which keys exist and every one
  of its sections is carried by `de.ts`, `en.ts`, `es.ts`, `it.ts`, `nl.ts` and `pt.ts`, so adding a
  key anywhere fails the build until all six have it. `pt` is Portuguese as written in Brazil. **Every** component reads
  `useTranslations()`; a module that is not a component and not a hook takes `UiText` as a
  parameter (`web/src/lib/photoAlt.ts` is the worked example). A file that
  imports `fr` directly is either a test stating the French wording on purpose or a bug.
  `web/src/lib/i18n/translations.ts` carries the argument, including the one this reversed.
- **Three surfaces, two answers about language.** The guest's phone and the host's console
  take the **reader's** own preference — one `localStorage` key, one picker, in both
  layouts' headers. The projected wall takes the **event's** `wallLanguage`, a setting the
  host chooses (defaulted once, at creation, to their own language) because a projector has
  nobody in front of it to ask: `navigator.languages` there is the language of whichever
  machine the venue had in a cupboard. `LocaleOverride` is the boundary and
  `src/domain/events/eventLanguage.ts` is the argument. `<html lang>` follows the language
  actually on screen and is set by `AppShell`, the one component every surface renders
  through. §1.5 of the roadmap carries both halves of this and the argument the second
  one reversed.
- **An event's name, a caption, a display name and a mission prompt are content, not
  interface.** A person wrote them, in whatever language they were speaking, and no table
  translates, reformats or normalises them — so a German wall over a French wedding prints
  a German heading above French prompts, which is correct. `content.test.ts` enforces it by
  reading `fr.ts`'s own parameter types, so a new content-carrying phrase is covered the
  moment it is declared.

---

## 7. Commands

```bash
npm install

npm run dev            # API (4300) + web (5173) together
npm run dev:api
npm run dev:web

npm run verify         # the gate: lint + typecheck + coverage + build
npm run lint           # eslint, includes the architecture boundary rules
npm run typecheck      # all five tsconfig projects: domain, server, web, sw, tools
npm run build          # web bundle + API to dist/
npm start              # run the built server

npm run db:migrate     # apply pending migrations
npm run db:status      # show applied/pending
```

---

## 8. Security posture

Read [docs/SECURITY.md](docs/SECURITY.md) before touching auth, uploads, or anything
that renders guest-supplied content. The short version:

- Guests are **anonymous but identified** — an HMAC-signed, event-scoped device token
  in an `HttpOnly` cookie. It grants upload rights to exactly one event and lets a
  guest delete their own photo within a grace window. It grants nothing else.
- Hosts and moderators are **session-authenticated** with a SQLite-backed session
  store, session regeneration on login, and role checks per route. The role is read from
  storage on the request that uses it, never from the session, so disabling an account
  ends its authority on the next request rather than at its next login; the session also
  carries an absolute 7-day cap on top of the 12 h rolling idle timeout.
- **`NODE_ENV` defaults to `production`.** Saying nothing is the strict posture, and a
  boot with no `SESSION_SECRET` / `GUEST_TOKEN_SECRET` is refused rather than downgraded.
  Development declares itself through `scripts/dev.env`, which the npm scripts that run
  from a source checkout load with `--env-file`.
- An account also carries a **site role** (`none` / `operator`, roadmap §10.1) saying
  whether it operates the box. It is not a rung above `owner`: it grants nothing inside
  any event, `requireCapability` never reads it, and a route that would let an operator see a
  client's photographs is a different item (§10.6) with a time-box and an audit trail.
  There are named tests at rings 4 and 6; do not "fix" them by widening a check.
- Public write endpoints are rate-limited per IP **and** per event, with a byte quota.
  An event that hits its quota stops accepting uploads instead of filling the disk.
- Media is served through the application, never by `express.static`, so authorization
  and event scoping apply to every byte.
- **The shared gallery link (roadmap §4.1) is the one surface that hands originals to the
  public**, and it is a capability, not a principal: a token stored only as its SHA-256,
  granting while its creator is still an owner or co-host (read per request), showing `published`
  and nothing else. Its media goes out only by signed one-hour URLs that carry the link's
  **id**, never its token, and re-read the link on every request so revocation is
  immediate; every dead link is the same `404 gallery.notAvailable`. `galleryAccess.ts`
  is the rule and docs/SECURITY.md §15 the argument — a gallery route that reads media any
  other way, or answers a dead link differently, is the defect.
- `helmet` sets a strict CSP. There is **no CDN** — Bootstrap is gone and the CSS is
  bundled. Do not reintroduce a remote `<script>` or `<link>`.
- **Five OFL families ship since ADR 0010**, argued there rather than assumed. The root look's `--font-display`
  is the system sans since 8644c368, so Instrument Serif (about 67 kB for both styles and both subsets) is no longer the
  root's display face: at the root it is the face of the **carton** (`--font-carton`, ADR 0024: the guest's invitation at
  `/i/:token`, and, from spec 42, the arrival, the upload page, the feed, the shared album, the wall's welcome card and
  the organiser's event header) and of the ambiances that name it (Guinguette, Noces). Bricolage Grotesque
  (about 56 kB: headings and the label of a control, Bivouac's display face); the other ambiances add Playfair Display
  (about 73 kB, Riviera, the Cabaret's and the Noces' headings), Fraunces (about 146 kB, Champs d'or) and Poiret One
  (about 13 kB, the Cabaret's display face). **The carton follows the ambiance's display face**, not the host's "Polices"
  setting; its italic (`--font-carton-italic`, always weight 400) is the one the ambiance ships: Playfair's for Riviera
  and Cabaret, Fraunces' for Champs, Instrument Serif's for the rest. The root and Sur mesure keep Instrument Serif.
  No new family, but a surface that did not draw a face now does: at the root look the arrival, the upload page, the feed
  and the album load Instrument Serif (about 21 kB, plus 22 kB for the italic when a `HandNote` is on screen); Riviera
  loads Playfair's italic (about 23 kB), Champs Fraunces' (about 42 kB), Bivouac Instrument Serif's italic. Once per
  device, cached, `font-display: swap`. They live in
  `web/src/design-system/fonts/`, with their licences in `web/public/licenses/`. A browser fetches a
  face only when an element on screen uses it, so an event pays for its own ambiance and no other.
  Body text stays on the system stack, on purpose: it is what every guest reads on venue Wi-Fi.
  **Nine more OFL families draw the printed cards (spec 28)**: Anton, Bangers, Caveat, Cormorant
  Garamond, Fredoka, IBM Plex Mono, Outfit, Parisienne and Shrikhand, about 570 kB for all of them.
  Only the host's print page used them until the festive ambiances (amendment of 09/12 to ADR 0010): Minuit
  draws Outfit and Champagne Cormorant Garamond (its italic as the display, through the upright alias
  `'Cormorant Garamond Italic'`, as Veillée does with `'Fraunces Italic'`), so a guest or a wall of those two
  ambiances downloads that one family and no other (Billet doux, of 11/12, draws Cormorant Garamond the same way). Their tokens
  (`--pd-font-*`) and the cards' colours (`--pd-*`) sit in `tokens.css` on `[data-print-card]`, not
  `:root`: they are drawn from the card's own colour, set inline on the sheet.
  **Spec 46 (December 2026) takes the count to about twenty-five more families** for fifteen new card, invitation and
  photo-book designs (amendment of 18/12 to ADR 0010). Same rules: OFL only, self-hosted, latin and latin-ext woff2 in
  `web/src/design-system/fonts/`, one `@font-face` per face, licence in `web/public/licenses/`, a face downloaded only
  when something on screen draws it. The families both tracks use are added once, in P0: Libre Franklin (variable
  400-700), Barlow Condensed (500, 600, 700, and the 800 italic), Bricolage Grotesque 400 and Playfair Display 900
  (single instances beside the ones already there). No `--pd-font-*` token is declared for them yet: `tokensUsed.guard`
  refuses a token nothing reads, so the first design that draws a family adds its token in its own `spec46 <PR>` block.
  The photo book's PDF needs `.ttf` too (`src/infrastructure/media/fonts/`, `bookFonts.ts`, instantiated statically from
  variable files, Reserved Font Names read first). Every other family belongs to the PR of its design.
  **A family the app already names keeps its name for the app**: a face declared as `Inter` or as a new weight of
  `Bricolage Grotesque` re-set the whole app (the font stack names `Inter`, themed headings pick Bricolage at 800; CI
  caught it on the 320 px host page and the guest upload pane). The print faces of those two are declared as
  `Inter Print` and `Bricolage Print`; `scripts/webFonts.test.ts` maps them back to their licence and NOTICE entry.
  **Three more draw the photo book's Album noir (spec 46)**: Libre Caslon Display, Libre Caslon Text (upright and
  italic) and La Belle Aurore, about 150 kB of woff2 for the host's book preview only, and the same faces as `.ttf` in
  `src/infrastructure/media/fonts/` for the PDF (Libre Caslon Text is a static 400 cut of google/fonts' variable font,
  made with `fonttools varLib.instancer`: fontkit cannot instance). La Belle Aurore has no `ĳ`: such a caption goes
  whole to Noto Serif.
  **Two more draw the Planche-contact and Collection book styles (spec 46)**: Archivo Narrow (one variable-range
  woff2 per subset, `font-weight: 400 700`: Google serves the same file for both weights) and Barlow (400 and 600),
  about 100 kB of woff2 for the host's book preview only; the PDF reads static `.ttf` in
  `src/infrastructure/media/fonts/`: Archivo Narrow Regular and Bold (static cuts of google/fonts' variable font,
  `fonttools varLib.instancer`), Barlow Regular and SemiBold, and Barlow Condensed ExtraBold Italic. Barlow Condensed
  (the Collection's title) has no web woff2 of its own here: the print-card track ships it, with Libre Franklin and
  Playfair Display 900 (PR #790), and the book preview draws them once that is in. Barlow and Barlow Condensed have the
  `ĳ` but no capital `Ĳ`: such a text goes whole to Noto Sans.
  **Three more draw the Gazette book style (spec 46)**: Source Serif 4 (one variable-range woff2 per subset for the
  upright, `font-weight: 400 600`, and one for the italic 400), about 130 kB of woff2 for the host's book preview
  only. The PDF reads static `.ttf` in `src/infrastructure/media/fonts/`: Playfair Display Black (the masthead and
  headlines), Source Serif 4 Regular and Italic (body, bylines, captions; the wght 400 / opsz 20 default instances of
  google/fonts' variable fonts) and Libre Franklin Bold (the authors line), all cut with `fonttools varLib.instancer`.
  Playfair Display 900 and Libre Franklin have no web woff2 of their own here: the print-card track ships them
  (PR #790), and the book preview draws them once that is in (Playfair 500 to 700 are already on main). Source
  Serif 4 has neither `ĳ` nor `Ĳ`: such a text, in the two-column guest-book letters too, goes whole to Noto Serif.
  **One more draws the Riso book style (spec 46)**: Bricolage Grotesque, **no web font added**: its woff2 is already on
  main (the ambiances' headings), and the book preview reuses it. The PDF reads two static `.ttf` in
  `src/infrastructure/media/fonts/`, Regular (wght 400, opsz 12: the body) and ExtraBold (wght 800, opsz 96: the titles
  and the authors line), made with `fonttools varLib.instancer` from google/fonts' variable font. Bricolage has both
  `ĳ` and `Ĳ`, so the Riso book never falls back to Noto for the seven languages (`bookFonts.test.ts` checks it).

---

## 9. Traps in this codebase

Learned the hard way. Do not rediscover them.

1. **The 1.0 QR bug.** The QR page emitted `?partyname=`; the upload page read
   `?party`. Every guest silently uploaded to the default event. Lesson: the join link
   is now a **path** (`/join/:code`) resolved server-side, and it has a test.
2. **Mobile photos arrive rotated.** Orientation lives in EXIF. `sharp` must
   `.rotate()` before `.resize()`, and stripping metadata after rotating is what makes
   both correct.
3. **SSE dies silently** behind proxies without a heartbeat. The hub sends a comment
   frame on an interval and supports `Last-Event-ID` resume. Do not remove either.
4. **`sharp` failing after the DB insert** left rows with no file in 1.0. Ingest is now
   write-file → verify → insert, and a failed ingest cleans up after itself.
5. **`express-session` MemoryStore leaks** and drops every session on restart. The
   SQLite store exists for a reason.
6. **Ken Burns vs. slide interval.** If the zoom animation is longer than the slide
   duration the image visibly jumps. They are derived from one value in
   `src/domain/slideshow/`.
7. **`sessionStorage` slideshow index** meant two projectors disagreed. Playlist
   position is now derived from the playlist itself.
8. **`eslint.config.mjs` is `.mjs` on purpose, and `package.json` has no `"type"`.**
   The tempting one-line "cleanup" is `"type": "module"`, which is a repository-wide
   change wearing a one-line disguise: `tsconfig.build.json` and `tsconfig.server.json`
   use `module: node16`, where that field decides the module format of everything under
   `src/`. Declaring the package ESM makes Node16 demand an explicit `.js` extension on
   every relative import — measured on this tree, `tsc -p tsconfig.server.json` goes
   from clean to **1 940 errors across 264 files** and `npm run build:api` exits 2. It
   is real work (F15 in [docs/REVIEW-2.0.md](docs/REVIEW-2.0.md)), not a tidy-up. The
   `.mjs` extension says "this one file is ESM" and costs nothing.
9. **A config-file rename is never local.** That same rename of `eslint.config.js` to
   `eslint.config.mjs` took two further rounds to finish. `tsconfig.tools.json` went on
   listing the old name in `include`, and **an `include` entry that matches nothing is
   silent** — no error, no warning. So the file that enforces the entire architecture
   belonged to none of the four tsconfig projects, and `npm run typecheck` stayed green
   while covering less than it had the day before (G2 in
   [docs/REVIEW-2.0.md](docs/REVIEW-2.0.md)). Eight more references to the dead name
   survived in `docs/ARCHITECTURE.md`, in an ADR, in two presenter contract tests and in
   a web hook comment (G5) — one of them reading
   `// eslint.config.js — abridged; the file is the source of truth` directly above the
   excerpt it pointed at. Config names live in tsconfigs, in docs, in comments and in
   tests, so a rename is finished only when
   `grep -rn "<old name>" --exclude-dir=node_modules` is empty. Two mechanical rules come
   out of it: a **single named file goes in a tsconfig `files`, not `include`**, because
   a `files` entry that names nothing is `error TS6053` instead of silence; and a
   `.js`/`.mjs` file needs `allowJs` to be in the program and `checkJs` to be _checked_ —
   `--listFiles` lists it either way, which is why "typecheck passes" and "the file is
   type-checked" are different claims, and only the second one is the guard.
10. **A screenshot does not freeze an animation. It fast-forwards it.** Playwright's
    `animations: 'disabled'` reads as "hold everything still" and does the opposite: it
    calls `finish()` on every finite animation on the page, photographs the **end** frame,
    and leaves it there for the rest of the test. That is harmless while an animation's end
    frame is also its resting one — the visual suite sets `--wall-transition` to `0`, so
    the mosaic's fade and the polaroid's landing are over before the shutter either way.
    The filmstrip's drift is the exception, because it is timed from
    `--wall-drift-duration`, which is the **slide interval** and not `--wall-transition`
    (trap 6 is why), so nothing the other baselines set reaches it — and its end frame is a
    whole frame of travel. Measured: one `page.screenshot({ animations: 'disabled' })`
    takes the track from `matrix(…, -0.3, 0)` to `matrix(…, -384, 0)` and the first
    photograph's box from `x: 8` to `x: -384`, clean off a 1920 screen. So
    `wall-filmstrip.png` was one of two images **34% of the screen apart, rendered from
    identical DOM**, and which one a machine produced was decided by the runner rather than
    by the spec: four pull requests that touched no rendering went red on it, every one of
    them green on a re-run, and the first diagnosis blamed photo ordering because the
    ratios varied the way an ordering race does. The rule that comes out of it: **a visual
    baseline over an animated surface pins the input that drives the animation, and asserts
    the surface is at rest before the shutter** — here `e2e_interval=0`, which mounts no
    drift at all, then `data-motion="still"` — instead of trusting the screenshot to hold
    it still. What the animation itself does belongs one ring down, or in a journey
    assertion that measures geometry rather than pixels.

    **It has since fired twice more, and only one of the two was an animation — so the
    rule above was too narrow and this is the wider one.** `wall-spotlight-bright.png`
    and `wall-polaroid.png` went red together on #65, a pull request that changed only
    `.github/workflows/ci.yml` and therefore cannot move a pixel, and both were green on
    a plain re-run. The spotlight was the same fast-forward: its photograph is 4:3 on a
    16:9 screen, so only the left and right edges are on screen and the Ken Burns zoom
    widens it from 1600px to 1728px — the shot was either the frame the shutter reached
    (1607px, 483ms in) or the end frame `finish()` forced it to. `kenBurnsDurationMs` is
    computed from the _server's_ interval and `e2e_interval` never touches it, so nothing
    any baseline set reached that zoom. **The polaroid was not animating at
    all.** Its tilt is a static transform hashed from the photo id, and the ids come from
    `sequentialIdGenerator`, whose counter is per **process** while the server is per
    Playwright **worker** — so how far the counter had run when the album was seeded was
    decided by which other tests that worker happened to take first. The same counter
    prints the join code on every full-page wall shot.

    So: **a visual baseline pins every input that reaches its pixels, and asserts the
    surface is in the state it pins before the shutter.** An animation is one such input
    and the shutter is its source of variance; a test-only id generator is another, and a
    fixture that promises "the same ids on every run" is only telling the truth about the
    process it counts in. The tell is identical in both cases and is what should send you
    here: **a red visual job on a pull request that touched no rendering, green on a
    re-run.** The mechanical half: a baseline whose pixels depend on anything the server
    minted needs a server nobody else has touched — `freshServerTest` in
    `tests/e2e/fixtures/app.ts`, which the `@visual` specs use, and whose promise they
    assert (the album is always photographs one to six, the code is always `000001`)
    rather than trust.

    **The third input is where the rule earns its keep: one that looks unpinnable is
    usually a product defect wearing a test problem's clothes.** The join card's QR was
    built in the browser from `window.location.origin`, so every full-page wall baseline
    contained the test server's ephemeral port — eight of twelve of them, measured at
    1 000–2 600 px a shot across two renders of one commit, a fifth of the diff budget
    spent before a real regression could use any. No fixture can pin an ephemeral port,
    and masking the QR was available and would have been the wrong trade: **that region is
    the one place on this wall where being wrong costs a guest their evening** (trap 1 is
    what that looks like), so it is the last region to stop comparing. The origin was
    unpinnable because the wall was asking the wrong question. `PUBLIC_URL` is the address
    a phone can actually reach, `joinUrl(publicUrl, code)` already built the link from it
    for the host's own event page, and the projector — the only surface that prints the QR
    a guest scans — was the one inventing its own answer, which on any reverse-proxied
    deployment was the wrong one. It comes from the wall response now, the baselines are
    exact, and the fixture pins it by declaring a fixed `PUBLIC_URL`, which is a
    configuration every proxied host already has rather than a state forged for a test.

    So before reaching for a mask: ask what the pixel is derived from, and whether the
    product should have been deriving it that way. A mask makes a baseline stop seeing,
    permanently, and this one would have hidden a real bug rather than a test artefact.

11. **`npm install` in a git worktree deletes the `node_modules` junction rather than
    following it.** Parallel work here happens in `git worktree` directories that share
    one dependency tree through an NTFS junction (`cmd /c mklink /J`), because installing
    a full tree per worktree costs minutes and a gigabyte. The rule that came with that
    arrangement — do not install from inside a worktree — was justified by cross-talk:
    another agent's install would rewrite the tree underneath you. The real reason is
    worse. npm does not resolve the junction and install through it; it **removes the
    link** (`npm warn reify Removing non-directory .../node_modules`) and starts building
    a real directory in its place. Measured: `npm install --save-dev typescript@^7` in a
    worktree unlinked the shared tree, began a full reify, failed on `node-gyp rebuild` of
    `better-sqlite3` — which never needed gyp, it ships `prebuilds/`, but a full reify
    rebuilds anyway — rolled back, and left that worktree with no `node_modules` at all.
    The shared tree survived only because it had already stopped being the install target
    by then.

    So: a worktree's junction is a read-only view. Run tests, run `tsc`, run Playwright —
    all fine, they only read. To change what is installed, work in the main checkout, or
    give that worktree a real tree of its own and accept the cost. If a junction does get
    destroyed, `cmd /c mklink /J "<worktree>\node_modules" "C:\src\EventSlide\node_modules"`
    restores it; the reverse hazard is the same link in the other direction, because
    deleting a worktree directory with a tool that walks reparse points instead of
    treating them as links takes the shared tree with it — unlink first with
    `cmd /c rmdir "<worktree>\node_modules"`, which removes the link and not its target.

    **Why the reify rebuilds, and the install that works on a Windows box with no Visual
    Studio.** `better-sqlite3` declares no `install` script, but it ships a `binding.gyp`,
    and npm's rule for a package with a `binding.gyp` and no install script is to run
    `node-gyp rebuild` for it — even though its `prebuilds/win32-x64.node` is what it loads
    at runtime. With no C++ toolchain that fails, and `npm ci` has already emptied
    `node_modules` by then, so a plain `npm ci` in the main checkout leaves **every**
    worktree without dependencies.

    `package.json` now answers this with `allowScripts`: `better-sqlite3: false` (its
    prebuild is what runs), and `true` for the three that need their step — `ffmpeg-static`
    (downloads `ffmpeg.exe`, without which the video path has nothing to transcode with),
    `bcrypt` (picks its prebuild), `esbuild` (verifies its binary) — plus `fsevents` on
    macOS. A plain `npm ci` therefore works on this machine (npm 11.19 here; check yours with `npm install-scripts ls`). An npm that does
    not know the key ignores it and runs every step as before, which is harmless wherever a
    toolchain exists (CI, the Docker `deps` stage keeps its own). `scripts/installScripts.test.ts`
    fails when a locked package with an install step has no `allowScripts` entry, so a new
    native dependency has to be answered by a person; re-ask npm with
    `npm install-scripts ls` after a dependency change.

    The old two-step install remains valid on an npm without the feature:

    ```bash
    npm ci --ignore-scripts
    npm rebuild ffmpeg-static esbuild bcrypt
    ```

12. **A photograph's `content_hash` is the digest of its _display_ rendition, and it names three files.**
    `uploadPhotos` hashes the rendered `display` bytes (so that a retried upload is idempotent), and the
    `original` and the `thumb` are stored under the same name with other bytes. "The name of a file is the
    digest of that file" is true of a clip's `video` and `poster` and of a photograph's `display`, and of
    nothing else: a check that hashes an `original` and compares it with its name condemns every healthy
    photograph. Spec 22 first assumed the universal form and would have made the host's ZIP abort on the
    first photograph. `digestVouchesForVariant` (`src/domain/photos/storedDigest.ts`) says which files a
    digest can vouch for; a verification of the others needs a digest the row does not store yet.

13. **On Windows, `tsc` silently skips a module whose name differs from a neighbour's only by case and
    extension.** `web/src/features/admin/AlbumDeletion.test.tsx` sat next to `albumDeletion.test.ts`; on a
    case-blind file system `tsc` reads the two as one root file and keeps the `.ts`, so the page test was
    never type-checked locally while Linux CI checked it. Spec 25 made a DTO field required, every local
    `npm run verify` stayed green, and four stacked pull requests went red in CI on fixtures nobody's
    typecheck had read. The file is now `AlbumDeletionPage.test.tsx`, and `scripts/caseClash.test.ts` fails
    on any tracked pair a case-blind `tsc` would merge. Name a component's test after the component and a
    module's test after the module, and when they share a stem, give the page test a distinct one.

14. **A printed text that is cut is a bug, and the strict fit says so (spec 46).** The designs of spec 46 put every text in a box carrying `data-text data-fit data-fit-floor="2.35" data-fit-strict` (`TEXT_FLOOR_CQW`). `useFitText` shrinks it to that floor and then **stops**: no tolerance, no ellipsis, and `data-clipped="true"` when it still overflows. Without `data-fit-floor` the loop never signals, so `fitAudit` (jsdom) and `tests/e2e/fixtures/textFit.ts` fail a text that lacks it. The card's width is `offsetWidth`, never `getBoundingClientRect().width` (a `rotate(90deg)` swaps it). Drawn glyphs carry `data-ornament` (a text may not half-cross one), a deliberate overlap `data-overlay`. All twenty table designs are drawn. The photo of Fanzine is turned into vector dots by `lib/print/halftone.ts` (one `<path>`, no raster in the card); Carreau and Conserve have their own variants (`motif`, `border`, `variant` in the print preferences). An invitation-only design (`INVITATION_ONLY_DESIGNS`, never a `PrintDesign`) listed in `UNDRAWN_INVITATION_DESIGNS` (empty today, every invitation-only design being drawn) is not offered and wears Essentiel until its PR draws it. `PrintCardNew.module.css` never names `.qr` (`printKit.contract`). Bowlby One has no latin-ext subset upstream: `LATIN_ONLY` in `scripts/webFonts.test.ts` (so does Playwrite FR Moderne, one file for both ranges). **The e2e server serves `dist/client`, not the source**: after a web change run `npm run build:client` before a local Playwright run, or the page is the old one (P7: an invitation-only design drew as Essentiel). **A layout effect that calls `setState` on every render while a condition holds loops for ever** (React error #185, a blank "Cet écran s’est arrêté"): guard the call with the state it would set (`useDegradedInvitation`). A text on a ruled line has a content area taller than its line: two rows of Playwrite FR Moderne overlap in `fitViolations` unless a row separates them.

---

## 10. Definition of done

- [ ] The change names which audience it serves (guest / host / room).
- [ ] Business rules landed in `domain` or `application`, not in a handler or component.
- [ ] Tests in the right ring, failing before the fix and passing after.
- [ ] **Every rule the change states has a mutation that was run and went red**, reported
      by test name. A rule in a comment with no failing test is the one defect this
      codebase produces over and over — see `.claude/skills/eventslide-mutation/`.
- [ ] `npm run verify` green, output actually read.
- [ ] No new token-less colour or spacing value; no new `any`; no new `process.env` read.
- [ ] Docs touched if behaviour or API changed (`docs/API.md` §§1–8 is the contract —
      **§9 is not**: it is a list of known divergences and proposals, and nothing in it
      is implemented. Never code against a route you found only in §9).
- [ ] A new environment variable is declared in `schema.ts`, read in `load.ts`, shown in `.env.example`
      **and named in the unreleased `## Upgrading to 3.x` section of `docs/UPGRADING.md`**: the last one is
      checked only by `scripts/upgradingDocs.test.ts`, so the module's own tests stay green without it and
      `npm run verify` is what turns red.
- [ ] Conventional Commit, scoped, one concern.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:

- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
