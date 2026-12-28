---
name: eventslide-e2e
description: Recipe for writing and running end-to-end tests with Playwright in tests/e2e — the real server on a throwaway SQLite database, real uploads, real SSE, three-surface journeys (guest phone, host desktop, projector), plus visual and accessibility checks. Use when adding a user journey, changing a flow that spans surfaces, or verifying that a photo actually reaches the wall.
---

# End-to-end tests

E2E answers the one question no other ring can: **does a photo taken on a phone
actually appear on the projector?** That path crosses a mobile browser, an HTTP
upload, `sharp`, SQLite, a moderation decision, an SSE frame, and a second browser
context. Every ring below it passes with that path broken.

Everything else is cheaper elsewhere. E2E is expensive and flaky by nature, so it
covers **journeys and cross-surface contracts only**.

```
tests/e2e/
  fixtures/
    app.ts             # server-per-worker fixture and the guestPhone / hostDesktop / projector
                       # browser contexts (surfaces); freshServerTest for the visual specs
    startTestApp.ts    # boots the built server on a throwaway DB + media root
    session.ts         # fetch client with a cookie jar and the CSRF token, for everything
                       # that is not a page: seeding, ceilings, operators
    clients.ts         # what a spec about clients, ceilings and operators arranges with it
    guest.ts           # the guest journey: join, then upload
    media.ts           # generated JPEGs, one with EXIF orientation 6 and GPS
  journeys/
    guest-upload.spec.ts
    moderation.spec.ts
    display-wall.spec.ts
    moderator-invitation.spec.ts
    shared-gallery.spec.ts
    # ...one spec per journey: `ls tests/e2e/journeys` is the list
  security/
    tenant-isolation.spec.ts
    ceilings.spec.ts
    operator-second-factor.spec.ts
  offline/
    offline-upload.spec.ts
  a11y/
    accessibility.spec.ts
  visual/
    display.spec.ts    # screenshot comparison of the wall layouts
```

## Running

The suite drives the **built** application: the server is `dist/server/main/index.js` and the
pages are `dist/client`. A spec run after a source change and before `npm run build` (or
`npm run build:client` for a web-only change) runs the old code, and fails far from its cause
(a label that "is not there" because the page is the one from before the change).

```bash
npx playwright install --with-deps    # once
npm run test:e2e                      # headless, all projects
npm run test:e2e:ui                   # Playwright UI, for debugging
npm run test:e2e -- --project=chromium-mobile
npm run test:e2e:offline               # the offline upload queue
npm run test:e2e -- --grep @smoke     # the CI-on-every-push subset
npm run test:e2e:update-snapshots     # after an intentional visual change
```

Projects: `chromium-desktop` (host + projector), `chromium-mobile` (Pixel 7, guest: it leaves out the wall and laptop specs listed in
`NO_PHONE_IN_IT`, `playwright.config.ts`),
`webkit-mobile` (iPhone 14 — the browser most guests actually use), `firefox-desktop`,
`chromium-designs-fit` (the `journeys/*-designs-fit*.spec.ts` text-fit matrices, ignored by every other
project: `--project=chromium-desktop` does not run them), `chromium-offline`, `perf` (the frame-rate specs of `tests/e2e/perf/`, one worker, ignored by every other project) and `chromium-client-members` — `tenant-isolation.spec.ts` alone, on a
server started with `EVENT_CREATION=clientMembers` and `SITE_ADMIN=on` (the default projects
run the same file under `anyAccount`, so it runs under both policies; a spec that only makes
sense under one says so with `test.skip` on `app.eventCreation`).

`chromium-offline` is the only project that runs `tests/e2e/offline/`, and the only one
that may: those specs cut the network out from under a live page with
`context.setOffline(true)`, which every other journey would rather not inherit by
accident. Every other project carries `testIgnore: '**/offline/**'`. It is Chromium-only
because a Playwright context gives a service worker a dependable registration there and
not in WebKit — and a permanently-red project is a project people stop reading. What
those specs assert is the **foreground** drain, the path every guest gets with or
without a worker; Background Sync is a bonus the browser may or may not grant and no
assertion depends on it.

## The app fixture: real server, disposable everything

```ts
// tests/e2e/fixtures/app.ts
import { test as base } from './webkitStall' // never bare from Playwright: docs/TESTING.md §9
import { startTestApp, type TestApp } from './startTestApp'

export const test = base.extend<{ app: TestApp }>({
  app: [
    async ({}, use, workerInfo) => {
      // One server per worker, on its own port, its own SQLite file, its own
      // media root — so workers cannot see each other's photos.
      const app = await startTestApp({ worker: workerInfo.workerIndex })
      await use(app)
      await app.dispose() // closes the server, removes the DB and media dir
    },
    { scope: 'worker' },
  ],
})

export { expect } from '@playwright/test'
```

Non-negotiables:

- **Real migrated database**, `data/e2e-<worker>.sqlite`, deleted afterwards. Never
  the dev database.
- **Real media root** under the OS temp dir, deleted afterwards.
- **No network stubbing.** If you find yourself stubbing a route, the test belongs in
  another ring.
- **Seeding through the API or a seed script**, never by writing SQL in a spec. Seeding
  via the public surface is itself a test. The two exceptions are a fact no route can
  establish yet — switching an account off, enrolling one in a client — and both are named in
  `TestApp.databasePath`; a third needs the same argument.
- Deterministic secrets and a fixed `E2E_CLOCK_EPOCH` so snapshots are stable.
- **An event name created through the form is unique across every spec.** The server is per
  worker, not per test, so two specs that both create « Noces de Jade » collide when one worker
  takes both: the second creation gets another slug, the `waitForURL(/noces-de-jade$/)` or the
  welcome screen never comes, the retry on a fresh worker passes, and `failOnFlaky` fails the run
  (spec 41, #627). `grep -rn "fill('<name>')" tests/e2e` before picking one.
- **The shared server is the stock one, not the hosted one.** A host page whose offer depends on
  the box's settings (an address field, a ceiling, who may create) is green on it even when the
  hosted box refuses what the page offers: the « Adresse » field lived that way from the first
  hosted boot to 3.21.2, and a new host left after nine `400`s (06/12/2026). Such a journey runs on
  `startSignupBox(testInfo, { mode: 'open', profile: 'hosted' })`, whose settings are
  `tests/e2e/fixtures/hostedProfile.ts`; `HOSTED` (`operatorFactor.ts`) alone is only the console.
  When the hosted `.env.template` changes a product setting, change `hostedProfile.ts` with it.

## Three surfaces, three contexts

The whole product is three people looking at three screens at once. Model that
literally.

```ts
// tests/e2e/journeys/guest-upload.spec.ts
import { test, expect } from '../fixtures/app'
import { jpegWithOrientation } from '../fixtures/media'

// `surfaces` is a fixture of `fixtures/app.ts` (built by `openSurfaces` there): it opens the
// three contexts, signs the host in, and closes them after the test.
test('a photo uploaded on a phone reaches the wall once the host approves it @smoke', async ({
  app,
  surfaces,
}) => {
  const { guest, host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'mariage', name: 'Camille & Sacha' })

  // --- Projector: running before anyone arrives.
  await projector.goto(app.url(`/e/${event.slug}/display`))
  await expect(projector.getByTestId('wall-empty')).toBeVisible()

  // --- Guest: scans the QR, lands on the join page, no account.
  await guest.goto(app.url(`/join/${event.joinCode}`))
  await guest.getByLabel('Votre prénom').fill('Léa')
  await guest.getByRole('button', { name: 'Rejoindre' }).click()
  await expect(guest.getByRole('heading', { name: /Camille & Sacha/ })).toBeVisible()

  await guest
    .getByTestId('photo-input')
    .setInputFiles(await jpegWithOrientation(6, { label: 'confettis' }))
  await guest.getByLabel('Légende').fill('Les confettis !')
  await guest.getByRole('button', { name: /Envoyer/ }).click()
  await expect(guest.getByTestId('upload-item-0')).toHaveAttribute('data-state', 'done')

  // --- Projector: still empty. Nothing is published without a decision.
  await expect(projector.getByTestId('wall-empty')).toBeVisible()

  // --- Host: the photo arrives in the queue over SSE, with no reload.
  await host.goto(app.url('/admin/events/mariage/moderation'))
  const card = host.getByTestId('moderation-card').first()
  await expect(card).toBeVisible({ timeout: 10_000 })
  await expect(card.getByText('Les confettis !')).toBeVisible()
  await card.getByRole('button', { name: 'Publier' }).click()

  // --- Projector: appears over SSE, no reload, right way up.
  const slide = projector.getByTestId('wall-slide').first()
  await expect(slide).toBeVisible({ timeout: 10_000 })
  await expect(slide.getByText('Les confettis !')).toBeVisible()
  await expect(slide.getByText('Léa')).toBeVisible()

  // EXIF orientation 6 is a portrait photo. If `sharp(...).rotate()` were dropped,
  // the stored image would be landscape and this assertion is the only ring that
  // would notice.
  const box = await slide.getByRole('img').boundingBox()
  expect(box!.height).toBeGreaterThan(box!.width)
})
```

What makes that test worth its runtime:

- It crosses **three browser contexts** and asserts real-time propagation both ways.
- It asserts the **negative**: the wall stays empty until moderation. A test that only
  checks the happy end would pass with moderation entirely bypassed.
- It asserts **orientation from pixel dimensions**, catching a class of bug invisible
  to unit tests.

**The host's "laptop" is not touch-free on a phone project.** `openSurfaces` sets the host
context's viewport (1440×900) and scale, but a manual `browser.newContext()` keeps the rest
of the project's _device_: under `chromium-mobile` and `webkit-mobile` the laptop still has
`hasTouch`, so `(pointer: coarse)` matches on it. Anything that branches on the device has
to survive that. Measured on 11/11: the moderation queue's one address opened the phone's
screen when the rule was "narrow **or** coarse pointer", and three `video-clip` journeys
that drive `host` on `/moderation` went red on `chromium-mobile` only. The rule became
"narrow, or coarse **and** under 1024 px" (`web/src/lib/moderationView.ts`), which is also
right for a real touch laptop. So: a change that reads the device runs its journeys on a
phone project **and** `chromium-desktop`, and the specs that use `page` (the project's own
device) are the ones that hold the phone's side.

## Selectors

Priority order, and it is not a suggestion:

1. `getByRole` / `getByLabel` / `getByText` — user-visible, so it doubles as an
   accessibility assertion.
2. `getByTestId` — only for things with no accessible identity: a slide layer, a
   canvas, an upload queue row.
3. **Never** a CSS class or DOM structure selector. `.btn-primary > div:nth-child(2)`
   breaks on every restyle and tests nothing a user cares about.

`data-testid` values are part of the contract. Renaming one is a breaking change: grep
before you touch it.

## A microphone, and what a wall must not hear

A journey that records (`tests/e2e/journeys/voice-guestbook.spec.ts`, `tests/e2e/offline/voice-offline.spec.ts`) needs
a capture device, and a headless browser has none. Chromium has a fake one, set by **launch flags**, which a context
cannot carry: `test.use({ launchOptions: { args: FAKE_MICROPHONE } })` at the top of the file (`fixtures/voice.ts`, with
`openRecorder`, `recordTake` and `sendTake`), not a project of its own. The real `MediaRecorder` then writes a real
WebM/Opus file. WebKit has no dependable fake microphone: its spec (`voice-detection.spec.ts`) asserts only that the
button is present exactly when the engine can record, and recording on a real iPhone stays a manual check.

`test.skip(cb)` at file level receives **fixtures only**, not `testInfo`: to skip on a project name, call
`test.skip(condition, reason)` inside a `test.beforeEach(({ browserName }, info) => …)`.

To prove a surface **receives nothing**, count what reaches it from inside the page, with no sleep: wrap `EventSource`
in `page.addInitScript` to record the `change` frames, and count the requests with `page.on('request')`. Take the
baseline **late** (the wall makes two reads of its own when it opens), then compare at the end. The check only means
something because a mutation (removing the signal from `MODERATION_ONLY_SIGNALS`) turns it red: run it.

## Waiting

- `await expect(locator).toBeVisible()` — auto-retrying, use this.
- `page.waitForTimeout()` — **banned**, lint rejects it. It is the entire source of
  flake in an SSE-driven app.
- SSE arrival: assert on the resulting DOM with a generous timeout (10 s), never on a
  timer.
- The slideshow advances on an interval. Drive it with
  `?e2e_interval=250&e2e_transition=0` (only honoured when `E2E_HOOKS=1`) rather than
  waiting ten real seconds.

## Security journeys

These are the tests that justify the suite existing.

```ts
// tests/e2e/security/guest-token-scope.spec.ts
test('a guest token from one event cannot upload to another', async ({
  app,
  browser,
}) => {
  const wedding = await app.seedEvent({ slug: 'mariage' })
  const gala = await app.seedEvent({ slug: 'gala' })

  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(app.url(`/join/${wedding.joinCode}`))
  await page.getByLabel('Votre prénom').fill('Léa')
  await page.getByRole('button', { name: 'Rejoindre' }).click()

  // Same cookie jar, different event: the request must be refused server-side.
  const response = await context.request.post(
    app.url(`/api/events/${gala.slug}/photos`),
    {
      multipart: {
        photos: { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await tinyJpeg() },
      },
    },
  )
  expect(response.status()).toBe(403)
})
```

Cover at minimum: guest token scoped to one event; a moderator of event A refused on
event B; a `.php`/`.svg`/polyglot upload rejected on magic bytes; oversize and
pixel-bomb uploads rejected; the event quota closing uploads; a guest unable to delete
someone else's photo; media URLs from event A returning 404 for a session on event B.

## Accessibility

```ts
import AxeBuilder from '@axe-core/playwright'

for (const path of [
  '/join/DEMO123',
  '/e/demo/upload',
  '/admin',
  '/admin/events/demo/moderation',
]) {
  test(`${path} has no serious accessibility violation`, async ({ app, page }) => {
    await page.goto(app.url(path))
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(
      violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
    ).toEqual([])
  })
}
```

The projector page is exempt from contrast rules by design (it is a photo on black)
but must still be keyboard-operable.

## Visual regression

Only the display wall, where "looks right" _is_ the requirement.

```ts
test('mosaic layout renders as designed', async ({ app, page }) => {
  await page.goto(app.url('/e/demo/display?layout=mosaic&e2e_transition=0'))
  await expect(page.getByTestId('wall-slide').first()).toBeVisible()
  await expect(page).toHaveScreenshot('wall-mosaic.png', { maxDiffPixelRatio: 0.01 })
})
```

Requires the seeded demo album (fixed photo set) and `e2e_transition=0`. Update snapshots
deliberately with `npm run test:e2e:update-snapshots`, and eyeball the diff before
committing it.

**Commit the baselines of committed specs only.** A throwaway spec run with
`--update-snapshots` (a probe, a capture for a mock-up) writes its PNGs under
`tests/e2e/__screenshots__/` like any other, and `git add tests/e2e` takes them along. The
"Visual regression (wall)" job compared how many baselines the merge base carries with how many it
renders, so an orphan folder (`zz-probe.spec.ts/` in the #440 rebaseline) turned that job red on **every** later
pull request. Since 3.12.0 the job counts only baselines whose spec exists and names an orphan as a warning: read
the warnings, and delete the orphan. Before committing, check that
each folder under `__screenshots__/<project>/` names a spec that exists. Delete a
throwaway spec and its screenshots before you commit anything else.

**Pin every input that reaches the pixels, and assert the surface is in the state you
pinned.** Three of them have cost red jobs on pull requests that touched no rendering.

_The shutter._ `animations: 'disabled'` does not freeze an animation — it calls `finish()`
and photographs the **last** frame, so a baseline taken while something is running is a
baseline of whichever side of that jump the machine reached. `e2e_transition=0` covers the
crossfade, the mosaic's fade and the polaroid's landing, because all three are timed from
`--wall-transition`. It does **not** cover the two animations timed from the _slide
interval_ (trap 6): the filmstrip's drift and the spotlight's Ken Burns. Both need
`e2e_interval=0`, which makes `useSlideshow` report no cadence so neither animation is
mounted at all, and the shot then asserts `data-motion="still"` before the shutter so the
pinning cannot be removed silently. Note that `e2e_interval` does not shorten the zoom:
`kenBurnsDurationMs` is computed on the server and the hook never reaches it, which is
exactly why "a very long interval" was not a pin.

_What the server minted._ Nothing has to be animating. A polaroid print's tilt is a static
hash of its photo id, and under `E2E_HOOKS` ids come from a counter that is per process
while the server is per **worker** — so the angles depended on which other tests that
worker took first. A spec whose pixels contain anything the server minted (a photo id, a
join code) uses `freshServerTest` from `../fixtures/app`, which gives that test a server
of its own — and asserts what that buys rather than trusting it: the album's join code is
`000001` and the polaroid's prints are photographs six, five and four. Put the
worker-scoped `test` back and those fail by name, before any pixel is compared.

_What looks unpinnable._ Usually a product bug in disguise, so diagnose it before you
mask it. The join card's QR was built in the browser from `window.location.origin`, i.e.
the test server's ephemeral port, and it sat in eight of twelve baselines. Masking that
rectangle was available and wrong — it is the one region on this wall whose correctness a
guest's evening depends on. The wall was asking the wrong question: the QR now comes from
`joinUrl` on the wall response, built from `PUBLIC_URL`, which is what a projector on a
venue LAN needed anyway, and the visual fixture pins it by starting its servers with a
fixed `PUBLIC_URL`.

See `docs/TESTING.md` for what all three cost, with the numbers.

## Flake policy

`retries: 2` in CI, `0` locally. A test that needs a retry locally is broken — fix it,
do not retry it. Common causes here, in order: a missing auto-retrying assertion, a
`waitForTimeout`, shared state between workers, or an unseeded clock.

Never `test.skip` a failing e2e without an issue link and a comment stating what
broke.

## Checklist

- [ ] The journey crosses at least two surfaces, or asserts something no cheaper ring can.
- [ ] Real server, throwaway DB and media root, disposed in the fixture.
- [ ] Role/label selectors first; `data-testid` only where there is no accessible identity.
- [ ] No `waitForTimeout`; auto-retrying assertions only.
- [ ] Asserts a negative as well as a positive (nothing published without a decision).
- [ ] `@smoke` tag if it must run on every push.
- [ ] Security journeys updated when authorization changes.
- [ ] `npm run test:e2e` green locally before pushing.
