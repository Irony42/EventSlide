import type { Page } from '@playwright/test'
import { expect, signInAsHost, test, wallUrl } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { joinAndUpload } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'

/**
 * The spotlight keeps its photograph centred when the host has set missions (Pierre, 08/12).
 *
 * "In fullscreen on the wall, the photos are not centred when there are missions." The mission
 * column used to reserve the start side and the photograph centred itself in the rest. Now the
 * photograph stays on the screen's axis at full size and the column changes shape around it: the
 * whole list beside a portrait photograph, one prompt folded in the corner over a landscape one.
 *
 * Geometry, not pixels (CLAUDE.md §9 trap 10): the photograph's box at the start of its slide, which
 * a 600 s interval keeps from moving, and the column's box. Only a real layout engine can tell where
 * the CSS put them, which is why this is not a component test.
 */

const VIEWPORT = { width: 1920, height: 1080 }
const EDGE = 1

interface Box {
  readonly left: number
  readonly right: number
  readonly width: number
}

const photoBox = async (page: Page): Promise<Box | null> =>
  page.evaluate(() => {
    const image = document.querySelector('[data-testid="wall-slide"] img')
    if (!(image instanceof HTMLImageElement) || !image.complete || image.naturalWidth === 0)
      return null
    // Back to the start of the Ken Burns zoom, which scales around the centre in any case.
    for (const animation of image.getAnimations()) {
      animation.pause()
      animation.currentTime = 0
    }
    const box = image.getBoundingClientRect()
    return { left: box.left, right: box.right, width: box.width }
  })

const boxOf = async (page: Page, testId: string): Promise<Box> => {
  const box = await page.getByTestId(testId).boundingBox()
  if (box === null) throw new Error(`${testId} is not laid out`)
  return { left: box.x, right: box.x + box.width, width: box.width }
}

/**
 * Which of the two shapes the room actually sees: both stay mounted for the movement between them, so
 * only the stylesheet decides, and only a browser can say what it decided. Polled, because a place is
 * reached by a transition.
 */
const shownShape = async (page: Page): Promise<string> =>
  page.evaluate(() => {
    const list = document.querySelector('[data-testid="wall-mission-fold"] > div')
    const folded = document.querySelector('[data-testid="wall-mission-folded"]')
    if (list === null || folded === null) return 'none'
    const shown = (element: Element): boolean => getComputedStyle(element).opacity === '1'
    return `list:${shown(list)} folded:${shown(folded)}`
  })

const eventWithOnePhoto = async (
  app: TestApp,
  surfaces: { guest: Page; host: Page },
  slug: string,
  size: { width: number; height: number },
): Promise<string> => {
  const event = await app.seedEvent({ slug, name: 'Camille & Sacha' })
  await app.createMission(event.slug, { prompt: 'une photo du gâteau', scope: 'guest' })
  await joinAndUpload(surfaces.guest, app, event.joinCode, {
    displayName: 'Léa',
    file: await aPhoto(`${slug}-photo`, size.width, size.height),
  })
  await surfaces.host.goto(app.url(`/admin/events/${event.slug}/moderation`))
  await surfaces.host
    .getByTestId('moderation-card')
    .first()
    .getByRole('button', { name: /Publier/i })
    .click()
  await expect(surfaces.host.getByTestId('moderation-card')).toHaveCount(0)
  return event.slug
}

test('the spotlight keeps the photograph centred, with the missions beside it or folded in a corner', async ({
  app,
  surfaces,
}) => {
  const { projector } = surfaces
  await signInAsHost(surfaces.host, app)

  // A portrait phone photograph: 810 px wide, so each letterbox holds the column.
  const portrait = await eventWithOnePhoto(app, surfaces, 'missions-portrait', {
    width: 3000,
    height: 4000,
  })
  await projector.goto(wallUrl(app, portrait, { layout: 'spotlight', intervalMs: 600_000 }))
  await expect(projector.locator('[data-wall-missions="wings"]')).toBeVisible()
  await expect.poll(async () => photoBox(projector), { timeout: 10_000 }).not.toBeNull()

  const narrow = await photoBox(projector)
  if (narrow === null) throw new Error('no photograph')
  expect(Math.abs((narrow.left + narrow.right) / 2 - VIEWPORT.width / 2)).toBeLessThanOrEqual(EDGE)
  // The whole list stands in the letterbox: it ends before the photograph starts.
  const column = await boxOf(projector, 'wall-mission-column')
  expect(column.right).toBeLessThanOrEqual(narrow.left + EDGE)
  await expect(projector.getByRole('heading', { name: 'Missions' })).toBeVisible()
  await expect.poll(async () => shownShape(projector)).toBe('list:true folded:false')

  // A landscape photograph: full height, no letterbox wide enough, so the list folds.
  const landscape = await eventWithOnePhoto(app, surfaces, 'missions-paysage', {
    width: 1600,
    height: 1200,
  })
  await projector.goto(wallUrl(app, landscape, { layout: 'spotlight', intervalMs: 600_000 }))
  await expect(projector.locator('[data-wall-missions="folded"]')).toBeVisible()
  await expect.poll(async () => photoBox(projector), { timeout: 10_000 }).not.toBeNull()

  const wide = await photoBox(projector)
  if (wide === null) throw new Error('no photograph')
  expect(Math.abs((wide.left + wide.right) / 2 - VIEWPORT.width / 2)).toBeLessThanOrEqual(EDGE)
  // Its full size: 4:3 fitted to 1080 is 1440 wide, nothing given up to the column.
  expect(wide.width).toBeGreaterThanOrEqual(1440 - EDGE)
  await expect(projector.getByTestId('wall-mission-folded')).toContainText('une photo du gâteau')
  await expect.poll(async () => shownShape(projector)).toBe('list:false folded:true')
})
