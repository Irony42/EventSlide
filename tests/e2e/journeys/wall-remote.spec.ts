import type { Page } from '@playwright/test'
import {
  csrfHeaders,
  expect,
  projectorContextOptions,
  signInAsHost,
  test,
  wallUrl,
} from '../fixtures/app'
import { aGuestOf, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded } from '../fixtures/session'
import type { TestApp } from '../fixtures/startTestApp'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * Spec 40: the host's phone commands every wall at once.
 *
 * What only a browser and a real server can say: that one press on a phone crosses the stream to
 * two projectors that never reload (frozen, then moving again; a photograph in front, then not;
 * an announcement cut), that a frozen wall really holds a photograph sent meanwhile until the
 * resume, and that taking the featured photograph off the wall from somewhere else ends the
 * featuring on both. The deadlines and the page's wording are asserted one ring down.
 */

const PHONE = { width: 390, height: 844 }
const copy = fr.wallRemote
const SLUG = 'telecommande'
const CARD = '[data-wall-announcement-card]'
const FEATURED = '[data-wall-featured]'

/** The photograph ids the wall's first slide has shown, in order, from the moment the page loads. */
const SEEN = '__wallSeen'

const watchSlides = async (page: Page): Promise<void> => {
  await page.addInitScript((key) => {
    const seen: string[] = []
    ;(window as unknown as Record<string, string[]>)[key] = seen
    const note = () => {
      const id = document.querySelector('[data-testid="wall-slide"]')?.getAttribute('data-photo-id')
      if (id !== null && id !== undefined && seen[seen.length - 1] !== id) seen.push(id)
    }
    new MutationObserver(note).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-photo-id'],
    })
  }, SEEN)
}

const seenOn = (page: Page): Promise<string[]> =>
  page.evaluate((key) => [...((window as unknown as Record<string, string[]>)[key] ?? [])], SEEN)

const forgetSeen = (page: Page): Promise<void> =>
  page.evaluate((key) => {
    const seen = (window as unknown as Record<string, string[]>)[key]
    if (seen !== undefined) seen.splice(0, seen.length - 1)
  }, SEEN)

/** Lets `ms` of real time pass without a sleep: the condition is the page's own clock. */
const letTimePass = async (page: Page, ms: number): Promise<void> => {
  const until = await page.evaluate((span) => performance.now() + span, ms)
  await page.waitForFunction((target) => performance.now() >= target, until, {
    timeout: ms + 10_000,
  })
}

/** The next read of the wall that says the remote is (or is not) paused. */
const wallReadSaying = (page: Page, paused: boolean) =>
  page.waitForResponse(async (response) => {
    if (!/\/wall(\?|$)/u.test(response.url())) return false
    const body = (await response.json().catch(() => null)) as {
      remote?: { paused?: boolean }
    } | null
    return body?.remote?.paused === paused
  })

const anyWallRead = (page: Page) =>
  page.waitForResponse((response) => /\/wall(\?|$)/u.test(response.url()) && response.ok())

const hostApi = async (app: TestApp) => {
  const host = await sessionOn(app.baseUrl)
  const login = await host.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  if (!succeeded(login)) throw new Error(`host login failed with ${login.status}`)
  return host
}

test('the phone pauses, features, takes off and cuts for two walls at once', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host: phone, projector } = surfaces
  const event = await app.seedEvent({ slug: SLUG, name: 'Camille & Sacha' })
  const api = await hostApi(app)
  expect(succeeded(await api.patch(`/api/events/${SLUG}/settings`, { moderation: 'auto' }))).toBe(
    true,
  )
  const guest = await aGuestOf(app, event.joinCode)
  const send = async (label: string) => {
    const sent = await uploadPhoto(
      guest,
      SLUG,
      await bytesOfFile(await aPhoto(`${SLUG}-${label}`, 1200, 900)),
    )
    expect(sent.status).toBe(201)
  }
  for (const label of ['un', 'deux', 'trois']) await send(label)

  const second = await browser.newContext(projectorContextOptions(app))
  const otherWall = await second.newPage()
  const walls = [projector, otherWall]
  try {
    for (const wall of walls) {
      await watchSlides(wall)
      await wall.goto(wallUrl(app, SLUG))
      await expect(wall.getByTestId('wall-slide').first()).toBeVisible()
    }
    // The photographs rotate on both: the clock runs before anybody touches the remote.
    for (const wall of walls) {
      await expect.poll(async () => new Set(await seenOn(wall)).size, { timeout: 15_000 }).toBe(3)
    }

    // --- The host's phone reaches the remote from the event page's tile, and keeps it open for the evening.
    await phone.setViewportSize(PHONE)
    await signInAsHost(phone, app)
    await phone.goto(app.url(`/admin/events/${SLUG}`))
    await phone.getByRole('link', { name: fr.admin.remoteTile, exact: true }).click()
    await expect(phone).toHaveURL(app.url(`/admin/events/${SLUG}/remote`))
    await expect(phone.getByRole('heading', { level: 1, name: copy.title })).toBeVisible()
    await expect(phone.getByTestId('remote-banner')).toContainText(copy.status.running)
    const pause = phone.getByRole('button', { name: copy.pause })
    expect((await pause.boundingBox())!.height).toBeGreaterThanOrEqual(48)

    // --- Pause: both walls hold the photograph they show, and a photograph sent meanwhile waits.
    const frozen = walls.map((wall) => wallReadSaying(wall, true))
    await pause.click()
    await expect(phone.getByRole('button', { name: copy.resume })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(phone.getByTestId('remote-banner')).toContainText(/Le mur est en pause depuis/u)
    await Promise.all(frozen)
    for (const wall of walls) {
      await letTimePass(wall, 700)
      await forgetSeen(wall)
    }
    const arrived = walls.map(anyWallRead)
    await send('quatre')
    await Promise.all(arrived)
    for (const wall of walls) {
      await letTimePass(wall, 2_000)
      expect(await seenOn(wall)).toHaveLength(1)
    }

    // --- Resume: the new photograph comes into the rotation.
    const moving = walls.map((wall) => wallReadSaying(wall, false))
    await phone.getByRole('button', { name: copy.resume }).click()
    await expect(phone.getByRole('button', { name: copy.pause })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await Promise.all(moving)
    for (const wall of walls) {
      await forgetSeen(wall)
      await expect.poll(async () => new Set(await seenOn(wall)).size, { timeout: 20_000 }).toBe(4)
    }

    // --- Feature the newest photograph: both walls put it in front.
    // The grid is the first thing under the pause: in sight with no scroll (spec 55, 3.4).
    const thumbs = phone.getByRole('button', { name: /^Photo de .*, envoyée à /u })
    await expect(thumbs.first()).toBeInViewport({ ratio: 1 })
    await thumbs.first().click()
    const sheet = phone.getByRole('dialog', { name: /^Photo de /u })
    await expect(sheet.getByRole('button', { name: fr.removeFromScreen.title })).toBeInViewport({
      ratio: 1,
    })
    await expect(sheet.getByRole('radio', { name: copy.duration30 })).toBeChecked()
    await sheet.getByRole('button', { name: copy.putOnScreen }).click()
    for (const wall of walls) await expect(wall.locator(FEATURED)).toBeVisible({ timeout: 10_000 })
    const featuredId = await projector.locator(FEATURED).getAttribute('data-wall-featured')
    expect(featuredId).not.toBeNull()
    await expect(otherWall.locator(FEATURED)).toHaveAttribute('data-wall-featured', featuredId!)
    await expect(phone.getByTestId('remote-banner')).toContainText(/à l’écran · encore \d+ s/u)

    // --- Somebody takes that photograph off the wall from the console: the featuring ends on both.
    const hidden = await phone.request.patch(
      app.url(`/api/events/${SLUG}/photos/${featuredId}/status`),
      { data: { decision: 'hide' }, headers: await csrfHeaders(phone.request, app) },
    )
    expect(hidden.status()).toBeLessThan(300)
    for (const wall of walls)
      await expect(wall.locator(FEATURED)).toHaveCount(0, { timeout: 10_000 })
    await expect(phone.getByTestId('remote-banner')).toContainText(copy.status.running)

    // --- An announcement is launched, appears on both walls, and is cut from the phone.
    const armed = await api.post(`/api/events/${SLUG}/announcements`, {
      text: 'Le gâteau arrive',
      at: new Date(Date.now() + 3_000).toISOString(),
      durationSeconds: 60,
      countdownSeconds: 0,
    })
    expect(armed.status).toBe(201)
    for (const wall of walls) await expect(wall.locator(CARD)).toBeVisible({ timeout: 20_000 })
    const cut = phone.getByRole('button', { name: copy.cutAnnouncement })
    await expect(cut).toBeVisible({ timeout: 10_000 })
    await cut.click()
    for (const wall of walls) await expect(wall.locator(CARD)).toHaveCount(0, { timeout: 10_000 })
    await expect(phone.getByRole('button', { name: copy.cutAnnouncement })).toHaveCount(0)
  } finally {
    await second.close()
  }
})
