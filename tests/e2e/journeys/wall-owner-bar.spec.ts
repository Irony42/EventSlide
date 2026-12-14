import { expect, test, wallUrl } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'

/**
 * The owner's bar (settings, pause, full screen) sits at the bottom of the wall (Pierre, 14/12/2026).
 *
 * On 07/12 the bar was lifted above the caption row (UX pass H19) and ended up floating in the
 * middle of the photograph, about 200 px above the bottom edge at 1920x1080. The assertion is
 * geometry, not pixels: the bar's bottom edge is on the bottom of the safe area (`--wall-safe`,
 * 4 % of the screen's height) at every projector size, with a photograph on screen and the bar shown.
 */

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
] as const

/** `--wall-safe` is 4 % of the stage; a few pixels for rounding. */
const SAFE_SHARE = 0.04
const TOLERANCE_PX = 4

test('the owner bar sits on the bottom edge of the wall at every projector size', async ({
  app,
  surfaces,
}, testInfo) => {
  // A projector's screen with a pointer: the phone projects have neither.
  test.skip(testInfo.project.name !== 'chromium-desktop', 'a projector screen, run once')
  const { guest, host } = surfaces
  const event = await app.seedEvent({
    slug: 'barre-en-bas',
    name: 'Les 60 ans de Maman',
    template: 'party',
  })
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Maman' })

  // The host's browser is signed in: the wall knows its owner and mounts the bar.
  await host.goto(wallUrl(app, event.slug))
  await expect(host.getByTestId('wall-slide').first()).toBeVisible()
  const bar = host.getByRole('group', { name: 'Commandes du mur' })

  for (const size of SIZES) {
    await host.setViewportSize(size)
    // The bar shows while the pointer moves (or the owner hint is up): its box is measured either way.
    await host.mouse.move(size.width / 2, size.height / 2)
    await host.mouse.move(size.width / 2 + 10, size.height / 2 + 10)
    await expect(bar).toHaveAttribute('data-visible', 'true')

    const box = await bar.boundingBox()
    expect(box, `${size.width}x${size.height}`).not.toBeNull()
    if (box === null) continue
    const bottom = box.y + box.height
    const safe = size.height * SAFE_SHARE
    const label = `${size.width}x${size.height}: bar bottom ${bottom.toFixed(1)}`

    // Inside the screen, never under the overscan inset a projector crops...
    expect(bottom, label).toBeLessThanOrEqual(size.height - safe + TOLERANCE_PX)
    // ...and on that inset, not lifted into the photograph.
    expect(bottom, label).toBeGreaterThanOrEqual(size.height - safe - TOLERANCE_PX)
    // And inside the screen sideways.
    expect(box.x, label).toBeGreaterThan(0)
    expect(box.x + box.width, label).toBeLessThan(size.width)
  }
})
