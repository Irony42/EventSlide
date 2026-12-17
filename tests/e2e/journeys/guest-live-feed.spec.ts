import type { Browser, BrowserContext, Page } from '@playwright/test'
import { closeQuietly, csrfHeaders, expect, joinAsGuest, signInAsHost, test } from '../fixtures/app'
import { passPrivacyNotice } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import type { TestApp } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The guests' feed while it is live (ADR 0026): a phone holding "Les photos de la soirée" open sees
 * what the host decides without pressing anything, is never moved under its thumb, and learns nothing
 * about an evening the reveal gate still holds.
 *
 * What no cheaper ring can say: that a real `EventSource` behind the guest cookie, the real bus, the
 * 250 ms window and the wall read close the loop in a real browser, and that a phone scrolled down
 * keeps its place (sticky pill, no `overflow-anchor` on iOS) while the answer changes. The reconciler,
 * the hooks and the channel's rules are rings 1, 4 and 5; this is the one run where they meet.
 */

const PHONE = { width: 390, height: 844 }

type Counted = Window & { __feedFrames?: number }

const phoneContext = (browser: Browser, app: TestApp) =>
  browser.newContext({
    viewport: PHONE,
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
    hasTouch: true,
  })

/** A guest on the feed of the evening, in a context of their own. */
const openFeed = async (
  context: BrowserContext,
  app: TestApp,
  event: { slug: string; joinCode: string },
) => {
  const page = await context.newPage()
  await joinAsGuest(page, app, event.joinCode, 'Sacha')
  await page.goto(app.url(`/e/${event.slug}/photos`))
  await expect(page.getByRole('heading', { level: 1, name: fr.feed.title })).toBeVisible()
  return page
}

/** The photographs drawn by the feed (the images that are photographs of the evening). */
const photos = (page: Page) => page.locator('img[src*="/photos/"]')

/** Sends photographs from another phone; the evening is on automatic moderation, so they are published. */
const sendPhotos = async (page: Page, labels: readonly string[]): Promise<void> => {
  const files = await Promise.all(labels.map((label) => aPhoto(label, 900, 1200)))
  await page.getByTestId('photo-input').setInputFiles(files)
  await page.getByRole('button', { name: /Envoyer/i }).click()
  for (let i = 0; i < labels.length; i += 1) {
    await expect(page.getByTestId(`upload-item-${i}`)).toHaveAttribute('data-state', 'done')
  }
}

const autoModeration = async (host: Page, app: TestApp, slug: string, data: object = {}) => {
  const saved = await host.request.patch(app.url(`/api/events/${slug}/settings`), {
    headers: await csrfHeaders(host.request, app),
    data: { moderation: 'auto', ...data },
  })
  expect(saved.ok()).toBe(true)
}

/** The guest who sends the photographs: joined, with the notice acknowledged so that the picker is open. */
const joinAsAuthor = async (page: Page, app: TestApp, joinCode: string): Promise<void> => {
  await joinAsGuest(page, app, joinCode, 'Léa')
  await passPrivacyNotice(page)
}

test('a photo approved while the guest is at the top slides in without a click', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest: author } = surfaces
  const event = await app.seedEvent({ slug: 'fil-en-direct', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await autoModeration(host, app, event.slug)
  const reader = await phoneContext(browser, app)
  try {
    await joinAsAuthor(author, app, event.joinCode)
    await sendPhotos(author, ['avant'])

    const feed = await openFeed(reader, app, event)
    await expect(photos(feed)).toHaveCount(1)

    await sendPhotos(author, ['apres'])

    // No tap, no reload: the second photograph arrives by itself, and no pill is offered.
    await expect(photos(feed)).toHaveCount(2)
    await expect(feed.getByRole('button', { name: /nouvelle/i })).toHaveCount(0)
  } finally {
    await closeQuietly(reader)
  }
})

test('scrolled down, the pill appears and tapping it brings the new photos', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest: author } = surfaces
  const event = await app.seedEvent({ slug: 'fil-pastille', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await autoModeration(host, app, event.slug)
  await joinAsAuthor(author, app, event.joinCode)
  await sendPhotos(author, ['un', 'deux', 'trois', 'quatre'])

  const reader = await phoneContext(browser, app)
  try {
    const feed = await openFeed(reader, app, event)
    await expect(photos(feed)).toHaveCount(4)
    await feed.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => feed.evaluate(() => window.scrollY)).toBeGreaterThan(300)

    await sendPhotos(author, ['cinq', 'six'])

    // Held back: the pill counts the photographs of the answer, and is on screen wherever the guest is.
    const pill = feed.getByRole('button', { name: fr.feed.newPhotosShow(2) })
    await expect(pill).toBeVisible()
    await expect(pill).toHaveText(fr.feed.newPhotos(2))
    await expect(photos(feed)).toHaveCount(4)
    const before = await feed.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(300)

    await pill.click()

    await expect(photos(feed)).toHaveCount(6)
    await expect(pill).toHaveCount(0)
    await expect.poll(() => feed.evaluate(() => window.scrollY)).toBeLessThan(100)
  } finally {
    await closeQuietly(reader)
  }
})

test('a photo the host removes disappears from the guest phone', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest: author } = surfaces
  const event = await app.seedEvent({ slug: 'fil-retrait', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await autoModeration(host, app, event.slug)
  await joinAsAuthor(author, app, event.joinCode)
  await sendPhotos(author, ['reste', 'part'])

  const reader = await phoneContext(browser, app)
  try {
    const feed = await openFeed(reader, app, event)
    await expect(photos(feed)).toHaveCount(2)
    // The newest is first: it is the one the host takes off.
    const src = (await photos(feed).first().getAttribute('src')) ?? ''
    const photoId = src.split('/').at(-2) ?? ''
    expect(photoId).not.toBe('')

    const hidden = await host.request.patch(
      app.url(`/api/events/${event.slug}/photos/${photoId}/status`),
      { data: { decision: 'hide' }, headers: await csrfHeaders(host.request, app) },
    )
    expect(hidden.status()).toBeLessThan(300)

    await expect(photos(feed)).toHaveCount(1)
    await expect(feed.locator(`img[src*="${photoId}"]`)).toHaveCount(0)
  } finally {
    await closeQuietly(reader)
  }
})

test('a disposable-camera evening shows nothing and no pill before the reveal, and fills at the reveal', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest: author } = surfaces
  const event = await app.seedEvent({ slug: 'fil-jetable', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await autoModeration(host, app, event.slug, { reveal: { enabled: true } })
  await joinAsAuthor(author, app, event.joinCode)

  const reader = await phoneContext(browser, app)
  try {
    const feed = await openFeed(reader, app, event)
    await expect(feed.getByTestId('feed-reveal')).toBeVisible()

    // A second stream on the same channel, only to count the frames the room is sent.
    await feed.evaluate((url) => {
      const counted = window as Counted
      counted.__feedFrames = 0
      const source = new EventSource(url, { withCredentials: true })
      source.addEventListener('change', () => {
        counted.__feedFrames = (counted.__feedFrames ?? 0) + 1
      })
    }, `/api/events/${event.slug}/feed/stream`)

    await sendPhotos(author, ['voile'])
    await expect(feed.getByRole('button', { name: /nouvelle/i })).toHaveCount(0)
    await expect(photos(feed)).toHaveCount(0)

    // A fact that is not about photographs passes the gate, and is the first frame the room is sent:
    // the photograph that was approved before it produced none.
    const changed = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data: { allowGuestSave: false },
    })
    expect(changed.ok()).toBe(true)
    await expect.poll(() => feed.evaluate(() => (window as Counted).__feedFrames)).toBe(1)
    await expect(photos(feed)).toHaveCount(0)

    // The reveal fills the feed, with no pill for the photographs that were waiting.
    const revealed = await host.request.post(app.url(`/api/events/${event.slug}/reveal`), {
      headers: await csrfHeaders(host.request, app),
    })
    expect(revealed.ok()).toBe(true)
    await expect(photos(feed)).toHaveCount(1)
    await expect(feed.getByRole('button', { name: /nouvelle/i })).toHaveCount(0)
  } finally {
    await closeQuietly(reader)
  }
})

test('the save button is not offered after the host switches saving off', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest: author } = surfaces
  const event = await app.seedEvent({ slug: 'fil-enregistrer', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await autoModeration(host, app, event.slug)
  await joinAsAuthor(author, app, event.joinCode)
  await sendPhotos(author, ['garder'])

  const reader = await phoneContext(browser, app)
  try {
    const feed = await openFeed(reader, app, event)
    const save = feed.getByRole('button', { name: new RegExp(`^${fr.feed.download}`, 'u') })
    await expect(save).toBeVisible()

    const cut = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data: { allowGuestSave: false },
    })
    expect(cut.ok()).toBe(true)

    await expect(save).toHaveCount(0)
  } finally {
    await closeQuietly(reader)
  }
})
