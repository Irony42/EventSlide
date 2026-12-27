import type { Locator, Page } from '@playwright/test'
import { expect, joinAsGuest, test } from '../fixtures/app'
import { passPrivacyNotice } from '../fixtures/guest'
import { aClip, aPhoto } from '../fixtures/media'
import { sessionOn, succeeded } from '../fixtures/session'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'
import { de } from '../../../web/src/lib/i18n/de'

/**
 * The upload pane on a small phone, after the guest has sent several photos.
 *
 * The pane at the bottom of the upload screen (`upload-composer`) holds the queue and every
 * control, and it grows with each photo. It is `position: sticky`, so a pane taller than the
 * screen covers the guest's own photographs ("Vos envois") for good: they scroll behind it and
 * the top of the pane — "Ajouter des photos" — can never be scrolled to either.
 *
 * What a guest needs from this screen is a fact about **geometry**, so that is what is asserted,
 * and no pixel is compared: a pane that is pinned may take only so much of the screen, and
 * every photograph of theirs and every control can be brought to a place the pane is not.
 * `elementFromPoint` is the honest question — it is what a thumb would hit. Nothing here reads
 * a row's height, so a restyle of the rows moves no assertion.
 */

/** The most of the screen a pane that is pinned may take. The token says two thirds; this is
 *  looser on purpose, so the spec states the requirement and the token states the design. */
const MAX_PINNED_SHARE = 0.7

const PHOTOS = 6

/**
 * How long a batch of photos may take to arrive. The first uploads of a server on a CI runner that
 * is still starting its other workers took 2.6 s and 6.5 s each (the next four, 0.3 s; 30 ms on a
 * quiet laptop), so six photos did not fit in the 10 s every other assertion gets: the run of
 * 03/12 failed two of these journeys at four photos in six, and both passed on the retry. The
 * time is the upload path's, not the page's, hence a budget of its own.
 */
const BATCH_ARRIVES = { timeout: 30_000 } as const

interface Phone {
  readonly name: string
  readonly width: number
  readonly height: number
  /** The browser's text size, as a percentage — a guest who has turned it up. */
  readonly textSize: number
}

const PHONES: readonly Phone[] = [
  { name: 'iPhone SE, 375x667', width: 375, height: 667, textSize: 100 },
  { name: 'small Android, 360x640', width: 360, height: 640, textSize: 100 },
  { name: 'narrowest phone, 320x568, text at 200%', width: 320, height: 568, textSize: 200 },
]

/**
 * Whether the middle of `target` is what a touch there would reach — after scrolling it as far
 * into view as the page allows. `behavior: 'instant'` because the page smooth-scrolls, and a
 * measurement taken mid-scroll is a measurement of nothing.
 */
const reachable = (target: Locator, block: 'center' | 'start' = 'center'): Promise<boolean> =>
  target.evaluate((element, where) => {
    element.scrollIntoView({ block: where, behavior: 'instant' })
    const box = element.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return hit !== null && element.contains(hit)
  }, block)

/** What the pane is doing to the viewport right now. */
const pinnedShare = (
  pane: Locator,
): Promise<{ readonly sticky: boolean; readonly share: number }> =>
  pane.evaluate((element) => ({
    sticky: getComputedStyle(element).position === 'sticky',
    share: element.getBoundingClientRect().height / window.innerHeight,
  }))

type App = Parameters<typeof joinAsGuest>[1]

/** What a host may change about an event, through the API exactly as the settings form does. */
interface EventSettings {
  readonly allowCaptions?: boolean
  readonly allowClips?: boolean
  readonly ambiance?: 'eventslide' | 'guinguette' | 'cabaret'
}

const applySettings = async (app: App, slug: string, settings: EventSettings): Promise<void> => {
  const api = await sessionOn(app.baseUrl)
  const login = await api.post('/api/auth/login', app.owner)
  if (!succeeded(login)) throw new Error(`the owner could not sign in: ${login.status}`)
  const { ambiance, ...flags } = settings
  const body = {
    ...flags,
    // The whole theme, because the route refuses a part of one.
    ...(ambiance === undefined
      ? {}
      : { theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance } }),
  }
  const saved = await api.patch(`/api/events/${slug}/settings`, body)
  if (!succeeded(saved)) throw new Error(`the settings were refused: ${saved.status}`)
}

const openUploadScreen = async (
  page: Page,
  app: App,
  slug: string,
  settings: EventSettings = {},
): Promise<void> => {
  const event = await app.seedEvent({ slug, name: 'Les 40 ans de Sam' })
  if (Object.keys(settings).length > 0) await applySettings(app, event.slug, settings)
  await joinAsGuest(page, app, event.joinCode)
  await passPrivacyNotice(page)
}

for (const phone of PHONES) {
  test(`${phone.name}: after sending ${PHOTOS} photos, none of the guest's own photos is under the pane`, async ({
    app,
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: phone.width, height: phone.height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: SUITE_LOCALE,
      baseURL: app.baseUrl,
      // To set the text size from the outside. The page's own CSP is not under test here.
      bypassCSP: true,
    })
    const page = await context.newPage()
    const slug = `pane-${testInfo.workerIndex}-${phone.width}`
    await openUploadScreen(page, app, slug)
    if (phone.textSize !== 100) {
      await page.addStyleTag({ content: `html { font-size: ${phone.textSize}%; }` })
    }

    const photos = await Promise.all(
      Array.from({ length: PHOTOS }, (_unused, index) =>
        aPhoto(`pane-${phone.width}-${index + 1}`, 800, 600),
      ),
    )
    await page.getByTestId('photo-input').setInputFiles(photos)
    await page.getByRole('button', { name: /^Envoyer/i }).click()

    // They have all arrived, and the guest's own list says so: that list is the thing under test.
    // The queue has folded into its one line saying the same (`queue-summary` below is about it).
    await expect(page.getByText(fr.upload.queueDone(PHOTOS, 0))).toBeVisible(BATCH_ARRIVES)
    const mine = page.locator('li').filter({
      has: page.getByRole('img', { name: fr.upload.mineAlt }),
    })
    await expect(mine).toHaveCount(PHOTOS)

    const pane = page.getByTestId('upload-composer')

    // A pane taller than the screen is allowed, as long as it is not pinned: then it scrolls
    // like any other part of the page.
    const { sticky, share } = await pinnedShare(pane)
    if (sticky) expect(share).toBeLessThanOrEqual(MAX_PINNED_SHARE)

    for (let index = 0; index < PHOTOS; index += 1) {
      // `start`: a folded pane is pinned, about half of the screen, and a photo centred on the screen
      // sits at its very edge. What the guest needs is a scroll position where it is not under it.
      expect(await reachable(mine.nth(index), 'start'), `"Vos envois", photo ${index + 1}`).toBe(
        true,
      )
    }

    // And the controls can still be reached: the picker is the top of the pane, and the send
    // button its bottom — a pane pinned taller than the screen loses the first of them.
    const picker = page.locator('label').filter({ has: page.getByTestId('photo-input') })
    expect(await reachable(picker), 'Ajouter des photos').toBe(true)
    expect(await reachable(page.getByRole('button', { name: /^Envoyer/i })), 'Envoyer').toBe(true)

    await context.close()
  })
}

test('a pane that fits the screen stays pinned to the bottom of it', async ({
  app,
  browser,
}, testInfo) => {
  // The other half of the rule: dropping the pane into the flow is for a pane that is too tall,
  // not for every pane. Tall enough here that the empty pane is well under the limit.
  const context = await browser.newContext({
    viewport: { width: 390, height: 1100 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-pinned-${testInfo.workerIndex}`)

  // `poll`: until the guest accepts it, the privacy notice is a card inside the pane, and a tall
  // one (an ambiance's display faces make it so) gets the pane measured as oversized. The pane
  // shrinks when the card goes and is pinned again at the next observation, a moment later.
  const pane = page.getByTestId('upload-composer')
  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)
  expect((await pinnedShare(pane)).share).toBeLessThanOrEqual(MAX_PINNED_SHARE)

  await context.close()
})

test('picking the photos that make a pinned pane too tall does not take the send button off the screen', async ({
  app,
  browser,
}, testInfo) => {
  // Tall enough that the empty pane is pinned, short enough that three rows tip it over: the pane
  // then moves from the bottom edge of the screen to its place at the end of the page, and with
  // nobody scrolling it could land below the fold with the button in it. 780 and not the 900 it
  // was: the empty pane is a third shorter since the caption and the video are folded, so it takes
  // a shorter screen for three rows to tip it past the share.
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-tip-${testInfo.workerIndex}`)
  const pane = page.getByTestId('upload-composer')
  // `poll`, for the reason the pinned test gives: the notice card leaves the pane first.
  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)

  const photos = await Promise.all([1, 2, 3].map((index) => aPhoto(`pane-tip-${index}`, 800, 600)))
  await page.getByTestId('photo-input').setInputFiles(photos)

  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(false)
  // Without a scroll of the test's own. `poll`: the page smooth-scrolls, so the button arrives a
  // moment after the pane has moved.
  const send = page.getByRole('button', { name: /^Envoyer/i })
  await expect
    .poll(() =>
      send.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return hit !== null && element.contains(hit)
      }),
    )
    .toBe(true)

  await context.close()
})

/**
 * The pane with nothing in it, which is what a guest sees first, and what it takes of the screen.
 *
 * Captions and video are both on by default in an event's settings, and each used to be shown in
 * full: the empty pane was 61 to 83% of a phone (82% of an iPhone SE), so it was never pinned on a
 * small one and a guest had to scroll to reach `Envoyer`. Now the video goes through the photo
 * pickers, and the caption is a field beside a round send button, its rule drawn only once the
 * guest writes: the pane holds to about two fifths of the screen. The share is a ceiling rather
 * than a layout: a restyle that stays under it moves nothing here, and a control put back in full
 * fails it.
 */
const EMPTY_PANES: readonly { readonly phone: Phone; readonly most: number }[] = [
  // 0.4 held while the caption was a button to press; the field shown in full (asked for 04/12, so
  // a guest writes without a press first) sets it at 41.1% on Windows fonts, and CI's Linux fonts
  // set panes about three points taller, as the next line says.
  { phone: PHONES[0] as Phone, most: 0.46 },
  // 0.42 held on Windows fonts (41.0%); CI's Linux fonts set the same pane at 44.4%. Still well
  // under main's 85%, so a control put back in full still fails it.
  { phone: PHONES[1] as Phone, most: 0.46 },
]

for (const ambiance of ['eventslide', 'guinguette', 'cabaret'] as const)
  for (const { phone, most } of EMPTY_PANES) {
    test(`${phone.name}, ${ambiance}: the empty pane takes at most ${most * 100}% of the screen, pinned, with the caption field and the send button on it`, async ({
      app,
      browser,
    }, testInfo) => {
      const context = await browser.newContext({
        viewport: { width: phone.width, height: phone.height },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        locale: SUITE_LOCALE,
        baseURL: app.baseUrl,
      })
      const page = await context.newPage()
      await openUploadScreen(page, app, `pane-empty-${testInfo.workerIndex}-${phone.width}`, {
        ambiance,
      })
      const pane = page.getByTestId('upload-composer')

      // `poll`: until the guest accepts it, the privacy notice is a card inside the pane.
      await expect.poll(async () => (await pinnedShare(pane)).share).toBeLessThanOrEqual(most)
      // The pane is measured by an observer, so it is pinned a frame after it is short:
      // wait for it, as the one-photo check below does, rather than read it the same instant.
      await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)

      // Nothing is hidden for the sake of it: the caption is a field on the screen, in the pane,
      // without a scroll and without a button to press first, and the pickers say they take video.
      const caption = page.getByLabel(fr.upload.captionLabel)
      await expect(caption).toBeInViewport()
      await expect(caption).toHaveAttribute('placeholder', fr.upload.captionPlaceholder)
      await expect(page.getByRole('button', { name: /^Envoyer/i })).toBeInViewport()
      await expect(page.getByText(fr.upload.clipLimitLine(15))).toBeInViewport()
      await expect(page.getByTestId('photo-input')).toBeAttached()
      expect(await reachable(caption), 'Légende').toBe(true)

      // And one photo picked still leaves it a pinned pane, under the share the hook allows.
      await page.getByTestId('photo-input').setInputFiles(await aPhoto('pane-empty-one', 800, 600))
      await expect(page.getByTestId('upload-item-0')).toBeVisible()
      await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)
      expect((await pinnedShare(pane)).share).toBeLessThanOrEqual(MAX_PINNED_SHARE)

      await context.close()
    })
  }

test('a caption counts down as it is written, a chosen video takes its place, and Envoyer stays reachable', async ({
  app,
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-unfold-${testInfo.workerIndex}`)
  const pane = page.getByTestId('upload-composer')
  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)
  const folded = (await pinnedShare(pane)).share

  await page.getByLabel(fr.upload.captionLabel).fill('La première danse')
  await expect(page.getByText(fr.upload.captionRemaining(123))).toBeVisible()

  await page.getByTestId('photo-input').setInputFiles(await aClip('pane-clip', 3))
  await expect(page.getByText(fr.upload.clipHint(15, 80))).toBeVisible()
  await expect(page.getByRole('button', { name: fr.upload.clipSend })).toBeEnabled()

  // It grew: the video is on the page and not behind it. And by more than a margin, so this
  // cannot pass on a pane that never changed.
  expect((await pinnedShare(pane)).share).toBeGreaterThan(folded + 0.1)
  expect(await reachable(page.getByLabel(fr.upload.captionLabel)), 'the caption field').toBe(true)
  expect(await reachable(page.getByRole('button', { name: /^Envoyer/i })), 'Envoyer').toBe(true)

  await context.close()
})

test('an event that allows neither captions nor video shows no field, and pickers for photos only', async ({
  app,
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    isMobile: true,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-none-${testInfo.workerIndex}`, {
    allowCaptions: false,
    allowClips: false,
  })

  await expect(page.getByRole('button', { name: /^Envoyer/i })).toBeVisible()
  await expect(page.getByLabel(fr.upload.captionLabel)).toHaveCount(0)
  await expect(page.getByTestId('photo-input')).toHaveAttribute('accept', 'image/*')
  await expect(page.getByText(fr.upload.clipLimitLine(15))).toHaveCount(0)

  await context.close()
})

/**
 * The narrowest phone with its text at 200%, and the page does not scroll sideways.
 *
 * A mobile browser answers a page wider than the screen by zooming it out until it fits, so the
 * guest would see the whole screen shrunk to a third. What was wider: the header's ghost buttons
 * (their label never wrapped), the two pickers (a `1fr` column is never narrower than its longest
 * word) and a queue row. Each wraps or stacks now, and nothing is hidden: every control is asked
 * for its own box, inside the screen.
 */
for (const ambiance of ['eventslide', 'guinguette', 'cabaret'] as const)
  test(`320x568, text at 200%, ${ambiance}: nothing is wider than the screen, with a caption written and a photo picked`, async ({
    app,
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: SUITE_LOCALE,
      baseURL: app.baseUrl,
      bypassCSP: true,
    })
    const page = await context.newPage()
    await openUploadScreen(page, app, `pane-wide-${testInfo.workerIndex}-${ambiance}`, {
      ambiance,
    })
    await page.addStyleTag({ content: 'html { font-size: 200%; }' })

    const expectNoSidewaysScroll = async (when: string) => {
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      // `innerWidth` too: a mobile browser that zoomed out to fit has a wider layout viewport.
      expect(innerWidth, `${when}: the layout viewport`).toBe(320)
      expect(scrollWidth, `${when}: the page`).toBeLessThanOrEqual(innerWidth)
    }

    await expectNoSidewaysScroll('empty')

    // Every control of the header and of the foot, in its own box and inside the screen.
    const headerControls = [
      page.getByLabel(fr.app.language),
      page.getByRole('link', { name: fr.feed.link }),
      page.getByRole('button', { name: fr.join.notYourEvening }),
      page.getByRole('button', { name: fr.upload.noticeLink }),
    ]
    for (const control of headerControls) {
      await expect(control).toBeVisible()
      const box = await control.boundingBox()
      expect(box, 'a header control has a box').not.toBeNull()
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
    }

    await page.getByLabel(fr.upload.captionLabel).fill('Le premier slow des mariés')
    await page.getByTestId('photo-input').setInputFiles(await aPhoto('pane-wide', 800, 600))
    await expect(page.getByTestId('upload-item-0')).toBeVisible()
    for (const control of [
      page.getByLabel(fr.upload.captionLabel),
      page.getByRole('button', { name: fr.upload.sendCount(1) }),
    ]) {
      const box = await control.boundingBox()
      expect(box, 'the caption row has a box').not.toBeNull()
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
    }
    await expectNoSidewaysScroll('a caption written, one photo picked')

    await context.close()
  })

test('320x568, text at 200%, in German: the long words of the pickers and the caption row do not push the page wider', async ({
  app,
  browser,
}, testInfo) => {
  // German has the longest words of the seven: the pickers' "Fotos oder Videos hinzufügen" and
  // the caption's question are where a row would be wider than the screen.
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
    bypassCSP: true,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-de-${testInfo.workerIndex}`)
  // The reader's own preference, as the language picker writes it, then a real reload.
  await page.evaluate(() => localStorage.setItem('eventslide.locale', 'de'))
  await page.reload()
  await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  await expect(page.getByLabel(de.upload.captionLabel)).toBeVisible()

  const widths = () =>
    page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
  expect((await widths()).scrollWidth, 'empty').toBeLessThanOrEqual(320)

  await page.getByLabel(de.upload.captionLabel).fill('Der erste Tanz des Brautpaars')
  const written = await widths()
  expect(written.innerWidth, 'the layout viewport').toBe(320)
  expect(written.scrollWidth, 'a caption written').toBeLessThanOrEqual(320)

  await context.close()
})

/**
 * After a batch of seven photos has arrived, the queue is one line, and the guest is shown where
 * their photos went.
 *
 * Seven rows of "Envoyée" took the whole screen of a phone, and the guest never saw that their
 * photos had moved to "Vos envois" above: the rows said nothing about it, and the answer to
 * "did it work?" was out of sight. The rows fold into one line with a way to the list ("Voir mes
 * envois") and a disclosure that brings the rows back ("Détails"). What is asserted is geometry
 * (the share of the screen the pane takes, and what a touch at the middle of the first photo of
 * the batch would hit), never a pixel.
 *
 * A pane of one line and the picker is not the 40% of the *empty* pane: the line is a row of 44 px
 * targets on top of it. Just over half the screen is the ceiling here (measured 47%; a few points of margin for the fonts CI measures with), against 1.0's 164% for six rows.
 */
const SUMMARY_PANE_MOST = 0.55
/** Firefox wraps the caption's placeholder onto one more line (measured 57%). */
const SUMMARY_PANE_MOST_FIREFOX = 0.6

const BATCH = 7

for (const ambiance of ['eventslide', 'guinguette', 'cabaret'] as const)
  test(`375x667, ${ambiance}: after ${BATCH} photos the pane is one line, and "Voir mes envois" brings the batch on screen`, async ({
    app,
    browser,
    browserName,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: SUITE_LOCALE,
      baseURL: app.baseUrl,
    })
    const page = await context.newPage()
    await openUploadScreen(page, app, `pane-summary-${testInfo.workerIndex}-${ambiance}`, {
      ambiance,
    })
    const photos = await Promise.all(
      Array.from({ length: BATCH }, (_unused, index) =>
        aPhoto(`pane-summary-${index + 1}`, 800, 600),
      ),
    )
    await page.getByTestId('photo-input').setInputFiles(photos)
    // While photos are queued every row is shown, with its progress: the pane is the tall one.
    await expect(page.getByTestId(`upload-item-${BATCH - 1}`)).toBeVisible()
    await page.getByRole('button', { name: /^Envoyer/i }).click()

    // The rows keep their testid and their state (the contract the other journeys read) ...
    await expect(page.getByTestId(`upload-item-${BATCH - 1}`)).toHaveAttribute(
      'data-state',
      'done',
      BATCH_ARRIVES,
    )
    // ... and the pane is one line.
    const pane = page.getByTestId('upload-composer')
    const summary = page.getByText(fr.upload.queueDone(BATCH, 0))
    await expect(summary).toBeVisible(BATCH_ARRIVES)
    await expect
      .poll(async () => (await pinnedShare(pane)).share)
      .toBeLessThanOrEqual(
        browserName === 'firefox' ? SUMMARY_PANE_MOST_FIREFOX : SUMMARY_PANE_MOST,
      )
    expect(await summary.isVisible(), 'the summary line').toBe(true)
    // Folded rows are out of the screen and the accessibility tree, not out of the page.
    await expect(page.getByTestId('upload-item-0')).toBeHidden()
    await expect(page.getByRole('img', { name: fr.upload.itemAlt(1) })).toHaveCount(0)

    // "Vos envois" holds the batch, newest first.
    const mine = page.locator('li').filter({
      has: page.getByRole('img', { name: fr.upload.mineAlt }),
    })
    await expect(mine).toHaveCount(BATCH)
    const first = mine.first()

    // Not yet where a thumb would see it: the page is where the guest left it, at the bottom.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }))

    await page.getByRole('button', { name: fr.upload.queueViewMine }).click()

    // The first photo of the batch is inside the screen, and what a touch at its middle reaches.
    // `poll`: the scroll is smooth.
    await expect
      .poll(() =>
        first.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const x = box.left + box.width / 2
          const y = box.top + box.height / 2
          if (y < 0 || y > window.innerHeight || x < 0 || x > window.innerWidth) return 'off screen'
          const hit = document.elementFromPoint(x, y)
          return hit !== null && element.contains(hit) ? 'reachable' : 'covered'
        }),
      )
      .toBe('reachable')
    // And it is the heading that has focus, so a screen reader reads on from "Vos envois".
    await expect(page.getByRole('heading', { level: 2, name: fr.upload.mine })).toBeFocused()

    // The rows are one press away, with the word of each state.
    const details = page.getByRole('button', { name: fr.upload.queueDetails })
    await expect(details).toHaveAttribute('aria-expanded', 'false')
    await details.click()
    await expect(details).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('upload-item-0')).toBeVisible()

    await context.close()
  })

test('320x568, text at 200%: the summary line wraps, and nothing is wider than the screen', async ({
  app,
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
    bypassCSP: true,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-summary-wide-${testInfo.workerIndex}`)
  await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  await page
    .getByTestId('photo-input')
    .setInputFiles(
      await Promise.all([1, 2, 3].map((n) => aPhoto(`pane-summary-wide-${n}`, 800, 600))),
    )
  await page.getByRole('button', { name: /^Envoyer/i }).click()
  await expect(page.getByText(fr.upload.queueDone(3, 0))).toBeVisible(BATCH_ARRIVES)

  const widths = () =>
    page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
  const folded = await widths()
  expect(folded.innerWidth, 'the layout viewport').toBe(320)
  expect(folded.scrollWidth, 'folded').toBeLessThanOrEqual(320)

  // Every control of the line has its own box, inside the screen.
  for (const name of [fr.upload.queueViewMine, fr.upload.queueDetails, fr.upload.queueDismiss]) {
    const control = page.getByRole('button', { name })
    await expect(control).toBeVisible()
    const box = await control.boundingBox()
    expect(box, name).not.toBeNull()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
  }

  await page.getByRole('button', { name: fr.upload.queueDetails }).click()
  expect((await widths()).scrollWidth, 'rows back').toBeLessThanOrEqual(320)

  await context.close()
})

/**
 * The pinned pane is a layer above the guest's own photographs, and only while it is pinned.
 *
 * "On ne voit pas assez la différence entre le truc au premier plan et le reste": the pane's
 * surface, border and radius are the list card's own, so what set it apart was a shadow that fell
 * downward. A pinned pane now wears an elevation (`--elevation-sheet`: a lit rim, a shadow cast
 * upward, a fade over what goes under it), drawn outside the box. The assertion is the computed
 * `box-shadow`, not a pixel: it differs from the card's, and it is gone when the pane drops into
 * the flow — which is content again, and must not look raised.
 */
test('375x667: a pinned pane is raised above the list under it, and is not once it is in the flow', async ({
  app,
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-raised-${testInfo.workerIndex}`)
  const pane = page.getByTestId('upload-composer')
  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)

  await page.getByTestId('photo-input').setInputFiles(await aPhoto('pane-raised-one', 800, 600))
  await page.getByRole('button', { name: /^Envoyer/i }).click()
  await expect(page.getByText(fr.upload.queueDone(1, 0))).toBeVisible(BATCH_ARRIVES)
  const heading = page.getByRole('heading', { name: fr.upload.mine })
  await expect(heading).toBeVisible()

  const shadowOf = (target: Locator): Promise<string> =>
    target.evaluate((element) => getComputedStyle(element).boxShadow)
  // The card is the nearest ancestor of its own heading that draws a border.
  const cardShadow = await heading.evaluate((element) => {
    let node: Element | null = element
    while (node !== null && getComputedStyle(node).borderTopWidth === '0px') {
      node = node.parentElement
    }
    return node === null ? '' : getComputedStyle(node).boxShadow
  })

  expect((await pinnedShare(pane)).sticky).toBe(true)
  const pinned = await shadowOf(pane)
  expect(pinned, 'the pinned pane has an elevation of its own').not.toBe(cardShadow)
  expect(pinned).not.toBe('none')
  // The lift is cast upward, onto the rows passing under the pane: some layer is offset above it.
  expect(pinned).toMatch(/\) 0px -\d+px \d+px/)

  // Rows enough to tip it past the share the hook allows: it is in the flow, and flat again.
  const more = await Promise.all([1, 2, 3, 4].map((n) => aPhoto(`pane-raised-${n}`, 800, 600)))
  await page.getByTestId('photo-input').setInputFiles(more)
  await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(false)
  const flowing = await shadowOf(pane)
  expect(flowing, 'a pane in the flow is not raised').not.toBe(pinned)
  expect(flowing).not.toMatch(/\) 0px -\d+px \d+px/)

  await context.close()
})

/**
 * The folded pane (spec 19): one bar, a small share of the screen, still pinned, with the choice
 * kept and every photo of the guest's still reachable.
 */
const FOLDED_MOST = 0.14

for (const phone of PHONES.slice(0, 2))
  test(`${phone.name}: "Réduire" folds the pane into a bar of at most ${FOLDED_MOST * 100}%, the selection survives, and the bar reopens it`, async ({
    app,
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: phone.width, height: phone.height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: SUITE_LOCALE,
      baseURL: app.baseUrl,
    })
    const page = await context.newPage()
    await openUploadScreen(page, app, `pane-fold-${testInfo.workerIndex}-${phone.width}`)
    const pane = page.getByTestId('upload-composer')
    await expect.poll(async () => (await pinnedShare(pane)).sticky).toBe(true)

    await page.getByRole('button', { name: fr.upload.foldPane }).click()
    const bar = page.getByTestId('folded-bar')
    await expect(bar).toBeVisible()
    await expect.poll(async () => (await pinnedShare(pane)).share).toBeLessThanOrEqual(FOLDED_MOST)
    expect((await pinnedShare(pane)).sticky).toBe(true)
    await expect(page.getByRole('button', { name: fr.upload.openPane })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    // Reopen, choose three photos, fold again: thumbnails and a badge, still at most the share.
    await page.getByRole('button', { name: fr.upload.openPane }).click()
    const photos = await Promise.all(
      [1, 2, 3].map((index) => aPhoto(`pane-fold-${index}`, 800, 600)),
    )
    await page.getByTestId('photo-input').setInputFiles(photos)
    await page.getByRole('button', { name: fr.upload.foldPane }).click()
    await expect(page.getByTestId('folded-badge')).toHaveText('3')
    await expect.poll(async () => (await pinnedShare(pane)).share).toBeLessThanOrEqual(FOLDED_MOST)
    expect(
      await reachable(page.getByRole('button', { name: fr.upload.sendCount(3) })),
      'Envoyer 3',
    ).toBe(true)

    await page.getByRole('button', { name: fr.upload.openPaneReady(3) }).click()
    await expect(page.getByTestId('upload-item-2')).toBeVisible()
    await context.close()
  })

test('a scroll up never folds the pane: only its chevron does', async ({
  app,
  browser,
}, testInfo) => {
  // A wheel is the scroll a test can make; WebKit's touch emulation has none, so the page is also
  // scrolled by script, which is the same page movement.
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: SUITE_LOCALE,
    baseURL: app.baseUrl,
  })
  const page = await context.newPage()
  await openUploadScreen(page, app, `pane-scroll-${testInfo.workerIndex}`)
  const photos = await Promise.all(
    Array.from({ length: 8 }, (_unused, index) => aPhoto(`pane-scroll-${index}`, 800, 600)),
  )
  await page.getByTestId('photo-input').setInputFiles(photos)
  await page.getByRole('button', { name: /^Envoyer/i }).click()
  await expect(page.getByText(fr.upload.queueDone(8, 0))).toBeVisible(BATCH_ARRIVES)

  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
  )
  await page.mouse.move(100, 100)
  for (const delta of [-200, -200, -400]) {
    if (!testInfo.project.name.startsWith('webkit')) await page.mouse.wheel(0, delta)
    await page.evaluate(() => window.scrollBy({ top: -150, behavior: 'instant' }))
  }
  // Two frames: time for a scroll handler to have acted, were there one.
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.getByTestId('folded-bar')).toHaveCount(0)
  await expect(page.getByRole('button', { name: fr.upload.foldPane })).toBeVisible()

  await page.getByRole('button', { name: fr.upload.foldPane }).click()
  await expect(page.getByTestId('folded-bar')).toBeVisible()
  await context.close()
})

// WebKit sized the empty box to its placeholder without the padding, and sliced the last line.
for (const width of [390, 360]) {
  test(`the empty caption field shows its whole question at ${width}px`, async ({
    app,
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: SUITE_LOCALE,
      baseURL: app.baseUrl,
    })
    const page = await context.newPage()
    await openUploadScreen(page, app, `pane-caption-${testInfo.workerIndex}-${width}`)

    const caption = page.getByRole('textbox', { name: fr.upload.captionLabel })
    await expect
      .poll(() => caption.evaluate((box) => box.scrollHeight - box.clientHeight))
      .toBeLessThanOrEqual(0)

    await context.close()
  })
}
