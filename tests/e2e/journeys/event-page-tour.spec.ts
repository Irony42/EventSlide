import type { Locator, Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { aPlainAccount, createEvent, INVITED_ACCOUNT_PASSWORD } from '../fixtures/clients'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The first visit to an event's page opens a short guided tour, once per **account**.
 *
 * Ring 6 for two things no cheaper ring sees. The geometry: the bubble and every one of its
 * buttons stay on the screen and inside the bubble at every step, on the laptop and on the phone
 * (the first mock-up had a "Suivant" sticking out of it). And the memory: the tour is left on one
 * device and is not offered again on another, because what was seen lives on the server
 * (`POST /api/auth/tours/:tour`, `toursSeen` on `GET /api/auth/me`), not in a browser.
 *
 * The bootstrap owner has seen it (`startTestApp.ts`), so the account here is a new one, invited
 * the way the product makes accounts, and the owner of a draft event it created itself.
 */

const signIn = async (page: Page, app: TestApp, email: string): Promise<void> => {
  const response = await page.request.post(app.url('/api/auth/login'), {
    headers: await csrfHeaders(page.request, app),
    data: { email, password: INVITED_ACCOUNT_PASSWORD },
  })
  expect(response.ok(), `the account signs in: ${response.status()}`).toBe(true)
}

/**
 * The bubble is on the screen, and every button is inside it — once the step has settled: a step
 * scrolls its region into view, and the light and the bubble follow on the next frame.
 */
const expectContained = async (page: Page, bubble: Locator): Promise<void> => {
  await expect(async () => {
    await contained(page, bubble)
  }).toPass({ timeout: 5_000 })
}

const contained = async (page: Page, bubble: Locator): Promise<void> => {
  const viewport = page.viewportSize()
  const box = await bubble.boundingBox()
  if (viewport === null || box === null) throw new Error('the tour was never laid out')
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)

  for (const button of await bubble.getByRole('button').all()) {
    const inner = await button.boundingBox()
    if (inner === null) throw new Error('a button of the tour was never laid out')
    expect(inner.x).toBeGreaterThanOrEqual(box.x)
    expect(inner.y).toBeGreaterThanOrEqual(box.y)
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
    expect(inner.y + inner.height).toBeLessThanOrEqual(box.y + box.height + 0.5)
  }
}

/**
 * The lit region and the bubble do not overlap: the bubble is there to say what the region is, so
 * it must leave the region visible (on a phone the sheet used to sit exactly on the tab bar). A
 * step that lights nothing has no region to cover, and a region too tall to fit beside the sheet
 * is left out.
 */
const expectLitRegionClear = async (page: Page, bubble: Locator, step: string): Promise<void> => {
  await expect(async () => {
    // The light itself, never the full-screen dim layer a step without a lit region shows.
    await expect(page.getByTestId('guided-tour-dim')).toHaveCount(0)
    const light = page.getByTestId('guided-tour-light')
    await expect(light).toHaveCount(1)
    const region = await light.boundingBox()
    const sheet = await bubble.boundingBox()
    if (region === null || sheet === null) throw new Error('the tour was never laid out')
    // A region taller than the room above and below it (the "Maintenant" and access cards fill a phone)
    // cannot be kept clear by any placement: only that one step is excused.
    const viewport = page.viewportSize()
    if (viewport === null) throw new Error('no viewport')
    const room = Math.max(region.y, viewport.height - (region.y + region.height))
    if (viewport.width <= 768 && sheet.height + 16 > room) {
      expect(
        [fr.admin.tourNowTitle, fr.admin.tourAccessTitle],
        'only the two cards that fill a phone may be too big to clear',
      ).toContain(step)
      return
    }
    const apart =
      region.y + region.height <= sheet.y + 0.5 ||
      sheet.y + sheet.height <= region.y + 0.5 ||
      region.x + region.width <= sheet.x + 0.5 ||
      sheet.x + sheet.width <= region.x + 0.5
    expect(apart, `the bubble covers the lit region: ${JSON.stringify({ region, sheet })}`).toBe(
      true,
    )
  }).toPass({ timeout: 5_000 })
}

test('a host is shown the event page once, on their first visit, and not again on another device', async ({
  app,
  page,
  browser,
}) => {
  const account = await aPlainAccount(app)
  const { slug } = await createEvent(account)
  // Each step scrolls at once rather than smoothly, so what is measured is where it lands.
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await signIn(page, app, account.email)
  await page.goto(app.url(`/admin/events/${slug}`))

  const tour = page.getByRole('dialog')
  await expect(tour).toHaveAccessibleName(fr.admin.tourWelcomeTitle)
  await expectContained(page, tour)

  // Nothing on the page can be pressed from under the tour: a click aimed at "Ouvrir aux
  // invités" lands on the tour's layer, so no confirmation opens and the event stays a draft.
  const goLive = await page.locator('[data-tour="lifecycle"] button').first().boundingBox()
  if (goLive === null) throw new Error('the lifecycle button was never laid out')
  await page.mouse.click(goLive.x + goLive.width / 2, goLive.y + goLive.height / 2)
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(tour).toHaveAccessibleName(fr.admin.tourWelcomeTitle)
  const event = await account.api.get(`/api/events/${slug}`)
  expect(event.body['status']).toBe('draft')

  // Through every stop of a draft owner's tour, each laid out where it fits.
  // On a phone the side menu is not there: the evening is the « Soirée » tab, and the tab bar is
  // the overview, each with words of its own.
  const phone = (page.viewportSize()?.width ?? 1280) < 640
  const stops = [
    fr.admin.tourNowTitle,
    fr.admin.tourAccessTitle,
    fr.admin.tourOpenTitle,
    phone ? fr.admin.tourEveningPhoneTitle : fr.admin.tourEveningTitle,
    fr.admin.tourOverviewTitle,
    fr.admin.tourEndTitle,
  ]
  await tour.getByRole('button', { name: fr.ui.tourStart }).click()
  for (const [index, title] of stops.entries()) {
    await expect(tour).toHaveAccessibleName(title)
    await expectContained(page, tour)
    await expectLitRegionClear(page, tour, title)
    if (index < stops.length - 1) {
      await tour.getByRole('button', { name: fr.ui.tourNext }).click()
    } else {
      // Finished, and told to the server before anything reloads: the write is what the rest of
      // this journey is about.
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/api/auth/tours/eventPage')),
        tour.getByRole('button', { name: fr.ui.tourFinish }).click(),
      ])
    }
  }
  await expect(tour).toHaveCount(0)
  // Focus is on the button that brings it back.
  await expect(page.getByRole('button', { name: fr.admin.tourButton })).toBeFocused()

  // The same page again: not offered by itself.
  await page.reload()
  await expect(page.getByRole('button', { name: fr.admin.tourButton })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Another device, the same account: not offered either.
  const other = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  try {
    const phone = await other.newPage()
    await signIn(phone, app, account.email)
    await phone.goto(app.url(`/admin/events/${slug}`))
    const replay = phone.getByRole('button', { name: fr.admin.tourButton })
    await expect(replay).toBeVisible()
    await expect(phone.getByRole('dialog')).toHaveCount(0)

    // The button replays it whenever, and nothing on the page can be pressed from under it.
    await replay.click()
    await expect(phone.getByRole('dialog')).toHaveAccessibleName(fr.admin.tourWelcomeTitle)
    await phone.keyboard.press('Escape')
    await expect(phone.getByRole('dialog')).toHaveCount(0)
  } finally {
    await other.close()
  }
})

test('on a short laptop screen the bubble leaves every lit region visible', async ({
  app,
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a laptop window; the phone is the first journey')
  // The "Maintenant" card of a draft fills this height: there is no room above or below it, and the
  // bubble used to sit on its last lines. The suite's own 1440×900 has room on the right.
  await page.setViewportSize({ width: 1280, height: 720 })
  const account = await aPlainAccount(app)
  const { slug } = await createEvent(account)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, app, account.email)
  await page.goto(app.url(`/admin/events/${slug}`))

  const tour = page.getByRole('dialog')
  await tour.getByRole('button', { name: fr.ui.tourStart }).click()
  const stops = [
    fr.admin.tourNowTitle,
    fr.admin.tourAccessTitle,
    fr.admin.tourOpenTitle,
    fr.admin.tourEveningTitle,
    fr.admin.tourOverviewTitle,
    fr.admin.tourEndTitle,
  ]
  for (const [index, title] of stops.entries()) {
    await expect(tour).toHaveAccessibleName(title)
    await expectContained(page, tour)
    await expectLitRegionClear(page, tour, title)
    if (index < stops.length - 1) {
      await tour.getByRole('button', { name: fr.ui.tourNext }).click()
    }
  }
})

test('a live event on a phone has one stop about the evening, not two', async ({ app, page }) => {
  const account = await aPlainAccount(app)
  const { slug } = await createEvent(account)
  const opened = await account.api.post(`/api/events/${slug}/status`, { status: 'live' })
  expect(opened.status).toBe(200)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, app, account.email)
  await page.goto(app.url(`/admin/events/${slug}`))

  const tour = page.getByRole('dialog')
  await expect(tour).toHaveAccessibleName(fr.admin.tourWelcomeTitle)
  await tour.getByRole('button', { name: fr.ui.tourStart }).click()
  // Each step is read once its bubble is shown, and the walk ends on the button that says so.
  // The bubble is hidden from the commit that changes its words until the frame that measures it,
  // so a read made on "the dialog is visible" can take the step just left for the one just
  // entered, and `count() === 0` on the Next button then ended the walk early (CI flake, 05/12:
  // webkit-mobile, the overview stop missing; 2 to 5 runs in 40 here). So: wait for the words to
  // change (on a query that sees hidden elements), then for the step's own button, which a role
  // query only finds once the bubble is shown and which says whether this is the last step.
  const heading = page.getByTestId('guided-tour').locator('h2')
  const step = tour.getByRole('button', {
    name: new RegExp(`^(${fr.ui.tourNext}|${fr.ui.tourFinish})$`),
  })
  const seen: string[] = []
  let shown: string = fr.admin.tourWelcomeTitle
  for (;;) {
    await expect(heading).not.toHaveText(shown)
    const label = await step.textContent()
    shown = (await heading.textContent()) ?? ''
    seen.push(shown)
    if (label?.trim() === fr.ui.tourFinish) break
    await step.click()
  }

  expect(seen.filter((title) => title === fr.admin.tourEveningTitle)).toHaveLength(1)
  expect(seen).not.toContain(fr.admin.tourEveningPhoneTitle)
  expect(seen.filter((title) => title === fr.admin.tourOverviewTitle)).toHaveLength(1)
})
