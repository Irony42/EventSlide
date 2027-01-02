import { expect, type Page } from '@playwright/test'
import { test } from '../fixtures/base'
import {
  aClientAccount,
  aGuestOf,
  bytesOfFile,
  createLiveEvent,
  uploadPhoto,
  type ClientAccount,
} from '../fixtures/clients'
import { aPhoto } from '../fixtures/media'
import {
  currentStep,
  enrolOperator,
  HOSTED,
  totp,
  type OperatorFactor,
} from '../fixtures/operatorFactor'
import { startTestApp, type TestApp } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The operator's console, end to end (roadmap §10.4; free plan G2-15, paid plan P3-16): the
 * maintainer, in a browser, on the hosted instance's configuration.
 *
 * One journey, because it is one person's evening. The operator signs in with their password and
 * the code from their authenticator, opens the console from the account menu, reads the box's
 * clients, suspends one, and lifts the suspension: a real server, a real SQLite file, the real
 * session store, a real TOTP check (the spec's authenticator shares no line with the product's:
 * `fixtures/operatorFactor.ts`), the real bundle.
 *
 * What only this ring can show:
 *
 * - **The step-up is one prompt for a session of writes.** The first write meets `403
 *   auth.stepUpRequired`, the prompt opens, a recovery code confirms it and the write goes
 *   through; the second write, a minute later in the same session, opens no prompt at all.
 * - **A suspension takes a client's wall off the public, and lifting it brings it back**, seen from
 *   a stranger's side of the wall's own route, which the console never touches.
 * - **The console is blind to what a client made.** While the operator navigates it, not one
 *   request leaves for `/api/events/*` or `/api/gallery*`, no `<img>` or `<video>` is ever in the
 *   page, and neither the slug, nor the join code, nor the name of the client's live event is
 *   anywhere in what is shown (the tenant-isolation criterion of P3-16).
 */

const EVENT_NAME = 'Mariage Marguerite-et-Anselme'
const EVENT_SLUG = 'mariage-marguerite-et-anselme'

/** A path nobody wrote under `/api/events`: what a stranger is told about an event that is not there. */
const UNKNOWN_WALL = '/api/events/personne-ne-lit-ceci/wall'

test.describe('the operator’s console', () => {
  let booted: TestApp | undefined
  let factor: OperatorFactor
  let clientName: string
  let joinCode: string
  let host: ClientAccount
  let photoId: string

  /** The server this worker booted: only the desktop project boots one. */
  const box = (): TestApp => {
    if (booted === undefined) throw new Error('this project booted no server')
    return booted
  }

  // eslint-disable-next-line no-empty-pattern -- Playwright reads the first parameter's destructuring to know which fixtures are wanted, so it has to be a pattern even when it is empty.
  test.beforeEach(async ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium-desktop',
      'One project is enough: the console is a laptop screen, and each project boots a server of its own',
    )
  })

  // eslint-disable-next-line no-empty-pattern -- same reason as the beforeEach above.
  test.beforeAll(async ({}, testInfo) => {
    // The other projects skip every test below, and would otherwise boot a server, an account and
    // an enrolment for nothing.
    if (testInfo.project.name !== 'chromium-desktop') return
    booted = await startTestApp({ worker: testInfo.workerIndex, env: HOSTED })
    const app = booted

    // A client that holds a live event, made before the operator has an authenticator: the helper
    // signs the operator in over the API with the password alone, as a box that has not asked for
    // a second factor yet would let it.
    const client = await aClientAccount(app, { maxEvents: 3 })
    const event = await createLiveEvent(client, { name: EVENT_NAME, slug: EVENT_SLUG })
    joinCode = event.joinCode
    host = client
    // One photograph a guest sent, whose id is what a report would quote.
    const guest = await aGuestOf(app, event.joinCode)
    const sent = await uploadPhoto(
      guest,
      EVENT_SLUG,
      await bytesOfFile(await aPhoto('retrait', 800, 600)),
    )
    const results = sent.body['results']
    const first = Array.isArray(results) ? (results[0] as Record<string, unknown>) : undefined
    const id = first?.['photoId'] ?? first?.['id']
    if (typeof id !== 'string') throw new Error('the photograph was not accepted')
    photoId = id
    clientName = `Atelier ${client.email}`

    factor = await enrolOperator(app)
  })

  test.afterAll(async () => {
    await booted?.dispose()
  })

  /** The operator's own sign-in, through the real form: the password, then the code. */
  const signIn = async (page: Page): Promise<void> => {
    await page.goto(box().url('/login'))
    await page.getByLabel(fr.auth.email).fill(box().owner.email)
    await page.getByLabel(fr.auth.password).fill(box().owner.password)
    await page.getByRole('button', { name: fr.auth.submit }).click()

    // The password was right and no session exists yet: the page asks for the code. The step after
    // the one the enrolment spent, taken now.
    await page.getByLabel(fr.auth.secondFactorCode).fill(totp(factor.secret, currentStep() + 1))
    await page.getByRole('button', { name: fr.auth.secondFactorSubmit }).click()
    // Not `/admin/password`: a session stuck behind the forced rotation would satisfy a looser wait.
    await page.waitForURL(/\/admin(?:\/(?!password))?/)
  }

  const noContentOnScreen = async (page: Page): Promise<void> => {
    await expect(page.locator('img, video, picture, canvas, audio')).toHaveCount(0)
    const body = page.locator('body')
    await expect(body).not.toContainText(EVENT_SLUG)
    await expect(body).not.toContainText(EVENT_NAME)
    // As a word of its own. The test server mints ids and join codes from one counter
    // (`sequentialIdGenerator`), so the second code is `000002` and the second id starts with
    // `00000002`: a bare substring finds the code inside the id's first eight characters, which the
    // console prints on purpose (`shortId`). A code on screen would be a token of its own.
    await expect(body).not.toContainText(new RegExp(`(?<![0-9A-Za-z])${joinCode}(?![0-9A-Za-z])`))
  }

  test('an operator signs in with their authenticator, reads the clients, suspends one and lifts it, and the console never touches what the client made', async ({
    browser,
    page,
    request,
  }) => {
    // What counts is what the console's own pages ask for. The dashboard the sign-in lands on reads
    // the operator's own events and, one by one, their presentation, and that is not the console:
    // those reads can still be in flight, or start, after the click that opens the menu. So a request
    // is attributed by **the address of the page that issued it, at the instant it was issued**: only
    // one made while the page is under `/admin/site` is the console's. (An index taken at a click
    // mistook a late request of the dashboard for the console's: 1 run in 5.)
    const fromTheConsole: string[] = []
    page.on('request', (made) => {
      const url = new URL(made.url())
      if (!url.pathname.startsWith('/api/')) return
      if (new URL(made.frame().url()).pathname.startsWith('/admin/site')) {
        fromTheConsole.push(url.pathname)
      }
    })

    await signIn(page)

    // ---- into the console, from the account menu -------------------------------------

    await page.getByRole('button', { name: fr.auth.accountMenu }).click()
    await page.getByRole('link', { name: fr.site.menuLink }).click()
    await expect(page.getByRole('heading', { level: 1, name: fr.site.clientsTitle })).toBeVisible()
    await expect(page.getByText(fr.site.consoleIntro)).toBeVisible()

    // ---- the overview: shapes and sizes ---------------------------------------------

    const row = page.getByRole('row', { name: new RegExp(clientName) })
    await expect(row).toBeVisible()
    await expect(row.getByText(fr.site.statusActive)).toBeVisible()
    await noContentOnScreen(page)

    // The client's public wall answers while the client is in good standing.
    expect((await request.get(box().url(`/api/events/${EVENT_SLUG}/wall`))).status()).toBe(200)

    // ---- the statistics page: the box's own figures, and still no content (spec 44) ----

    // The client's wall, open on a projector of its own: a stranger's browser, not the operator's.
    const projector = await browser.newContext()
    const projected = await projector.newPage()
    const streaming = projected.waitForResponse((response) =>
      response.url().endsWith(`/api/events/${EVENT_SLUG}/stream`),
    )
    await projected.goto(box().url(`/e/${EVENT_SLUG}/display`))
    expect((await streaming).status()).toBe(200)

    await page.getByRole('link', { name: fr.siteStats.nav }).click()
    await expect(page.getByRole('heading', { level: 1, name: fr.siteStats.title })).toBeVisible()
    // The server under test pins the machine's load, loop delay and memory ceiling (`E2E_HOOKS`,
    // `pinnedLoadServerProbe.ts`), so a busy runner does not speak for it: a healthy box says so.
    await expect(page.getByText(fr.siteStats.server.health.ok, { exact: true })).toBeVisible()
    // The two 24-hour charts are drawn (an `<svg role="img">`, not an `<img>`), and the disk is read.
    // The label is matched up to its first comma: the accessible name is whitespace-normalised, so a
    // no-break space inside the label would never match, and the chart appends its figures.
    const curveName = fr.siteStats.server.memory.curveLabel.split(',')[0] ?? ''
    await expect(page.getByRole('img', { name: new RegExp(`^${curveName}`) }).first()).toBeVisible()
    await expect(page.getByRole('meter', { name: fr.siteStats.server.disk.title })).toBeVisible()
    // Whose wall is open: the client, by a link to its page, and one screen. Never the event's name.
    const openWall = page
      .getByRole('table', { name: fr.siteStats.server.walls.byEvent })
      .getByRole('row', { name: new RegExp(clientName) })
    await expect(openWall.getByRole('link', { name: clientName })).toBeVisible()
    await expect(openWall.getByRole('cell').last()).toHaveText('1')
    await projector.close()
    // The instance's own figures (T2): the Activité part reads `/api/site/stats`, draws the heatmap, and
    // the operator's choice of period reads it again. Counts only: nothing here names an event.
    const activity = fr.siteStats.instance
    await expect(page.getByRole('heading', { name: activity.activity.title })).toBeVisible()
    await expect(page.getByText(activity.activity.photos, { exact: true })).toBeVisible()
    await expect(
      page.getByRole('img', { name: new RegExp(`^${activity.heat.label}`) }),
    ).toBeVisible()
    const albums = page.locator('#stats-albums')
    await expect(albums.getByText(activity.periodNamed(activity.period['30d']))).toBeVisible()
    const periodRead = page.waitForResponse((response) =>
      response.url().includes('/api/site/stats?period=7d'),
    )
    await page.getByRole('radio', { name: activity.period['7d'] }).check({ force: true })
    expect((await periodRead).status()).toBe(200)
    // The figures were read again for the period named: every part says so, and none is left busy.
    await expect(albums.getByText(activity.periodNamed(activity.period['7d']))).toBeVisible()
    await expect(albums.locator('[aria-busy="true"]')).toHaveCount(0)
    await noContentOnScreen(page)
    await page.getByRole('link', { name: fr.site.navClients, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: fr.site.clientsTitle })).toBeVisible()

    // ---- the client's own page: its event as a shape ---------------------------------

    await row.getByRole('link', { name: clientName }).click()
    await expect(page.getByRole('heading', { level: 1, name: clientName })).toBeVisible()
    await expect(page.getByRole('table', { name: fr.site.eventsTableLabel })).toBeVisible()
    // In the events table: "live" is also in the client's own summary ("1 (1 en direct)").
    await expect(
      page
        .getByRole('table', { name: fr.site.eventsTableLabel })
        .getByText(fr.site.eventStatuses.live),
    ).toBeVisible()
    // The client's figures (spec 44): the card of totals, and the rhythm of its one evening, as counts.
    const figures = page
      .getByRole('heading', { name: fr.site.clientStats.title })
      .locator('xpath=ancestor::section[1]')
    await expect(figures).toContainText(fr.site.clientStats.photosOfHost(0))
    await expect(figures).toContainText(fr.site.clientStats.guestsOfTelegram(0))
    await expect(
      page
        .getByRole('table', { name: fr.site.eventsTableLabel })
        .getByRole('img', { name: fr.site.clientStats.rhythmPeak(1) }),
    ).toBeVisible()
    await noContentOnScreen(page)

    // ---- the first write: a confirmation is asked for, once --------------------------

    await page.getByRole('button', { name: fr.site.suspend }).click()
    const confirmation = page.getByRole('dialog', { name: fr.site.suspendTitle })
    await expect(confirmation).toContainText(fr.site.suspendBody)
    await confirmation.getByRole('button', { name: fr.site.suspend }).click()

    const prompt = page.getByRole('dialog', { name: fr.site.stepUpTitle })
    await expect(prompt).toBeVisible()
    await prompt.getByLabel(fr.auth.password).fill(box().owner.password)
    // A recovery code: it confirms a step-up as well as an app's code does, and it is what a
    // spec uses for the third code in a row, which the window of the clock cannot give.
    await prompt.getByRole('button', { name: fr.auth.secondFactorRecoveryToggle }).click()
    await prompt.getByLabel(fr.auth.recoveryCode).fill(factor.recoveryCodes[0] ?? '')
    await prompt.getByRole('button', { name: fr.auth.stepUpSubmit }).click()

    // The very write that was refused went through on that confirmation.
    await expect(page.getByText(fr.site.suspended)).toBeVisible()
    await expect(page.getByText(fr.site.statusSuspended).first()).toBeVisible()
    await expect(page.getByRole('button', { name: fr.site.resume })).toBeVisible()

    // The public wall is gone, exactly as an event that was never there.
    const wall = await request.get(box().url(`/api/events/${EVENT_SLUG}/wall`))
    const nothing = await request.get(box().url(UNKNOWN_WALL))
    expect(wall.status()).toBe(404)
    expect(await wall.json()).toEqual(await nothing.json())

    // ---- the second write: no prompt, because the session was confirmed a moment ago -----

    await page.getByRole('button', { name: fr.site.resume }).click()
    await page
      .getByRole('dialog', { name: fr.site.resumeTitle })
      .getByRole('button', { name: fr.site.resume })
      .click()

    await expect(page.getByText(fr.site.resumed)).toBeVisible()
    await expect(page.getByRole('button', { name: fr.site.suspend })).toBeVisible()
    await expect(page.getByRole('dialog', { name: fr.site.stepUpTitle })).toHaveCount(0)
    expect((await request.get(box().url(`/api/events/${EVENT_SLUG}/wall`))).status()).toBe(200)

    // ---- the log says both, in words --------------------------------------------------

    // The section link, not the client page's "see this client's log". And the log's own lines:
    // "Client suspendu." is also the toast's sentence, which is still on screen for a few seconds.
    await page
      .getByRole('navigation', { name: fr.site.navLabel })
      .getByRole('link', { name: fr.site.navAudit })
      .click()
    const log = page.locator('ol')
    await expect(log.getByText(fr.site.actions['client.suspended'])).toBeVisible()
    await expect(log.getByText(fr.site.actions['client.resumed'])).toBeVisible()
    await noContentOnScreen(page)

    // ---- the takedown screen: an event by its slug, a photograph by its id -----------------

    await page
      .getByRole('navigation', { name: fr.site.navLabel })
      .getByRole('link', { name: fr.site.takedownNav })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: fr.site.takedownTitle })).toBeVisible()

    // The photograph first: the host sees it, then does not. Its id is typed as a report quotes it.
    const hostSees = async (): Promise<boolean> =>
      JSON.stringify((await host.api.get(`/api/events/${EVENT_SLUG}/photos`)).body).includes(
        photoId,
      )
    expect(await hostSees()).toBe(true)
    await page.getByLabel(fr.site.takedownPhotoLabel).fill(photoId)
    await page.getByRole('button', { name: fr.site.takedownPhotoAction }).click()
    await page.getByRole('button', { name: fr.site.takedownPhotoDown }).click()
    const photoDialog = page.getByRole('dialog', { name: fr.site.takedownOps.photoDown.title })
    await expect(photoDialog).toContainText(fr.site.takedownOps.photoDown.body)
    // No reason, no act.
    await expect(
      photoDialog.getByRole('button', { name: fr.site.takedownOps.photoDown.confirm }),
    ).toBeDisabled()
    await photoDialog.getByLabel(fr.site.takedownReason, { exact: true }).fill('Signalement reçu')
    await photoDialog.getByRole('button', { name: fr.site.takedownOps.photoDown.confirm }).click()
    await expect(page.getByRole('button', { name: fr.site.takedownPhotoUp })).toBeVisible()
    expect(await hostSees()).toBe(false)

    // The event, found by its slug and never shown by it.
    // The states are read inside the event's own row: the photograph's row above is still on screen
    // and wears the same "Retiré" badge, so a page-wide text lookup finds two.
    const eventRow = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: fr.site.takedownEventHeading('').trim() }) })
    await page.getByLabel(fr.site.takedownEventLabel).fill(EVENT_SLUG)
    await page.getByRole('button', { name: fr.site.takedownEventAction }).click()
    await expect(eventRow.getByText(fr.site.takedownStateFree, { exact: true })).toBeVisible()
    await noContentOnScreen(page)
    await page.getByRole('button', { name: fr.site.takedownEventDown }).click()
    const eventDialog = page.getByRole('dialog', { name: fr.site.takedownOps.eventDown.title })
    await eventDialog.getByLabel(fr.site.takedownReason, { exact: true }).fill('Signalement reçu')
    await eventDialog.getByRole('button', { name: fr.site.takedownOps.eventDown.confirm }).click()
    await expect(eventRow.getByText(fr.site.takedownStateDown, { exact: true })).toBeVisible()

    // Down: the wall is the same answer as an event that is not there, and so is the host's own view.
    const downWall = await request.get(box().url(`/api/events/${EVENT_SLUG}/wall`))
    expect(downWall.status()).toBe(404)
    expect(await downWall.json()).toEqual(await (await request.get(box().url(UNKNOWN_WALL))).json())
    expect((await host.api.get(`/api/events/${EVENT_SLUG}`)).status).toBe(404)

    // Held and put back, which are two more acts and two more lines.
    await page.getByRole('button', { name: fr.site.takedownHold }).click()
    const holdDialog = page.getByRole('dialog', { name: fr.site.takedownOps.purgeHold.title })
    await holdDialog.getByLabel(fr.site.takedownReason).fill('Conservation demandée')
    await holdDialog.getByRole('button', { name: fr.site.takedownOps.purgeHold.confirm }).click()
    await expect(eventRow.getByText(fr.site.takedownStateHeld, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: fr.site.takedownEventUp }).click()
    const upDialog = page.getByRole('dialog', { name: fr.site.takedownOps.eventUp.title })
    await upDialog.getByLabel(fr.site.takedownReason).fill('Fausse alerte')
    await upDialog.getByRole('button', { name: fr.site.takedownOps.eventUp.confirm }).click()
    await expect(eventRow.getByText(fr.site.takedownStateUp, { exact: true })).toBeVisible()
    expect((await request.get(box().url(`/api/events/${EVENT_SLUG}/wall`))).status()).toBe(200)
    await noContentOnScreen(page)

    // ---- and all of it without the console ever asking for what a client made -----------

    expect(fromTheConsole.some((path) => path.startsWith('/api/site/'))).toBe(true)
    expect(fromTheConsole.filter((path) => /^\/api\/(events|gallery)/.test(path))).toEqual([])
  })

  test('an operator who has not enrolled is sent to enrol, and is not shown a console of refusals', async ({
    page,
  }, testInfo) => {
    // Its own box: the one above has an operator who enrolled. Here the box requires a second
    // factor of an operator who has none yet, so the password alone opens a session that every
    // `/api/site` route refuses (`403 auth.secondFactorRequired`), and the console says what
    // to do about it instead of listing the refusals.
    const fresh = await startTestApp({ worker: testInfo.workerIndex, env: HOSTED })
    try {
      await page.goto(fresh.url('/login'))
      await page.getByLabel(fr.auth.email).fill(fresh.owner.email)
      await page.getByLabel(fr.auth.password).fill(fresh.owner.password)
      await page.getByRole('button', { name: fr.auth.submit }).click()
      await page.waitForURL(/\/admin(?:\/(?!password))?/)

      await page.goto(fresh.url('/admin/site'))

      await expect(page.getByRole('heading', { name: fr.site.factorTitle })).toBeVisible()
      await expect(page.getByText(fr.site.factorEnrol)).toBeVisible()
      await expect(page.getByRole('heading', { level: 1, name: fr.site.clientsTitle })).toHaveCount(
        0,
      )
      await expect(page.getByRole('alert')).toHaveCount(0)

      await page.getByRole('link', { name: fr.site.factorEnrolLink }).click()
      await expect(page).toHaveURL(/\/admin\/security$/)
    } finally {
      await fresh.dispose()
    }
  })
})
