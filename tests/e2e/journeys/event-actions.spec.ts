import AxeBuilder from '@axe-core/playwright'
import { expect, signInAsHost, test } from '../fixtures/app'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The host's way out of the event page: the large tiles of the "Maintenant" card on the home
 * page, and the album's download tile on its own page (one tile into the queue, whatever the device).
 *
 * What a component test cannot say is how they land in a real browser: whether the page
 * stays inside the screen on a phone with a real viewport and a real scrollbar, whether
 * the tiles clear the 44 px floor once layout has run, whether the ring is actually drawn
 * on one, and whether the contrast of the new surfaces survives axe. Which tile goes where
 * is `EventDestinationTile.test.tsx`'s and `eventOverview.test.ts`'s job.
 */

/** 44 px is the floor, not the aspiration — docs/DESIGN-SYSTEM.md section 8. */
const TOUCH_MIN = 44

/** The large tiles of the "Maintenant" card of a live event: all the home page keeps. */
const ACTIONS = [fr.admin.openWall, fr.admin.openModeration] as const

/** The album page's one large tile: the whole album in one file. */
const ALBUM_ACTIONS = [fr.admin.download] as const

test('the event page lays its actions out inside the screen, as real targets', async ({
  app,
  page,
}) => {
  const event = await app.seedEvent({ slug: 'buffet', name: 'Camille & Sacha' })
  await signInAsHost(page, app)
  await page.goto(app.url(`/admin/events/${event.slug}`))
  await expect(page.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()

  const viewport = page.viewportSize()
  if (viewport === null) throw new Error('the project declares no viewport')

  const checkTargets = async (names: readonly string[]): Promise<void> => {
    for (const name of names) {
      const link = page.getByRole('link', { name, exact: true })
      await expect(link).toBeVisible()
      const box = await link.boundingBox()
      if (box === null) throw new Error(`${name} was never laid out`)
      expect(box.height, `${name} is shorter than a thumb`).toBeGreaterThanOrEqual(TOUCH_MIN)
      expect(box.x, `${name} starts off the left edge`).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, `${name} runs off the right edge`).toBeLessThanOrEqual(
        viewport.width,
      )
    }
  }
  const noSidewaysScroll = async (): Promise<void> => {
    // The whole page, not only the tiles: a tile that cannot shrink drags the document wider
    // than the screen, and it is the document that scrolls sideways.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  }

  await checkTargets(ACTIONS)
  await noSidewaysScroll()

  // The album's own page (it left the home page with the menu): the same floor, the same screen.
  await page.goto(app.url(`/admin/events/${event.slug}/album`))
  await checkTargets(ALBUM_ACTIONS)
  await noSidewaysScroll()
})

test('the event page has no serious accessibility violation, tiles included', async ({
  app,
  page,
  browserName,
}) => {
  test.skip(
    browserName === 'firefox',
    'Playwright’s Firefox crashes now and then while axe reads the page; the other engines run the same rules',
  )
  const event = await app.seedEvent({ slug: 'buffet', name: 'Camille & Sacha' })
  await signInAsHost(page, app)
  await page.goto(app.url(`/admin/events/${event.slug}`))
  await expect(page.getByRole('link', { name: fr.admin.openModeration, exact: true })).toBeVisible()

  // The QR code is left out, and the exclusion is the finding rather than a convenience:
  // `qrcode.react` stamps `role="img"` on its own `<svg>`, inside the wrapper that already
  // carries the name (`EventQrCard`), so axe reports an unnamed image there on `main` too.
  // That is not this change's to fix, and it must not hide a violation on the tiles.
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .exclude('[role="img"][aria-label] > svg')
    .analyze()

  expect(
    violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    ),
  ).toEqual([])
})

test('a tile shows the focus ring when the keyboard reaches it', async ({ app, page }) => {
  const event = await app.seedEvent({ slug: 'buffet', name: 'Camille & Sacha' })
  await signInAsHost(page, app)
  await page.goto(app.url(`/admin/events/${event.slug}`))
  const wall = page.getByRole('link', { name: fr.admin.openWall })
  await expect(wall).toBeVisible()

  // `focus()` from a script is not a keyboard arrival and would not match `:focus-visible`
  // in every engine; Tab is what a host without a mouse actually does.
  for (let presses = 0; presses < 60; presses += 1) {
    await page.keyboard.press('Tab')
    if (await wall.evaluate((node) => node === document.activeElement)) break
  }
  await expect(wall).toBeFocused()

  // The ring is the one thing that changes: compared with the same tile after the focus has
  // moved on, so a shadow the tile wears for another reason (elevation, hover) cannot pass for it.
  const ring = await wall.evaluate((node) => getComputedStyle(node).boxShadow)
  await page.keyboard.press('Tab')
  await expect(wall).not.toBeFocused()
  const resting = await wall.evaluate((node) => getComputedStyle(node).boxShadow)
  expect(ring).not.toBe(resting)
})
