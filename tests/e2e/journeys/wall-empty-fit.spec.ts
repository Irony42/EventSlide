import { expect, test, wallUrl } from '../fixtures/app'

/**
 * The empty wall's QR side stays on the screen (carton audit, 03/12/2026).
 *
 * At 1280x720 the invitation's right column overflowed its track: the eyebrow "Partagez vos
 * photos" and the "ou tapez ... sur ..." line ran off the right edge and, at 1024, the QR itself
 * was cut. The assertion is geometry, not pixels: every box of the QR side lies inside the
 * viewport, whatever size the projector is.
 */

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1024, height: 768 },
  { width: 1920, height: 1080 },
  { width: 3840, height: 2160 },
] as const

for (const size of SIZES) {
  test(`the QR side of the empty wall stays inside a ${size.width}x${size.height} screen`, async ({
    app,
    surfaces,
  }) => {
    const { projector } = surfaces
    const event = await app.seedEvent({ slug: 'cadre', name: 'Les 40 ans de Léa' })
    await projector.setViewportSize(size)
    await projector.goto(wallUrl(app, event.slug))
    await expect(projector.getByTestId('wall-join')).toBeVisible()
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))

    const boxes = await projector.getByTestId('wall-join').evaluate((join) =>
      [join, ...join.querySelectorAll('*')].map((node) => {
        const box = node.getBoundingClientRect()
        return { tag: node.tagName, left: box.left, right: box.right, bottom: box.bottom }
      }),
    )
    expect(boxes.length).toBeGreaterThan(4)

    // The label with its rules is one line at every width (a wrapped eyebrow is a defect).
    const label = await projector.getByTestId('wall-join').evaluate((join) => {
      const node = join.firstElementChild as HTMLElement
      return {
        height: node.getBoundingClientRect().height,
        line: parseFloat(getComputedStyle(node).lineHeight),
      }
    })
    expect(label.height).toBeLessThanOrEqual(label.line * 1.3)
    for (const box of boxes) {
      expect(box.left, box.tag).toBeGreaterThanOrEqual(0)
      expect(box.right, box.tag).toBeLessThanOrEqual(size.width)
      expect(box.bottom, box.tag).toBeLessThanOrEqual(size.height)
    }
  })
}
