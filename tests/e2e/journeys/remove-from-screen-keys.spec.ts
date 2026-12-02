import { expect, projectorContextOptions, signInAsHost, test, wallUrl } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'

/**
 * Spec 39: the owner standing at the projector's computer. `X` takes the photo on screen off the
 * wall, and the other wall loses it without a reload; `Z` brings it back.
 */
test('X removes the photo on screen from every wall and Z puts it back', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'touches-mur', name: 'Camille', template: 'party' })
  await signInAsHost(host, app)

  const second = await browser.newContext(projectorContextOptions(app))
  const otherWall = await second.newPage()
  try {
    await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })

    // The host's browser is signed in: this wall holds the owner's session. The other is anonymous.
    await host.goto(wallUrl(app, event.slug))
    await otherWall.goto(wallUrl(app, event.slug))
    await projector.goto(wallUrl(app, event.slug))
    for (const wall of [host, otherWall, projector]) {
      await expect(wall.getByTestId('wall-slide').first()).toBeVisible()
    }

    // A guest's keyboard on an anonymous wall: nothing happens.
    await projector.keyboard.press('x')
    await expect(otherWall.getByTestId('wall-slide').first()).toBeVisible()

    // The owner's: the key does nothing until the wall knows who is at the keyboard.
    await host.keyboard.press('?')
    await expect(host.getByRole('dialog')).toContainText('X retire la photo')
    await host.keyboard.press('Escape')

    await host.keyboard.press('x')
    for (const wall of [host, otherWall, projector]) {
      await expect(wall.getByTestId('wall-empty')).toBeVisible()
    }

    await host.keyboard.press('z')
    for (const wall of [host, otherWall, projector]) {
      await expect(wall.getByTestId('wall-slide').first()).toBeVisible()
    }
  } finally {
    await second.close()
  }
})
