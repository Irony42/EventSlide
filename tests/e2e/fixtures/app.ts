import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import { startTestApp, type EventCreation, type TestApp } from './startTestApp'
import { SUITE_LOCALE } from './suiteLocale'
import { SUPPORTED_LOCALES } from '../../../web/src/lib/i18n/locale'
import { TRANSLATIONS } from '../../../web/src/lib/i18n/testing/allTables'
import type { UiText } from '../../../web/src/lib/i18n/translations'
import { test as base } from './webkitStall'

/**
 * One server per Playwright worker, torn down with it.
 *
 * Worker-scoped rather than per-test: booting a server and running the migrations costs
 * a second or two, and a suite that pays that per test stops being run. Tests isolate
 * themselves by seeding their own event instead, which is cheap and closer to reality
 * — a real deployment serves several events from one process.
 */
export const test = base.extend<
  { surfaces: Surfaces },
  { app: TestApp; eventCreation: EventCreation }
>({
  /**
   * Who may create an event on this worker's server (`EVENT_CREATION`).
   *
   * An **option**, so a project can set it in `playwright.config.ts` the way it sets a
   * viewport: `chromium-client-members` re-runs the security specs under `clientMembers`,
   * which is the half of "tenant isolation holds under both policies" the default projects
   * cannot reach. Worker-scoped because the server is — a worker is booted once with one
   * policy, and Playwright starts a fresh worker for a project that asks for another.
   */
  eventCreation: ['anyAccount', { option: true, scope: 'worker' }],

  app: [
    async ({ eventCreation }, use, workerInfo) => {
      const app = await startTestApp({ worker: workerInfo.workerIndex, eventCreation })
      await use(app)
      await app.dispose()
    },
    { scope: 'worker' },
  ],

  surfaces: async ({ browser, app }, use) => {
    const surfaces = await openSurfaces(browser, app)
    const crashes = unexpectedAnswers(surfaces)
    await use(surfaces)
    await surfaces.dispose()
    expect(crashes, 'the server answered 500 to a page of this journey').toEqual([])
  },
})

export { expect } from '@playwright/test'

/**
 * The origin the visual suite's servers tell a guest's phone to use.
 *
 * Deliberately **not** the address those servers listen on. The wall's QR is built from
 * `PUBLIC_URL` (`toWallResponseDto`) rather than from the projector's own origin, so a
 * screen opened on `127.0.0.1:<ephemeral>` still prints a link a phone could act on — and
 * the bit pattern is the same in two renders of one commit, which is what a baseline over
 * that region needs. It was the last unpinned input in these shots and it sat in eight of
 * the twelve.
 *
 * Not a forged state, either: a fixed public address behind a listening address that is
 * not it *is* the reverse-proxied deployment, which is how most of these boxes run.
 * {@link startTestApp} otherwise passes its own base URL, which is the truth for a
 * directly reachable server and what the journeys should go on exercising.
 */
export const VISUAL_PUBLIC_URL = 'http://mur.eventslide.test'

/**
 * A server nobody else has touched, for one test.
 *
 * {@link test} above shares one per worker, which is right for a journey: booting a server
 * and running the migrations costs a second or two, and a suite that pays that per test
 * stops being run. It is wrong for a baseline. Under `E2E_HOOKS` the ids come from
 * `sequentialIdGenerator`, whose counters are per **process** — so what a test is handed
 * depends on how many calls preceded it on that server, and which other tests a worker
 * took first is the runner's decision rather than the spec's. A polaroid print's tilt is a
 * static hash of its photo id and the join code is drawn from the same generator, so two
 * renders of one commit disagreed by 243 291 pixels on a wall neither had touched.
 *
 * Here the event is always its server's first: the album is always photographs one to six
 * and the code is always {@link FIRST_JOIN_CODE}. The specs **assert** both rather than
 * trusting this comment — a fixture's promise that nothing checks is the defect class the
 * 55-mutation audit found every survivor behind.
 *
 * The cost is one server boot per test, twelve of them, in a job that already installs
 * Chromium and builds the application twice.
 */
export const freshServerTest = base.extend<{ surfaces: Surfaces; app: TestApp }>({
  // Playwright parses this parameter list to work out which fixtures the function depends
  // on, so the first argument must be a destructuring pattern even when empty — see the
  // note on `test` above.
  // eslint-disable-next-line no-empty-pattern -- Playwright's API requires it, see above.
  app: async ({}, use, testInfo) => {
    const app = await startTestApp({
      worker: testInfo.workerIndex,
      env: { PUBLIC_URL: VISUAL_PUBLIC_URL },
    })
    await use(app)
    await app.dispose()
  },

  surfaces: async ({ browser, app }, use) => {
    const surfaces = await openSurfaces(browser, app)
    await use(surfaces)
    await surfaces.dispose()
  },
})

/**
 * The join code a server with a fresh generator mints first.
 *
 * `sequentialIdGenerator.bytes` writes its own call number in the base the join code reads
 * its bytes in, so call one is `[0, 0, 0, 0, 0, 1]`, and `JoinCode.fromBytes` maps that
 * through `0123456789ABCDEFGHJKMNPQRSTVWXYZ`. Stated here because it is a property of the
 * generator; asserted by the specs because it is the property {@link freshServerTest}
 * exists to give them.
 */
export const FIRST_JOIN_CODE = '000001'

/** The nth photo id such a server mints, in the shape `sequentialIdGenerator` gives it. */
export const photoIdAt = (nth: number): string =>
  `f0000000-0000-4000-8000-${nth.toString(16).padStart(12, '0')}`

/**
 * Closes a context the way {@link Surfaces} does, swallowing only Playwright's own
 * artifact cleanup.
 *
 * A spec that opens a context of its own — the two reduced-motion baselines need
 * `reducedMotion: 'reduce'`, which is a context option — was closing it bare, and so had
 * none of the protection {@link openSurfaces} carries. On Windows that lost race turns a
 * suite whose assertions all passed into a red one, on a different test every run. It is
 * the same false red as the rest of this file's subject, arriving through the teardown
 * rather than through a pixel: it cost a render pass here, and the retry it provoked moved
 * the id counter and took the polaroid's tilts with it.
 */
export const closeQuietly = async (context: BrowserContext): Promise<void> => {
  try {
    await context.close()
  } catch (cause) {
    if (!isArtifactCleanupFailure(cause)) throw cause
  }
}

/**
 * The three screens, as three browser contexts.
 *
 * The product is three people looking at three screens at once, and most of its
 * interesting behaviour is the propagation between them. Modelling that literally —
 * separate contexts, so separate cookie jars — is what lets a journey assert that the
 * wall stays empty until the host decides, which a single-page test cannot express.
 */
export interface Surfaces {
  /** A phone. Its own cookie jar, so it holds a guest token and no session. */
  readonly guest: Page
  /** A laptop with a host session. */
  readonly host: Page
  /** The projector: no credentials at all, and no input device assumed. */
  readonly projector: Page
  dispose(): Promise<void>
}

/**
 * Whether a rejected `context.close()` is Playwright tidying its own recordings rather
 * than anything to do with this suite.
 *
 * `trace`/`video: 'retain-on-failure'` means a *passing* test's recordings are deleted
 * as its contexts close, and on Windows that cleanup intermittently loses a race with
 * itself: `browserContext.close` rejects with
 * `ENOENT ... .playwright-artifacts-N/traces/<id>-recordingN.trace` after the context is
 * already gone. It lands on whichever test happens to be closing at the time — a
 * different one on every run — so a suite whose assertions all passed goes red on a test
 * that did nothing wrong, and the reported failure count stops meaning anything. It
 * surfaced here only as the suite got greener: a failing test keeps its recordings, so
 * there is nothing to race over.
 *
 * Narrow on purpose. A recording that could not be deleted is not worth a red suite; any
 * other close failure still is, including one that leaves a browser behind.
 */
const isArtifactCleanupFailure = (cause: unknown): boolean =>
  cause instanceof Error &&
  cause.message.includes('ENOENT') &&
  cause.message.includes('playwright-artifacts')

/**
 * The context of a projected wall: a 1080p screen, drawn at one device pixel per CSS pixel.
 *
 * `deviceScaleFactor` is stated, not inherited. A manual `newContext()` keeps the *device* of the
 * project it runs under (user agent, touch, scale factor), so under `webkit-mobile` a 1920x1080
 * "projector" was painted at the iPhone's 3x: a 5760x3240 surface, 18.7 million pixels, for
 * a screen no phone has and a room never shows. WebKit paints those in software on a CI runner,
 * and the wall is the page that never stops animating (the aurora, the Ken Burns, the
 * crossfade). A second wall page, as `mixed-wall.spec.ts` opens, doubled it, and the next
 * navigation of any fresh context in that browser then waited for a `load` that did not come
 * until the 60 s test timeout. Measured on that journey at 12 workers with `--retries=0`, with
 * the machine loaded by a second copy of the same run: 3 hangs in 96 runs before, none in 144
 * after. The laptop's context gets the same, for the same reason; the guest's stays the phone
 * it is. No visual snapshot is affected: they run on `chromium-desktop`, which is already 1x.
 *
 * Shared with the journeys that open a second screen, so that the second screen is the same
 * kind of screen as the first.
 */
export const projectorContextOptions = (app: TestApp) =>
  ({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
    // The wall runs unattended; reduced motion is off so the crossfade and Ken Burns
    // are exercised as a room would see them.
    reducedMotion: 'no-preference',
  }) as const

/**
 * The `500`s the server answers to the three surfaces, filled as they come.
 *
 * A `500` is a defect of the server whatever the journey was looking at, and a page may recover from
 * one before any assertion sees it. The draft preview of an emptied book answered one in every run of
 * `book-editor.spec.ts`: it only showed as a rare click that missed its button, because the error's
 * bar pushed the page down under it. The other `5xx` are answers the server means (`503`).
 */
const unexpectedAnswers = (surfaces: Surfaces): readonly string[] => {
  const seen: string[] = []
  for (const page of [surfaces.guest, surfaces.host, surfaces.projector]) {
    page.context().on('response', (response) => {
      if (response.status() !== 500) return
      seen.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
    })
  }
  return seen
}

export const openSurfaces = async (browser: Browser, app: TestApp): Promise<Surfaces> => {
  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    baseURL: app.baseUrl,
    // Stated, not inherited. `use.locale` in `playwright.config.ts` reaches the `page`
    // and `context` fixtures and **not** a manual `newContext()`, so these three were
    // taking the language of whoever ran the suite. `suiteLocale.ts` has the argument.
    locale: SUITE_LOCALE,
  })
  const hostContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
  })
  const projectorContext = await browser.newContext(projectorContextOptions(app))

  const guest = await guestContext.newPage()
  const host = await hostContext.newPage()
  const projector = await projectorContext.newPage()

  // The host arrives signed in, because that is what `Surfaces.host` promises and what
  // every journey assumes when it navigates straight to an `/admin` address. Leaving it
  // anonymous made each of those navigations land on the login screen, and the failure
  // then surfaced as "moderation card not found" — a symptom several assertions away
  // from its cause.
  //
  // The guest and the projector are deliberately left with no credentials at all: a
  // guest earns a device token by joining, and a projector has nobody to log it in.
  //
  // Through the login endpoint, not the form: this is the setup of every journey, not the
  // journey under test, and the form made it the one place WebKit's stalls could fail them
  // all. On webkit-mobile the form's submit sometimes produced no navigation at all for the
  // 60 s test timeout ("Test timeout … while setting up "surfaces"", `waitForURL` at the
  // form path), in journeys that never look at the login (`event-stats.spec.ts`,
  // `guest-upload.spec.ts`, 12/11). The session is the real one the endpoint issues, never a
  // forged cookie; the form stays covered by `signInAsHost`, which journeys call themselves.
  await signInThroughTheApi(host, app)

  return {
    guest,
    host,
    projector,
    dispose: async () => {
      // `allSettled`, so one surface failing to close still closes the other two rather
      // than leaving them open for the rest of the worker's life.
      const outcomes = await Promise.allSettled([
        guestContext.close(),
        hostContext.close(),
        projectorContext.close(),
      ])

      for (const outcome of outcomes) {
        if (outcome.status !== 'rejected') continue
        const cause: unknown = outcome.reason
        if (isArtifactCleanupFailure(cause)) continue
        throw cause
      }
    },
  }
}

/** A copy label is prose, and prose contains `?`, `(` and `.`. */
const escapeForPattern = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

/**
 * One label, in any of the five languages, as a single pattern.
 *
 * The sign-in form used to be French whatever the browser asked for, so the helper below
 * could match `/Adresse e-mail/i` and be done. It is translated now, and
 * `playwright.config.ts` pins the suite to `fr-FR` — so a spec that sets its own locale
 * with `test.use({ locale })` and then signs in meets a German form and a French matcher,
 * and fails on a timeout twenty lines from the cause. This branch built exactly that trap
 * and walked into it the first time it wrote such a spec.
 *
 * Built from the tables rather than written out, so a reworded label cannot leave this
 * matching a sentence the form no longer shows.
 */
const inAnyLanguage = (pick: (text: UiText) => string): RegExp =>
  new RegExp(
    SUPPORTED_LOCALES.map((locale) => escapeForPattern(pick(TRANSLATIONS[locale]))).join('|'),
    'iu',
  )

/**
 * Signs a host in through the real login form.
 *
 * Not by injecting a cookie: the login path is part of what the suite covers, and a
 * fixture that forges a session would let a broken login ship green.
 */
export const signInAsHost = async (page: Page, app: TestApp): Promise<void> => {
  // Asked first, over the page's own cookies: a session that is still good is sent on by `/login`
  // (navigation pass H13), so there is no form to fill. `openSurfaces` signs `Surfaces.host` in
  // and most journeys call this again on it. Before H13 the form simply showed again; now it is
  // gone a moment after it appears, which Chromium's timing happened to survive and Firefox's
  // did not (`moderation.spec.ts`, firefox-desktop).
  const open = await page.request.get(app.url('/api/auth/me'))
  const alreadyIn =
    open.ok() && ((await open.json()) as { authenticated?: boolean }).authenticated === true
  try {
    await page.goto(app.url('/login'))
  } catch (cause) {
    // A session that is still good is sent on to the admin area (H13), and Playwright rejects
    // a `goto` that another navigation overtakes: "Navigation to /login is interrupted by
    // another navigation to /admin". That is the destination this call is after, reached a
    // little early: the host page was already there and its own router was still settling when
    // `/login` was asked for (seen in 2 of 240 loaded runs of `mixed-wall.spec.ts`, even with
    // `waitUntil: 'commit'`, so the overtaking happens before the commit). Only that one message
    // is let through, and only when the session is known to be good; the wait and the render
    // check below still decide whether the host arrived. A navigation that never came, or one
    // to anywhere else, still throws.
    const interruptedByAdmin = /interrupted by another navigation to "[^"]*\/admin/u.test(
      cause instanceof Error ? cause.message : '',
    )
    if (!alreadyIn || !interruptedByAdmin) throw cause
  }
  if (alreadyIn) {
    await page.waitForURL(ADMIN_AREA)
    await adminPageHasRendered(page)
    return
  }
  await page.getByLabel(inAnyLanguage((text) => text.auth.email)).fill(app.owner.email)
  await page.getByLabel(inAnyLanguage((text) => text.auth.password)).fill(app.owner.password)
  await page.getByRole('button', { name: inAnyLanguage((text) => text.auth.submit) }).click()
  // Deliberately not `/\/admin/`: `/admin/password` matches that too, so a host stuck
  // behind the forced-rotation gate would satisfy the wait and then fail at whatever the
  // test asserted next, twenty lines away from the cause. The fixture rotates the
  // bootstrap password at boot (see `OWNER_SETTLED_PASSWORD`), so landing here means
  // something regressed, and it should say so.
  await page.waitForURL(ADMIN_AREA)
  await adminPageHasRendered(page)
}

/**
 * Signs the host's surface in through `POST /api/auth/login`, then opens the admin area.
 *
 * `page.request` shares the browser context's cookies, so the session the endpoint issues is the
 * page's. The page is then left where the form used to leave it, on the rendered admin area,
 * because journeys may start from there. `commit` rather than `load`, because a WebKit page that
 * stalls may never fire `load` (see `playwright.config.ts`): the rendered heading is the check.
 */
const signInThroughTheApi = async (page: Page, app: TestApp): Promise<void> => {
  const response = await page.request.post(app.url('/api/auth/login'), {
    headers: await csrfHeaders(page.request, app),
    data: { email: app.owner.email, password: app.owner.password },
  })
  if (!response.ok()) {
    throw new Error(`the host's sign-in answered ${response.status()}: ${await response.text()}`)
  }
  // The answer says what the form's landing used to show: a session for an account that may use
  // the console. A second factor asked for (no session) or a password still to change (the gate at
  // `/admin/password`) means the fixture's own setup regressed, and is said here rather than at
  // whatever a journey asserts next.
  const answer = (await response.json()) as {
    readonly mustChangePassword?: boolean
    readonly secondFactorRequired?: boolean
  }
  if (answer.secondFactorRequired === true || answer.mustChangePassword !== false) {
    throw new Error(`the host's sign-in opened no usable session: ${JSON.stringify(answer)}`)
  }
  await page.goto(app.url('/admin'), { waitUntil: 'commit' })
  await page.waitForURL(ADMIN_AREA, { waitUntil: 'commit' })
  await adminPageHasRendered(page)
}

/**
 * The page the sign-in landed on has drawn its heading, so nothing of it is still loading.
 *
 * The URL changes the moment the router navigates, while the page's lazy script and stylesheet are
 * still on their way. A `goto` made at that instant cancels the stylesheet, the page reads that as
 * a stale bundle (`crashRecovery.ts`) and reloads itself at the address it was on: a navigation to
 * `/admin` that interrupts the test's own `goto` (webkit-mobile, `display-wall.spec.ts`).
 */
const adminPageHasRendered = async (page: Page): Promise<void> => {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

/**
 * Where a signed-in host lands: `/admin` or below it, never `/admin/password`, which a bare
 * `/\/admin/` would also match (see the comment in `signInAsHost`).
 */
const ADMIN_AREA = /\/admin(?:\/(?!password))?/

/**
 * Types the guest's first name on the join page, once the page has finished resolving the code.
 *
 * `/join/<code>` resolves the code the moment it mounts and swaps the form for the event's
 * welcome. A `fill` that lands in that swap writes into the element React is about to remove:
 * the field is empty again on the welcome, "Rejoindre" then continues anonymously, and the
 * photo ends up on the wall without its sender. Three CI traces of the webkit-mobile job show
 * exactly that — one `POST /api/join` with `displayName: null`, sent 16 ms before the fill.
 * So wait for the welcome, then fill, then check the value stuck.
 */
export const enterJoinName = async (page: Page, displayName: string): Promise<void> => {
  await expect(page.getByRole('heading', { level: 1, name: /^Bienvenue/ })).toBeVisible()
  const field = page.getByLabel(/Votre prénom/i)
  await field.fill(displayName)
  await expect(field).toHaveValue(displayName)
}

/**
 * Joins an event as a guest, through the real join page.
 *
 * `displayName` omitted means an anonymous guest, which is a supported path and worth
 * exercising rather than always naming somebody.
 */
export const joinAsGuest = async (
  page: Page,
  app: TestApp,
  joinCode: string,
  displayName?: string,
): Promise<void> => {
  await page.goto(app.url(`/join/${joinCode}`))
  if (displayName !== undefined) {
    await enterJoinName(page, displayName)
  }
  await page.getByRole('button', { name: /Rejoindre/i }).click()
  await page.waitForURL(/\/e\/[^/]+\/upload/)
}

/**
 * The display URL a projector is left on, with the query a test needs on it.
 *
 * The two timing hooks make the wall assertable without waiting ten real seconds a
 * slide. They are only honoured when the server was started with `E2E_HOOKS=1`, and the
 * config module refuses to boot production with that flag set — so they cannot leak
 * into a real deployment.
 *
 * `layout` is not a test hook: it is the product's own way of pointing a kiosk at a
 * layout, read in the browser by `web/src/features/wall/hooks/useLayoutParam.ts` and
 * sent to no API. An unknown value is ignored there, which is why a spec may pass one.
 */
export const wallUrl = (
  app: TestApp,
  slug: string,
  options: { layout?: string; intervalMs?: number; transitionMs?: number; decor?: 'off' } = {},
): string => {
  const query = new URLSearchParams()
  if (options.layout !== undefined) query.set('layout', options.layout)
  // The wall's decor, pinned off for a baseline that is about something else and whose wall must advance.
  if (options.decor === 'off') query.set('e2e_fx', 'off')
  query.set('e2e_interval', String(options.intervalMs ?? 250))
  query.set('e2e_transition', String(options.transitionMs ?? 0))
  return app.url(`/e/${slug}/display?${query.toString()}`)
}

/**
 * The CSRF header a mutating request has to carry, for a spec that drives the API
 * directly instead of through a page.
 *
 * Not a workaround. Double-submit CSRF is checked *before* anything that acts on
 * identity, which is the right order — an integrity check on the request has to pass
 * before the server decides what the caller may do. The consequence for a test is that
 * a raw `request.post` with no token is refused with `request.csrfMissing` long before
 * it reaches the control the test is about, so a spec asserting `event.notFound` for a foreign token or a
 * 401 never gets there and reads as a product failure.
 *
 * A browser sends this pair automatically; `APIRequestContext` does not. `es_csrf` is
 * readable by design, because guests have no session to bind a token to.
 */
export const csrfHeaders = async (
  api: APIRequestContext,
  app: TestApp,
): Promise<Record<string, string>> => {
  // Any GET issues the cookie; this one is public and cheap.
  await api.get(app.url('/api/auth/me'))
  const cookies = await api.storageState().then((state) => state.cookies)
  const token = cookies.find((cookie) => cookie.name === 'es_csrf')?.value
  if (token === undefined) throw new Error('the server issued no es_csrf cookie')
  return { 'x-csrf-token': token }
}
